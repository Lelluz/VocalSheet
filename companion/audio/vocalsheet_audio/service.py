"""Protocollo loopback: collegamenti e lavori effimeri, nessuna credenziale applicativa o DB."""

from collections import deque
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import re
import secrets
import socket
import tempfile
import threading
import time

from . import VERSION
from .catalog import AudioError

PORT = 47831
HOST = f'127.0.0.1:{PORT}'
ORIGINS = frozenset(f'http://127.0.0.1:{port}' for port in (5173, 4173, 3000))
CHUNK = 64 * 1024
MAX_FILE = 1024 * 1024
PAIR_SECONDS = 60
LEASE_SECONDS = 45
LINK_SECONDS = 3600
TRANSFER_SECONDS = 300
REQUEST_SECONDS = 5
MAX_LINKS = 4
OPAQUE = r'[A-Za-z0-9_-]{32}'


class ProtocolError(Exception):
    def __init__(self, status, code, message):
        self.status, self.code, self.message = status, code, message


def reject(status=400, code='REQUEST', message='Richiesta locale non valida.'):
    raise ProtocolError(status, code, message)


def fingerprint(token):
    return hashlib.sha256(token.encode('ascii')).digest()


class ServiceState:
    def __init__(self, clock=time.monotonic, root=None, runner=None):
        from .jobs import Jobs
        self.clock = clock
        self.lock = threading.RLock()
        self.pairings = {}
        self.links = {}
        self.rates = {}
        self.ready = False
        self.model_setup = None
        self.jobs = Jobs(self, root=root, runner=runner)

    def sweep(self):
        if self.ready and self.jobs.delivery:
            self.jobs.delivery.recover()
        now = self.clock()
        for key, pair in list(self.pairings.items()):
            if now >= pair['deadline']:
                del self.pairings[key]
        for key, link in list(self.links.items()):
            if now >= min(link['lease'], link['deadline']):
                self.revoke(key)
            elif link['transfer'] and now >= link['transfer']['deadline']:
                self.discard(link)
        self.jobs.sweep()

    def rate(self, key, maximum, seconds=60):
        # Tutte le chiavi dipendono solo dalle tre origini fissate, mai dall'input libero.
        events = self.rates.setdefault(key, deque())
        now = self.clock()
        while events and now - events[0] >= seconds:
            events.popleft()
        if len(events) >= maximum:
            reject(429, 'RATE_LIMIT', 'Troppi tentativi. Attendi un minuto prima di riprovare.')
        events.append(now)

    def pair(self, origin):
        if not self.ready:
            reject(503, 'WINDOW', 'Apri la finestra locale di VocalSheet Audio.')
        self.rate(('pair', origin), 5)
        self.rate('pair-global', 10)
        if len(self.pairings) + len(self.links) >= MAX_LINKS:
            reject(409, 'LINK_LIMIT', 'Revoca un collegamento nella finestra locale.')
        key, secret = secrets.token_urlsafe(24), secrets.token_urlsafe(32)
        pair = {'origin': origin, 'secret': fingerprint(secret), 'code': f'{secrets.randbelow(1000000):06}',
                'deadline': self.clock() + PAIR_SECONDS, 'approved': False}
        self.pairings[key] = pair
        return {'id': key, 'secret': secret, 'code': pair['code'], 'expiresIn': PAIR_SECONDS}

    def decide(self, key, approve):
        # Chiamata solo dalla finestra nativa, mai da HTTP.
        with self.lock:
            self.sweep()
            pair = self.pairings.get(key)
            if pair:
                if approve:
                    pair['approved'] = True
                else:
                    del self.pairings[key]

    def pairing(self, key, origin, secret):
        pair = self.pairings.get(key)
        if not pair or pair['origin'] != origin or not secrets.compare_digest(pair['secret'], fingerprint(secret)):
            self.bad_auth(origin)
        return pair

    def claim(self, key, origin, secret):
        pair = self.pairing(key, origin, secret)
        if not pair['approved']:
            return {'status': 'pending'}
        del self.pairings[key]
        token, link_id = secrets.token_urlsafe(32), secrets.token_urlsafe(24)
        now = self.clock()
        self.links[link_id] = {'origin': origin, 'token': fingerprint(token), 'lease': now + LEASE_SECONDS,
                               'deadline': now + LINK_SECONDS, 'transfer': None}
        return {'status': 'linked', 'id': link_id, 'token': token, 'leaseSeconds': LEASE_SECONDS,
                'absoluteSeconds': LINK_SECONDS}

    def bad_auth(self, origin):
        self.rate(('auth', origin), 10)
        self.rate('auth-global', 30)
        reject(401, 'LINK_EXPIRED', 'Collegamento assente, revocato o scaduto. Abbina di nuovo il componente.')

    def authorize(self, origin, token):
        hashed = fingerprint(token)
        for key, link in self.links.items():
            if link['origin'] == origin and secrets.compare_digest(link['token'], hashed):
                return key, link
        self.bad_auth(origin)

    def discard(self, link):
        if link['transfer']:
            link['transfer']['file'].close()
            link['transfer'] = None

    def revoke(self, key):
        with self.lock:
            link = self.links.pop(key, None)
            if link:
                self.discard(link)
                self.jobs.revoke(key)

    def close(self):
        if self.jobs.delivery:
            self.jobs.delivery.close()
        with self.lock:
            self.ready = False
            self.pairings.clear()
            for key in list(self.links):
                self.revoke(key)
            for job in list(self.jobs.items.values()):
                self.jobs.cancel(job)
            threads = [job['thread'] for job in self.jobs.items.values() if job['thread']]
        self.jobs.wait_closed(threads)

    def snapshot(self):
        with self.lock:
            self.sweep()
            return ([(key, p['origin'], p['code'], p['approved']) for key, p in self.pairings.items()],
                    [(key, p['origin']) for key, p in self.links.items()])


class LocalServer(ThreadingHTTPServer):
    daemon_threads = False
    block_on_close = True
    allow_reuse_address = False
    request_queue_size = 8

    def __init__(self, state):
        self.state = state
        self.slots = threading.BoundedSemaphore(8)
        super().__init__(('127.0.0.1', PORT), LocalHandler)

    def server_bind(self):
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def process_request(self, request, address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, address)
        except BaseException:
            self.slots.release()
            raise

    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.slots.release()

    def service_actions(self):
        with self.state.lock:
            self.state.sweep()


class LocalHandler(BaseHTTPRequestHandler):
    server_version = 'VocalSheetAudio'
    sys_version = ''

    def handle(self):
        try:
            super().handle()
        except (TimeoutError, ConnectionError, OSError):
            self.close_connection = True

    def setup(self):
        super().setup()
        self.deadline = time.monotonic() + REQUEST_SECONDS
        self.connection.settimeout(REQUEST_SECONDS)
        self.timer = threading.Timer(REQUEST_SECONDS, self.expire_request)
        self.timer.daemon = True
        self.timer.start()

    def expire_request(self):
        try:
            self.connection.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass

    def finish(self):
        self.timer.cancel()
        super().finish()

    def log_message(self, *args):
        pass  # Nessun token, percorso o byte nei log.

    def send_error(self, code, message=None, explain=None):
        self.reply(code, {'error': {'code': 'HTTP', 'message': 'Richiesta HTTP non valida.'}})

    def reply(self, status, value, headers=None):
        payload = value if isinstance(value, bytes) else json.dumps(value).encode('utf-8')
        self.send_response(status)
        origin = getattr(self, 'origin', None)
        if origin in ORIGINS:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Expose-Headers', 'Content-Range')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Connection', 'close')
        self.send_header('Content-Type', 'application/octet-stream' if isinstance(value, bytes) else 'application/json')
        self.send_header('Content-Length', str(len(payload)))
        for key, item in (headers or {}).items():
            self.send_header(key, item)
        self.end_headers()
        self.wfile.write(payload)
        self.close_connection = True

    def body(self, maximum, mime):
        lengths = self.headers.get_all('Content-Length', [])
        if self.headers.get('Transfer-Encoding') or len(lengths) != 1 or not re.fullmatch(r'0|[1-9][0-9]{0,8}', lengths[0]):
            reject()
        length = int(lengths[0])
        if length > maximum:
            reject(413, 'SIZE', 'Blocco troppo grande.')
        if self.headers.get('Content-Type') != mime:
            reject(415, 'TYPE', 'Tipo del contenuto non valido.')
        chunks, received = [], 0
        while received < length:
            remaining = self.deadline - time.monotonic()
            if remaining <= 0:
                reject(408, 'TIMEOUT', 'Trasferimento troppo lento.')
            self.connection.settimeout(remaining)
            chunk = self.rfile.read1(min(8192, length - received))
            if not chunk:
                reject(400, 'TRUNCATED', 'Blocco incompleto.')
            chunks.append(chunk)
            received += len(chunk)
        return b''.join(chunks)

    def json_body(self, fields):
        try:
            data = json.loads(self.body(1024, 'application/json'))
        except (ValueError, UnicodeError):
            reject()
        if not isinstance(data, dict) or set(data) != set(fields):
            reject()
        return data

    def secret(self, scheme):
        value = self.headers.get('Authorization', '')
        if not re.fullmatch(scheme + r' [A-Za-z0-9_-]{43}', value):
            self.server.state.bad_auth(self.origin)
        return value.split(' ', 1)[1]

    def handle_api(self):
        self.origin = None
        try:
            if self.headers.get_all('Host', []) != [HOST]:
                reject(403, 'HOST', 'Host locale non consentito.')
            origins = self.headers.get_all('Origin', [])
            if len(origins) != 1 or origins[0] not in ORIGINS:
                reject(403, 'ORIGIN', 'Origine non consentita.')
            self.origin = origins[0]
            if self.headers.get('Cookie'):
                reject(403, 'CREDENTIALS', 'Non inviare credenziali applicative al componente.')
            if not re.fullmatch(r'/v1/[A-Za-z0-9_/-]+', self.path):
                reject(404, 'ROUTE', 'Operazione non disponibile.')
            state = self.server.state
            if self.command == 'OPTIONS':
                methods = self.headers.get('Access-Control-Request-Method')
                headers = {v.strip().lower() for v in self.headers.get('Access-Control-Request-Headers', '').split(',') if v.strip()}
                if methods not in ('GET', 'POST', 'PUT', 'DELETE') or not headers <= {'authorization', 'content-type', 'range'}:
                    reject(403, 'CORS', 'Richiesta CORS non consentita.')
                return self.reply(204, b'', {'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
                    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Range', 'Access-Control-Max-Age': '0'})
            # Leggere il corpo prima del lock: un client lento non blocca revoche o lease.
            data = None
            if self.command in ('POST', 'PUT', 'DELETE'):
                if self.command == 'PUT':
                    data = self.body(CHUNK, 'application/octet-stream')
                else:
                    fields = ['size'] if self.path == '/v1/transfers' else ['size', 'format', 'sha256'] if self.path == '/v1/jobs' else ['size', 'format', 'sha256', 'delegation'] if self.path == '/v1/durable-jobs' else []
                    data = self.json_body(fields)
            with state.lock:
                state.sweep()
                status, result, headers = self.dispatch(state, data)
            self.reply(status, result, headers)
        except ProtocolError as error:
            self.reply(error.status, {'error': {'code': error.code, 'message': error.message}})
        except AudioError as error:
            self.reply(500, {'error': {'code': error.code, 'message': 'Risorse locali non disponibili. Controlla il componente.'}})
        except (TimeoutError, ConnectionError, OSError):
            self.close_connection = True

    def dispatch(self, state, data):
        method, path, origin = self.command, self.path, self.origin
        if method == 'GET' and path == '/v1/info':
            return 200, {'component': 'vocalsheet-audio', 'version': VERSION, 'protocol': 1, 'capabilities': ['file-echo', 'mdx-jobs', 'durable-mdx-v1'] + (['model-status-v1'] if state.model_setup else []),
                         **({'model': state.model_setup.snapshot()} if state.model_setup else {}),
                         'maxFileBytes': MAX_FILE, 'chunkBytes': CHUNK, 'windowReady': state.ready,
                         'maxSourceBytes': 100 * 1024 ** 2, 'maxAudioSeconds': 300, 'maxResultBytes': 32 * 1024 ** 2}, None
        if method == 'POST' and path == '/v1/pairings':
            return 201, state.pair(origin), None
        match = re.fullmatch(f'/v1/pairings/({OPAQUE})(/claim)?', path)
        if match and (method == 'DELETE' and not match[2] or method == 'POST' and match[2]):
            secret = self.secret('Pair')
            if method == 'DELETE':
                state.pairing(match[1], origin, secret)
                del state.pairings[match[1]]
                return 200, {'status': 'cancelled'}, None
            return 200, state.claim(match[1], origin, secret), None
        key, link = state.authorize(origin, self.secret('Bearer'))
        if path == '/v1/link' and method == 'DELETE':
            state.revoke(key)
            return 200, {'status': 'revoked'}, None
        if path == '/v1/link/heartbeat' and method == 'POST':
            link['lease'] = min(state.clock() + LEASE_SECONDS, link['deadline'])
            return 200, {'status': 'linked', **({'model': state.model_setup.snapshot()} if state.model_setup else {})}, None
        if path == '/v1/jobs' and method == 'POST':
            self.require_model(state)
            return 201, state.jobs.create(key, data), None
        if path == '/v1/durable-jobs' and method == 'POST':
            self.require_model(state)
            return 201, state.jobs.durable_create(key, data, origin), None
        job_match = re.fullmatch(f'/v1/jobs/({OPAQUE})(?:/(start|result|chunks/([0-9]{{1,4}})))?', path)
        if job_match:
            job = state.jobs.get(key, job_match[1])
            if method == 'GET' and not job_match[2]:
                return 200, state.jobs.status(job), None
            if method == 'DELETE' and not job_match[2]:
                state.jobs.cancel(job)
                return 200, {'phase': job['phase']}, None
            if method == 'PUT' and job_match[3] is not None:
                return 200, state.jobs.chunk(job, int(job_match[3]), data), None
            if method == 'POST' and job_match[2] == 'start':
                return 202, state.jobs.start(job), None
            if method == 'GET' and job_match[2] == 'result':
                return state.jobs.read(job, self.headers.get('Range', ''))
            reject(404, 'ROUTE', 'Operazione non disponibile.')
        if path == '/v1/transfers' and method == 'POST':
            if type(data['size']) is not int or not 0 < data['size'] <= MAX_FILE:
                reject(413, 'SIZE', 'Scegli un file di prova fra 1 byte e 1 MiB.')
            if link['transfer']:
                reject(409, 'TRANSFER_BUSY', 'Scarta prima il trasferimento precedente.')
            transfer = {'id': secrets.token_urlsafe(24), 'size': data['size'], 'received': 0,
                        'deadline': state.clock() + TRANSFER_SECONDS, 'file': tempfile.TemporaryFile(), 'complete': False}
            link['transfer'] = transfer
            return 201, {'id': transfer['id'], 'chunkBytes': CHUNK}, None
        match = re.fullmatch(f'/v1/transfers/({OPAQUE})(?:/(complete|chunks/([0-9]{{1,3}})))?', path)
        transfer = link['transfer']
        if not match or not transfer or match[1] != transfer['id']:
            reject(404, 'TRANSFER', 'Trasferimento assente o scaduto.')
        file = transfer['file']
        if method == 'DELETE' and not match[2]:
            state.discard(link)
            return 200, {'status': 'discarded'}, None
        if method == 'PUT' and match[3] is not None:
            offset = int(match[3]) * CHUNK
            expected = min(CHUNK, transfer['size'] - offset)
            if transfer['complete'] or expected <= 0 or len(data) != expected or offset > transfer['received']:
                reject(409, 'OFFSET', 'Dimensione o ordine dei blocchi non valido.')
            file.seek(offset)
            if offset < transfer['received']:
                if file.read(expected) != data:
                    reject(409, 'CHUNK_CONFLICT', 'Il blocco ripetuto contiene byte diversi.')
            else:
                file.write(data)
                transfer['received'] += len(data)
            return 200, {'received': transfer['received']}, None
        if method == 'POST' and match[2] == 'complete':
            if transfer['received'] != transfer['size']:
                reject(409, 'INCOMPLETE', 'Trasferimento incompleto.')
            file.seek(0)
            hasher = hashlib.sha256()
            while block := file.read(CHUNK):
                hasher.update(block)
            digest = hasher.hexdigest()
            transfer['complete'] = True
            return 200, {'size': transfer['size'], 'sha256': digest}, None
        if method == 'GET' and not match[2] and transfer['complete']:
            byte_range = re.fullmatch(r'bytes=([0-9]{1,7})-([0-9]{1,7})', self.headers.get('Range', ''))
            if not byte_range:
                reject(416, 'RANGE', 'Richiedi un singolo intervallo di massimo 64 KiB.')
            start, end = map(int, byte_range.groups())
            if not 0 <= start <= end < transfer['size'] or end - start + 1 > CHUNK:
                reject(416, 'RANGE', 'Intervallo fuori limite.')
            file.seek(start)
            return 206, file.read(end - start + 1), {'Content-Range': f'bytes {start}-{end}/{transfer["size"]}'}
        reject(404, 'ROUTE', 'Operazione non disponibile.')

    def require_model(self, state):
        if state.model_setup and state.model_setup.snapshot()['status'] != 'ready':
            reject(409, 'MODEL_NOT_READY', 'Modello MDX non pronto. Apri VocalSheet Audio e completa il passo 1: Prepara il modello.')

    do_GET = handle_api
    do_POST = handle_api
    do_PUT = handle_api
    do_DELETE = handle_api
    do_OPTIONS = handle_api
