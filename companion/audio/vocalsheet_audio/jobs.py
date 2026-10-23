"""Lavori effimeri del browser; il motore resta nel Runner isolato."""

import hashlib
from pathlib import Path
import re
import secrets
import shutil
import threading
import time

from .catalog import AudioError, digest, private_directory, private_root
from .process import Runner
from .temporary import RunDirectory
from .worker import MAX_INPUT, MAX_INTERMEDIATE, MAX_OUTPUT, TIMEOUT
from .service import CHUNK, reject

UPLOAD_SECONDS = 300
RESULT_SECONDS = 300
APPLICATION_SECONDS = 300


class Jobs:
    def __init__(self, state, root=None, runner=None):
        self.state = state
        self.root = Path(root) if root is not None else None
        self.runner = runner
        self.items = {}
        self.active = None
        self.timeout = TIMEOUT
        self.delivery = None

    def durable_create(self, owner, data, origin):
        from .delivery import Delivery
        if self.delivery is None:
            self.delivery = Delivery(self)
        delegation = data['delegation']
        for job in self.items.values():
            if job.get('delegation', {}).get('id') == delegation.get('id'):
                if job['owner'] != owner or job['delegation']['token'] != delegation.get('token'):
                    reject(409, 'JOB_EXISTS', 'Lavoro già preso in carico.')
                return {'id': job['id'], 'chunkBytes': CHUNK}
        if len(list(self.delivery.root.iterdir())) >= 4:
            reject(409, 'RESULT_LIMIT', 'Consegna o scarta i risultati locali in attesa (massimo quattro).')
        created = self.create(owner, data)
        job = self.items[created['id']]
        try:
            self.delivery.attach(job, delegation, origin)
        except Exception:
            self.cancel(job)
            raise
        return created

    def create(self, owner, data):
        if (type(data['size']) is not int or not 0 < data['size'] <= MAX_INPUT
                or data['format'] not in ('mp3', 'wav') or not isinstance(data['sha256'], str)
                or not re.fullmatch('[a-f0-9]{64}', data['sha256'])):
            reject(413, 'INPUT', 'Scegli un MP3 o WAV entro 100 MiB e cinque minuti, con hash SHA-256.')
        if self.active:
            reject(409, 'BUSY', 'Un lavoro è già attivo. Annullalo o attendi il completamento.')
        if any(j['owner'] == owner and not j.get('detached') for j in self.items.values()):
            reject(409, 'JOB_EXISTS', 'Scarta prima il lavoro precedente.')
        root = self.root or private_root()
        runs = private_directory(root / 'browser-runs')
        if shutil.disk_usage(runs).free < MAX_INTERMEDIATE + MAX_INPUT + 256 * 1024 ** 2:
            reject(507, 'DISK', 'Spazio insufficiente per sorgente e temporanei audio.')
        temporary = RunDirectory(runs)
        work = Path(temporary.__enter__())
        try:
            file = (work / ('source.' + data['format'])).open('x+b')
        except BaseException:
            temporary.__exit__(None, None, None)
            raise
        job = {'id': secrets.token_urlsafe(24), 'owner': owner, 'size': data['size'], 'sha256': data['sha256'],
               'received': 0, 'hasher': hashlib.sha256(), 'phase': 'upload', 'file': file,
               'source': Path(file.name), 'output': work / 'result.mp3', 'temporary': temporary,
               'deadline': self.state.clock() + UPLOAD_SECONDS, 'cancel': threading.Event(),
               'thread': None, 'running': False, 'discard': False}
        self.items[job['id']] = job
        self.active = job
        if self.runner is None:
            self.runner = Runner(root)
        return {'id': job['id'], 'chunkBytes': CHUNK}

    def get(self, owner, key):
        job = self.items.get(key)
        if not job or job['owner'] != owner:
            reject(404, 'JOB', 'Lavoro assente o scaduto.')
        return job

    def status(self, job):
        value = {key: job[key] for key in ('id', 'phase', 'received', 'size')}
        if job.get('error'):
            value['error'] = job['error']
        if job['phase'] == 'ready':
            value['result'] = job['result']
        return value

    def chunk(self, job, index, data):
        offset = index * CHUNK
        expected = min(CHUNK, job['size'] - offset)
        if job['phase'] != 'upload' or expected <= 0 or len(data) != expected or offset > job['received']:
            reject(409, 'OFFSET', 'Dimensione o ordine dei blocchi non valido.')
        file = job['file']
        file.seek(offset)
        if offset < job['received']:
            if file.read(expected) != data:
                reject(409, 'CHUNK_CONFLICT', 'Il blocco ripetuto contiene byte diversi.')
        else:
            file.write(data)
            job['hasher'].update(data)
            job['received'] += len(data)
        return {'received': job['received'], 'sha256': hashlib.sha256(data).hexdigest()}

    def start(self, job):
        if job.get('delegation') and job['phase'] != 'upload':
            return self.status(job)
        if job['phase'] != 'upload' or job['received'] != job['size']:
            reject(409, 'INCOMPLETE', 'Trasferimento incompleto o lavoro già avviato.')
        if job['hasher'].hexdigest() != job['sha256']:
            self.cancel(job, discard=False)
            job['phase'] = 'error'
            job['error'] = {'code': 'INPUT_HASH', 'message': 'Hash della sorgente non corrispondente.'}
            reject(409, 'INPUT_HASH', job['error']['message'])
        job['file'].close()
        job['file'] = None
        job['phase'] = 'prepare'
        job['running'] = True
        job['deadline'] = self.state.clock() + self.timeout
        thread = threading.Thread(target=self.run, args=(job,), name='audio-job')
        job['thread'] = thread
        try:
            thread.start()
        except RuntimeError:
            job['running'], job['thread'] = False, None
            self.cancel(job)
            reject(503, 'ENGINE', 'Impossibile avviare il lavoro. Controlla le risorse locali.')
        return self.status(job)

    def run(self, job):
        def progress(event):
            with self.state.lock:
                if not job['cancel'].is_set() and event.get('phase') in ('copy', 'prepare', 'separate', 'convert'):
                    job['phase'] = event['phase']
        result, error = None, None
        monitored = threading.Event()
        monitor = None
        try:
            if job.get('delegation'):
                self.delivery.accept(job)
                job['deadline'] = self.state.clock() + self.timeout
                monitor = threading.Thread(target=self.delivery.monitor, args=(job, monitored), name='audio-authorization')
                monitor.start()
            report = self.runner.run(job['source'], job['output'], 'mdx-karaoke', cancel=job['cancel'],
                                     progress=progress, timeout=self.timeout, max_seconds=APPLICATION_SECONDS,
                                     source_hash=job['sha256'])
            size = job['output'].stat().st_size
            metadata = report['result']
            if (not 0 < size <= MAX_OUTPUT or metadata['size'] != size or digest(job['output']) != metadata['hash']
                    or metadata['channels'] != 2 or metadata['sampleRate'] != 44100
                    or not 0 < metadata['duration'] <= APPLICATION_SECONDS):
                raise AudioError('OUTPUT', 'Risultato audio non valido.')
            result = {'size': size, 'sha256': metadata['hash'], 'mime': 'audio/mpeg',
                      'duration': metadata['duration'], 'channels': 2, 'sampleRate': 44100}
        except Exception as failure:
            from .delivery import Revoked
            if isinstance(failure, Revoked):
                job['cancel'].set()
            # I dettagli del motore/log possono contenere percorsi: non esporli al browser.
            error = {'code': failure.code if isinstance(failure, AudioError) else 'ENGINE',
                     'message': 'Elaborazione non riuscita. Controlla modello, formato, durata e risorse locali.'}
        finally:
            monitored.set()
            if monitor:
                monitor.join()
            if job.get('delegation'):
                try:
                    if result and not job['cancel'].is_set():
                        self.delivery.complete(job, result)
                    else:
                        try:
                            phase = 'interrupted' if self.delivery.stopping.is_set() else 'cancelled' if job['cancel'].is_set() else 'error'
                            job['backend'].request('/status', {'phase': phase})
                            self.delivery.remove(job['delegation']['id'])
                        except Exception as failure:
                            from .delivery import Revoked
                            if isinstance(failure, Revoked):
                                self.delivery.remove(job['delegation']['id'])
                            else:
                                phase = 'interrupted' if self.delivery.stopping.is_set() else 'cancelled' if job['cancel'].is_set() else 'error'
                                manifest = self.delivery.record(job, phase)
                                self.delivery.spawn(manifest, job['backend'])
                            # Offline: an interrupted manifest is reconciled on the next launch.
                except Exception:
                    error = {'code': 'DELIVERY', 'message': 'Impossibile conservare il risultato completo sul PC.'}
            # Runner ritorna solo dopo la terminazione dell'intero Job Object e la propria pulizia.
            with self.state.lock:
                if job['cancel'].is_set():
                    self.cleanup(job)
                    job['phase'] = 'error' if job.get('timedOut') else 'cancelled'
                    if job.get('timedOut'):
                        job['error'] = {'code': 'TIMEOUT', 'message': 'Tempo massimo di elaborazione superato.'}
                elif error:
                    self.cleanup(job)
                    job['phase'], job['error'] = 'error', error
                else:
                    job['source'].unlink()
                    job['phase'], job['result'] = ('delivered' if job.get('deliveryDone') else 'delivery' if job.get('delegation') else 'ready'), result
                    if job.get('delegation'):
                        self.cleanup(job)
                job['deadline'] = self.state.clock() + (86400 if job.get('delegation') else RESULT_SECONDS)
                job['running'] = False
                if self.active is job:
                    self.active = None
                if job['discard']:
                    self.items.pop(job['id'], None)

    def cleanup(self, job):
        if job['file']:
            job['file'].close()
            job['file'] = None
        if job['temporary']:
            job['temporary'].__exit__(None, None, None)
            job['temporary'] = None

    def cancel(self, job, discard=True):
        job['cancel'].set()
        job['discard'] = job['discard'] or discard
        if job['running']:
            job['phase'] = 'cancelling'
        else:
            self.cleanup(job)
            job['phase'] = 'cancelled'
            job['deadline'] = self.state.clock() + RESULT_SECONDS
            if self.active is job:
                self.active = None
            if discard:
                self.items.pop(job['id'], None)

    def revoke(self, owner):
        for job in list(self.items.values()):
            if job['owner'] == owner and not job.get('detached'):
                self.cancel(job)

    def sweep(self):
        now = self.state.clock()
        for job in list(self.items.values()):
            if job.get('detached'):
                if self.state.clock() >= job['deadline'] and job['running']:
                    job['timedOut'] = True
                    self.cancel(job, discard=False)
                elif not job['running'] and (job.get('deliveryDone') or job['phase'] in ('delivered', 'cancelled', 'error') or time.time() * 1000 >= job['delegation']['expires']):
                    self.cancel(job)
                continue
            if now >= job['deadline']:
                if job['running']:
                    if job['phase'] != 'cancelling':
                        job['timedOut'] = True
                    self.cancel(job, discard=False)
                else:
                    self.cancel(job)

    def wait_closed(self, threads):
        # Mai attendere con state.lock: progress/finally devono poterlo acquisire.
        for thread in threads:
            thread.join()

    def read(self, job, value):
        if job['phase'] != 'ready':
            reject(409, 'NOT_READY', 'Il risultato non è disponibile.')
        match = re.fullmatch(r'bytes=([0-9]{1,8})-([0-9]{1,8})', value)
        if not match:
            reject(416, 'RANGE', 'Richiedi un singolo intervallo di massimo 64 KiB.')
        start, end = map(int, match.groups())
        size = job['result']['size']
        if not 0 <= start <= end < size or end - start + 1 > CHUNK:
            reject(416, 'RANGE', 'Intervallo fuori limite.')
        with job['output'].open('rb') as audio:
            audio.seek(start)
            data = audio.read(end - start + 1)
        return 206, data, {'Content-Range': f'bytes {start}-{end}/{size}'}
