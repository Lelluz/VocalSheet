"""Un worker per istanza; budget, timeout e terminazione dell'albero Windows."""

import ctypes
from ctypes import wintypes
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import threading
import time

import psutil

from .catalog import AudioError, CHUNK, digest, install_model, private_directory
from .worker import MAX_INPUT, MAX_INTERMEDIATE, MEMORY_LIMIT, TIMEOUT
from .temporary import RunDirectory


class WindowsJob:
    """Job Object: kill-on-close, limite memoria aggregata; niente fallback permissivo."""
    def __init__(self):
        if os.name != 'nt':
            raise AudioError('PLATFORM', 'Il supervisore richiede Windows x64.')

        class IO(ctypes.Structure):
            _fields_ = [(name, ctypes.c_ulonglong) for name in ('readOps', 'writeOps', 'otherOps', 'readBytes', 'writeBytes', 'otherBytes')]

        class BASIC(ctypes.Structure):
            _fields_ = [('processTime', ctypes.c_longlong), ('jobTime', ctypes.c_longlong), ('flags', wintypes.DWORD),
                        ('minWorkingSet', ctypes.c_size_t), ('maxWorkingSet', ctypes.c_size_t),
                        ('activeProcessLimit', wintypes.DWORD), ('affinity', ctypes.c_size_t),
                        ('priority', wintypes.DWORD), ('scheduling', wintypes.DWORD)]

        class EXTENDED(ctypes.Structure):
            _fields_ = [('basic', BASIC), ('io', IO), ('processMemory', ctypes.c_size_t), ('jobMemory', ctypes.c_size_t),
                        ('peakProcessMemory', ctypes.c_size_t), ('peakJobMemory', ctypes.c_size_t)]

        self.kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        self.kernel.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
        self.kernel.CreateJobObjectW.restype = wintypes.HANDLE
        self.kernel.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
        self.kernel.QueryInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD, ctypes.c_void_p]
        self.kernel.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
        self.kernel.TerminateJobObject.argtypes = [wintypes.HANDLE, wintypes.UINT]
        self.kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        self.handle = self.kernel.CreateJobObjectW(None, None)
        if not self.handle:
            raise ctypes.WinError(ctypes.get_last_error())
        limits = EXTENDED()
        limits.basic.flags = 0x2000 | 0x200  # KILL_ON_JOB_CLOSE | JOB_MEMORY
        limits.jobMemory = MEMORY_LIMIT
        if not self.kernel.SetInformationJobObject(self.handle, 9, ctypes.byref(limits), ctypes.sizeof(limits)):
            self.close()
            raise ctypes.WinError(ctypes.get_last_error())

    def attach(self, process):
        if not self.kernel.AssignProcessToJobObject(self.handle, wintypes.HANDLE(int(process._handle))):
            process.kill()
            process.wait()
            raise AudioError('ISOLATION', 'Impossibile isolare il processo. Nessuna inferenza avviata.')

    def close(self):
        if self.handle:
            class ACCOUNTING(ctypes.Structure):
                _fields_ = [(name, ctypes.c_longlong) for name in ('userTime', 'kernelTime', 'periodUserTime', 'periodKernelTime')] + [
                    (name, wintypes.DWORD) for name in ('pageFaults', 'totalProcesses', 'activeProcesses', 'terminatedProcesses')]

            try:
                if not self.kernel.TerminateJobObject(self.handle, 1):
                    raise ctypes.WinError(ctypes.get_last_error())
                # TerminateJobObject è asincrono: attendere soltanto il worker
                # lascia i figli con handle aperti sui temporanei (WinError 32).
                deadline = time.monotonic() + 15
                while True:
                    accounting = ACCOUNTING()
                    if not self.kernel.QueryInformationJobObject(self.handle, 1, ctypes.byref(accounting), ctypes.sizeof(accounting), None):
                        raise ctypes.WinError(ctypes.get_last_error())
                    if accounting.activeProcesses == 0:
                        break
                    if time.monotonic() >= deadline:
                        raise AudioError('ISOLATION', 'Impossibile confermare l’arresto dei processi del motore.')
                    time.sleep(0.01)
            finally:
                self.kernel.CloseHandle(self.handle)
                self.handle = None


def child_environment(work):
    env = {key: value for key, value in os.environ.items() if key.upper() in ('SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE')}
    env.update({'TEMP': str(work), 'TMP': str(work), 'HOME': str(work), 'USERPROFILE': str(work),
                'LOCALAPPDATA': str(work), 'APPDATA': str(work), 'PATH': os.environ.get('SystemRoot', 'C:\\Windows') + '\\System32',
                'OMP_NUM_THREADS': '4', 'MKL_NUM_THREADS': '4', 'NUMBA_NUM_THREADS': '4',
                'NUMBA_THREADING_LAYER': 'workqueue',
                'NUMBA_CACHE_DIR': str(work / 'numba'), 'MPLCONFIGDIR': str(work / 'mpl'),
                'CUDA_VISIBLE_DEVICES': '-1', 'PYTHONUTF8': '1', 'PYTHONNOUSERSITE': '1'})
    return env


def worker_command(spec):
    if getattr(sys, 'frozen', False):
        return [sys.executable, '--worker', str(spec)]
    return [sys.executable, '-I', str(Path(__file__).resolve().parent.parent / 'entry.py'), '--worker', str(spec)]


class Runner:
    def __init__(self, root):
        self.root = Path(root)
        self.lock = threading.Lock()

    def run(self, source, destination, model_id, *, cancel=None, progress=lambda event: None, timeout=TIMEOUT,
            max_seconds=600, source_hash=None):
        if not self.lock.acquire(blocking=False):
            raise AudioError('BUSY', 'Un’elaborazione è già in corso.')
        try:
            return self._run(source, destination, model_id, cancel=cancel, progress=progress, timeout=min(timeout, TIMEOUT),
                             max_seconds=max_seconds, source_hash=source_hash)
        finally:
            self.lock.release()

    def _run(self, source, destination, model_id, *, cancel, progress, timeout, max_seconds, source_hash):
        if type(max_seconds) is not int or not 0 < max_seconds <= 600:
            raise AudioError('DURATION', 'Limite di durata non valido.')
        source, destination = Path(source), Path(destination)
        if source.suffix.lower() not in ('.mp3', '.wav') or not source.is_file() or not 0 < source.stat().st_size <= MAX_INPUT:
            raise AudioError('INPUT', 'Scegli un MP3 o WAV entro 100 MiB.')
        if destination.suffix.lower() != '.mp3' or destination.exists() or not destination.parent.is_dir():
            raise AudioError('DESTINATION', 'Scegli un nuovo file MP3 in una cartella esistente. Non sovrascrivo file.')
        model_directory = install_model(self.root, model_id)
        runs = private_directory(self.root / 'runs')
        if shutil.disk_usage(runs).free < MAX_INTERMEDIATE + 256 * 1024 ** 2:
            raise AudioError('DISK', 'Spazio insufficiente: servono almeno 768 MiB per i temporanei.')
        started = time.monotonic()
        with RunDirectory(runs) as temporary:
            work = Path(temporary)
            progress({'phase': 'copy'})
            h = hashlib.sha256()
            count = 0
            with source.open('rb') as original, (work / ('input' + source.suffix.lower())).open('xb') as copy:
                while block := original.read(CHUNK):
                    if cancel and cancel.is_set():
                        raise AudioError('CANCELLED', 'Elaborazione annullata.')
                    count += len(block)
                    if count > MAX_INPUT:
                        raise AudioError('INPUT', 'La sorgente supera 100 MiB.')
                    h.update(block)
                    copy.write(block)
            if source_hash is not None and h.hexdigest() != source_hash:
                raise AudioError('INPUT_HASH', 'La copia della sorgente non è completa.')
            spec = {'work': str(work), 'model': model_id, 'modelDirectory': str(model_directory),
                    'sourceHash': h.hexdigest(), 'extension': source.suffix.lower(), 'maxSeconds': max_seconds}
            spec_file = work / 'spec.json'
            spec_file.write_text(json.dumps(spec), encoding='utf-8')
            peak_memory, peak_disk = 0, 0
            last_phase = None
            status = {}
            job = WindowsJob()
            process = None
            def measurement():
                return {'wallSeconds': time.monotonic() - started, 'peakTreeRSSBytes': peak_memory,
                        'peakTemporaryBytes': peak_disk, 'samplingIntervalSeconds': 0.1,
                        'device': 'CPU', 'memoryLimitBytes': MEMORY_LIMIT}

            # Il worker attende il file go: il Job Object viene applicato prima di FFmpeg/torch.
            try:
                with (work / 'engine.log').open('wb') as log:
                    process = subprocess.Popen(worker_command(spec_file), cwd=work, env=child_environment(work),
                                               stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                                               creationflags=subprocess.CREATE_NO_WINDOW)
                    job.attach(process)
                    (work / 'go').touch()
                    monitor = psutil.Process(process.pid)
                    while True:
                        if cancel and cancel.is_set():
                            raise AudioError('CANCELLED', 'Elaborazione annullata.')
                        if time.monotonic() - started > timeout:
                            raise AudioError('TIMEOUT', 'Tempo massimo di elaborazione superato.')
                        try:
                            children = [monitor, *monitor.children(recursive=True)]
                            memory = sum(p.memory_info().rss for p in children if p.is_running())
                            peak_memory = max(peak_memory, memory)
                        except psutil.Error:
                            pass
                        disk = sum(p.stat().st_size for p in work.rglob('*') if p.is_file())
                        peak_disk = max(peak_disk, disk)
                        if disk > MAX_INTERMEDIATE or (work / 'engine.log').stat().st_size > 1024 ** 2:
                            raise AudioError('BUDGET', 'Superato il budget di file temporanei o log.')
                        try:
                            status = json.loads((work / 'status.json').read_text(encoding='utf-8'))
                        except (OSError, ValueError):
                            pass
                        if status.get('phase') != last_phase and status:
                            progress(status)
                            last_phase = status['phase']
                        if process.poll() is not None:
                            # Il worker può pubblicare ready/errore fra la lettura e poll().
                            # Dopo l'uscita il suo ultimo replace atomico è stabile.
                            try:
                                status = json.loads((work / 'status.json').read_text(encoding='utf-8'))
                            except (OSError, ValueError):
                                pass
                            if status and status.get('phase') != last_phase:
                                progress(status)
                            break
                        time.sleep(0.1)
                    if process.returncode != 0 or status.get('phase') != 'ready':
                        # I log restano fuori dal report condivisibile: possono contenere percorsi.
                        diagnostic = self.root / 'last-engine-error.log'
                        shutil.copyfile(work / 'engine.log', diagnostic)
                        raise AudioError(status.get('code', 'PROCESS'), status.get('message', 'Processo interrotto: memoria insufficiente o errore del motore.'))
                    result = work / 'result.mp3'
                    if digest(result) != status['result']['hash']:
                        raise AudioError('OUTPUT_HASH', 'Risultato incompleto.')
                    # Create-new preserva un file creato durante il calcolo; la copia fallita viene rimossa.
                    created = False
                    try:
                        with destination.open('xb') as output, result.open('rb') as audio:
                            created = True
                            shutil.copyfileobj(audio, output, CHUNK)
                            output.flush()
                            os.fsync(output.fileno())
                    except BaseException:
                        if created:
                            destination.unlink(missing_ok=True)
                        raise
                    status['measurement'] = measurement()
                    return status
            except BaseException as error:
                # Anche timeout e annullamento sono evidenze sui limiti del motore.
                # Non includere messaggi/log: possono contenere percorsi personali.
                error.measurement = measurement()
                raise
            finally:
                job.close()
                if process:
                    process.wait(timeout=15)
