"""Supervisore delegato: rete solo verso tre origini loopback, mai nel worker."""

import ctypes
from ctypes import wintypes
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import socket
import threading
import time
from urllib.parse import urlsplit

from . import VERSION
from .catalog import AudioError, digest, private_directory, private_root

ORIGINS = frozenset(f'http://127.0.0.1:{p}' for p in (5173, 4173, 3000))
CHUNK = 65536
TERMINAL = {'cancelled', 'expired', 'error', 'interrupted'}


class Revoked(Exception):
    pass


def crypt(data, decrypt=False):
    """DPAPI CurrentUser; no fallback that would write plaintext credentials."""
    if os.name != 'nt':
        raise AudioError('PLATFORM', 'La persistenza delle deleghe richiede DPAPI Windows.')

    class Blob(ctypes.Structure):
        _fields_ = [('size', wintypes.DWORD), ('data', ctypes.POINTER(ctypes.c_ubyte))]

    buffer = ctypes.create_string_buffer(data)
    source = Blob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_ubyte)))
    output = Blob()
    library = ctypes.WinDLL('crypt32', use_last_error=True)
    function = library.CryptUnprotectData if decrypt else library.CryptProtectData
    function.argtypes = [ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p,
                         ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(Blob)]
    function.restype = wintypes.BOOL
    if not function(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(output)):
        raise AudioError('PROTECTION', 'Protezione della delega non disponibile.')
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.LocalFree.argtypes = [ctypes.c_void_p]
    try:
        return ctypes.string_at(output.data, output.size)
    finally:
        kernel.LocalFree(output.data)


def atomic(path, data):
    temporary = path.with_suffix(path.suffix + '.tmp')
    if temporary.exists():
        if temporary.is_symlink() or not temporary.is_file():
            raise AudioError('PATH', 'File di consegna non valido.')
        temporary.unlink()
    with temporary.open('xb') as target:
        target.write(data)
        target.flush()
        os.fsync(target.fileno())
    os.replace(temporary, path)


class Backend:
    def __init__(self, origin, key, token):
        if origin not in ORIGINS or not re.fullmatch('[a-f0-9-]{36}', key) or not re.fullmatch('[A-Za-z0-9_-]{43}', token):
            raise AudioError('DESTINATION', 'Destinazione o delega non valida.')
        self.port = urlsplit(origin).port
        self.key, self.token = key, token

    def request(self, suffix='', data=None, method=None):
        # http.client ignores proxy, cookies, netrc, redirects and personal configuration.
        connection = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        body = data if isinstance(data, bytes) else json.dumps(data).encode() if data is not None else None
        headers = {'Authorization': 'Bearer ' + self.token}
        if body is not None:
            headers['Content-Type'] = 'application/octet-stream' if isinstance(data, bytes) else 'application/json'
        def expire():
            try:
                if connection.sock:
                    connection.sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
        timer = threading.Timer(5, expire)
        timer.daemon = True
        timer.start()
        try:
            connection.request(method or ('POST' if data is not None else 'GET'), '/api/audio-jobs/native/' + self.key + suffix, body, headers)
            response = connection.getresponse()
            payload = response.read(8193)
            if response.status in (401, 403, 404, 410):
                raise Revoked()
            if len(payload) > 8192 or response.status != 200:
                raise OSError('Consegna temporaneamente non disponibile.')
            value = json.loads(payload)
            if value.get('state') in TERMINAL:
                raise Revoked()
            return value
        finally:
            timer.cancel()
            connection.close()


class Delivery:
    def __init__(self, jobs):
        self.jobs = jobs
        self.root = private_directory((jobs.root or private_root()) / 'deliveries')
        self.stopping = threading.Event()
        self.threads = []
        self.recovered = False
        self.pending = {}
        self.revoked = set()

    def directory(self, key):
        if not re.fullmatch('[a-f0-9-]{36}', key):
            raise AudioError('PATH', 'Lavoro persistente non valido.')
        return private_directory(self.root / key)

    def attach(self, job, data, origin):
        if set(data) != {'id', 'token', 'expires', 'acceptUntil'} or origin not in ORIGINS:
            raise AudioError('DELEGATION', 'Delega non valida.')
        backend = Backend(origin, data['id'], data['token'])
        if (type(data['expires']) is not int or type(data['acceptUntil']) is not int
                or not time.time() * 1000 < data['acceptUntil'] <= time.time() * 1000 + 301000
                or not data['acceptUntil'] <= data['expires'] <= time.time() * 1000 + 86401000):
            raise AudioError('DELEGATION', 'Scadenza della delega non valida.')
        job['delegation'] = {**data, 'origin': origin}
        job['backend'] = backend
        job['detached'] = False

    def record(self, job, state, result=None):
        data = job['delegation']
        directory = self.directory(data['id'])
        if not (directory / 'delegate.bin').exists():
            atomic(directory / 'delegate.bin', crypt(data['token'].encode('ascii')))
        value = {'id': data['id'], 'origin': data['origin'], 'expires': data['expires'], 'acceptUntil': data['acceptUntil'],
                 'claim': job['id'], 'sourceHash': job['sha256'], 'state': state, 'result': result}
        atomic(directory / 'manifest.json', json.dumps(value).encode())
        return value

    def remove(self, key):
        directory = self.directory(key)
        # Only flat, known files owned by this subsystem, never external links.
        for path in directory.iterdir():
            if path.name not in {'manifest.json', 'manifest.json.tmp', 'delegate.bin', 'delegate.bin.tmp', 'result.mp3', 'result.mp3.tmp'} or path.is_symlink() or path.is_junction() or not path.is_file():
                raise AudioError('PATH', 'Directory di consegna non riconosciuta.')
        for path in directory.iterdir():
            path.unlink()
        directory.rmdir()

    def accept(self, job):
        self.record(job, 'processing')
        job['detached'] = True  # From now on the native supervisor resolves uncertain acceptance.
        backend = job['backend']
        delay = 1
        while not self.stopping.is_set() and not job['cancel'].is_set():
            if time.time() * 1000 >= job['delegation']['expires']:
                raise Revoked()
            try:
                value = backend.request()
                source = value['source']
                if source['hash'] != job['sha256'] or source['size'] != job['size']:
                    raise Revoked()
                if time.time() * 1000 >= job['delegation']['acceptUntil']:
                    # A lost reply may have committed acceptance; resolve before running anything.
                    if value.get('claim') != job['id'] or value['state'] not in {'accepted', 'processing'}:
                        raise Revoked()
                    return
                backend.request('/accept', {'claim': job['id'], 'sourceHash': job['sha256'], 'componentVersion': VERSION})
                return
            except (OSError, ValueError, http.client.HTTPException):
                if self.stopping.wait(delay):
                    break
                delay = min(10, delay * 2)
        raise Revoked()

    def monitor(self, job, done):
        while not done.wait(5):
            if time.time() * 1000 >= job['delegation']['expires']:
                job['cancel'].set()
                return
            try:
                job['backend'].request('/status', {'phase': job['phase'] if job['phase'] in {'prepare', 'copy', 'separate', 'convert'} else 'prepare'})
            except Revoked:
                job['cancel'].set()
                return
            except (OSError, ValueError, http.client.HTTPException):
                pass  # Offline does not extend the immutable deadline.

    def complete(self, job, result):
        directory = self.directory(job['delegation']['id'])
        temporary = directory / 'result.mp3.tmp'
        with job['output'].open('rb') as source, temporary.open('xb') as target:
            shutil.copyfileobj(source, target, CHUNK)
            target.flush()
            os.fsync(target.fileno())
        os.replace(temporary, directory / 'result.mp3')
        manifest = self.record(job, 'complete', result)
        self.spawn(manifest, job['backend'], job)

    def spawn(self, manifest, backend, job=None):
        self.pending[manifest['id']] = manifest['state']
        self.threads = [thread for thread in self.threads if thread.is_alive()]
        thread = threading.Thread(target=self.deliver, args=(manifest, backend, job), name='audio-delivery')
        self.threads.append(thread)
        thread.start()

    def deliver(self, manifest, backend, job=None):
        key, result = manifest['id'], manifest['result']
        directory = self.directory(key)
        delay = 1
        try:
            if manifest['state'] != 'complete':
                # No inference checkpoints. Never rerun an interrupted calculation.
                while not self.stopping.is_set() and time.time() * 1000 < manifest['expires']:
                    try:
                        backend.request('/status', {'phase': 'cancelled' if key in self.revoked or manifest['state'] == 'cancelled' else 'error' if manifest['state'] == 'error' else 'interrupted'})
                        break
                    except (OSError, ValueError, http.client.HTTPException):
                        self.stopping.wait(min(30, delay)); delay *= 2
                if self.stopping.is_set():
                    return
                self.remove(key)
                return
            audio = directory / 'result.mp3'
            if audio.is_symlink() or not audio.is_file() or audio.stat().st_size != result['size'] or digest(audio) != result['sha256']:
                raise Revoked()
            while not self.stopping.is_set() and time.time() * 1000 < manifest['expires']:
                if key in self.revoked or job and job['cancel'].is_set():
                    try:
                        backend.request('/status', {'phase': 'cancelled'})
                    except (OSError, ValueError, http.client.HTTPException):
                        manifest = {**manifest, 'state': 'cancelled', 'result': None}
                        atomic(directory / 'manifest.json', json.dumps(manifest).encode())
                        audio.unlink(missing_ok=True)
                        self.spawn(manifest, backend)
                        return
                    raise Revoked()
                try:
                    # Always resolve status first, including after a lost PUT/finalization reply.
                    value = backend.request()
                    if value['state'] in {'ready', 'saved'}:
                        self.remove(key)
                        if job:
                            job['deliveryDone'] = True
                            job['phase'] = 'delivered'
                        return
                    if value['state'] != 'receiving':
                        backend.request('/status', {'phase': 'delivery'})
                    value = backend.request('/result', {'size': result['size'], 'sha256': result['sha256']})
                    offset = value['received']
                    if type(offset) is not int or not 0 <= offset <= result['size'] or offset % CHUNK and offset != result['size']:
                        raise Revoked()
                    with audio.open('rb') as source:
                        if offset:
                            start = (offset - 1) // CHUNK * CHUNK
                            source.seek(start)
                            if hashlib.sha256(source.read(offset - start)).hexdigest() != value['lastHash']:
                                raise Revoked()
                        source.seek(offset)
                        while block := source.read(CHUNK):
                            if self.stopping.is_set():
                                return
                            if job and job['cancel'].is_set() or time.time() * 1000 >= manifest['expires']:
                                raise Revoked()
                            value = backend.request('/chunks/' + str(offset // CHUNK), block, 'PUT')
                            if value['received'] != offset + len(block) or value['chunkHash'] != hashlib.sha256(block).hexdigest():
                                raise Revoked()
                            offset += len(block)
                    backend.request('/complete', {})
                    # Acknowledge only through the following authoritative status read.
                    delay = 1
                except (OSError, ValueError, http.client.HTTPException):
                    if job:
                        job['phase'] = 'delivery'
                    self.stopping.wait(min(30, delay)); delay = min(30, delay * 2)
            if not self.stopping.is_set():
                self.remove(key)
        except Revoked:
            self.remove(key)
            if job:
                job['cancel'].set()
                job['phase'] = 'cancelled'
        finally:
            self.pending.pop(key, None)

    def recover(self):
        if self.recovered:
            return
        self.recovered = True
        for directory in self.root.iterdir():
            if not re.fullmatch('[a-f0-9-]{36}', directory.name) or directory.is_symlink() or directory.is_junction() or not directory.is_dir():
                continue
            try:
                path = directory / 'manifest.json'
                secret = directory / 'delegate.bin'
                if not path.exists():
                    self.remove(directory.name)
                    continue
                if path.is_symlink() or secret.is_symlink() or path.stat().st_size > 8192 or secret.stat().st_size > 8192:
                    continue
                manifest = json.loads(path.read_bytes())
                if manifest['id'] != directory.name or manifest['origin'] not in ORIGINS:
                    continue
                if manifest['expires'] <= time.time() * 1000:
                    self.remove(directory.name)
                    continue
                backend = Backend(manifest['origin'], manifest['id'], crypt(secret.read_bytes(), decrypt=True).decode('ascii'))
                self.spawn(manifest, backend)
            except (OSError, ValueError, KeyError, AudioError):
                # Unreadable DPAPI data is never treated as a valid authorization.
                continue

    def close(self):
        self.stopping.set()
        for thread in self.threads:
            thread.join()
