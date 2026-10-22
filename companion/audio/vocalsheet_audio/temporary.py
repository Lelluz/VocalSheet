"""Solo directory di lavoro proprie: lock attivo e pulizia dopo un crash."""

import json
from pathlib import Path
import re
import shutil
import tempfile
import time

MARKER = {'kind': 'vocalsheet-audio-probe-run', 'version': 1}


def linked(path):
    return path.is_symlink() or path.is_junction()


def lock_file(file):
    import msvcrt
    file.seek(0)
    msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)


def clean_interrupted(runs):
    runs = Path(runs)
    if not runs.is_dir() or linked(runs):
        return
    for directory in runs.iterdir():
        if not re.fullmatch(r'run-[a-z0-9_]{8}', directory.name) or not directory.is_dir() or linked(directory):
            continue
        marker = directory / '.vocalsheet-audio-run'
        lock = directory / 'run.lock'
        try:
            if linked(marker) or linked(lock) or marker.stat().st_size > 256 or json.loads(marker.read_text()) != MARKER:
                continue
            # Non seguire né cancellare alberi che contengono collegamenti.
            if any(linked(path) for path in directory.rglob('*')):
                continue
            with lock.open('r+b') as file:
                lock_file(file)
                # Acquisibile soltanto dopo l'uscita del supervisore precedente.
            shutil.rmtree(directory)
        except (OSError, ValueError):
            continue


class RunDirectory:
    def __init__(self, runs):
        self.runs = runs
        self.temporary = None
        self.lock = None

    def __enter__(self):
        clean_interrupted(self.runs)
        self.temporary = tempfile.TemporaryDirectory(prefix='run-', dir=self.runs)
        path = Path(self.temporary.name)
        (path / '.vocalsheet-audio-run').write_text(json.dumps(MARKER), encoding='utf-8')
        self.lock = (path / 'run.lock').open('x+b')
        self.lock.write(b'0')
        self.lock.flush()
        lock_file(self.lock)
        return str(path)

    def __exit__(self, *exception):
        if self.lock:
            self.lock.close()
        if self.temporary:
            # Windows può ritardare il rilascio degli handle anche dopo l'uscita
            # dell'albero. Ritenta solo le violazioni di condivisione/lock, senza
            # nascondere errori di permessi o allargare la directory da pulire.
            deadline = time.monotonic() + 3
            while True:
                try:
                    self.temporary.cleanup()
                    break
                except PermissionError as error:
                    if getattr(error, 'winerror', None) not in (32, 33) or time.monotonic() >= deadline:
                        raise
                    time.sleep(0.01)
