"""Processo simulato: non importa né prova il separatore."""

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time

spec = json.loads(Path(sys.argv[1]).read_text())
work = Path(spec['work'])
while not (work / 'go').is_file():
    time.sleep(0.01)
mode = sys.argv[2]


def status(value):
    temporary = work / 'status.tmp'
    temporary.write_text(json.dumps(value), encoding='utf-8')
    temporary.replace(work / 'status.json')


if mode in ('cancel', 'timeout'):
    child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(120)'])
    status({'phase': 'separate', 'child': child.pid})
    time.sleep(120)
elif mode == 'log':
    print('x' * (2 * 1024 ** 2), flush=True)
    time.sleep(120)
elif mode == 'error':
    status({'phase': 'error', 'code': 'MEMORY', 'message': 'Memoria insufficiente (simulata).'})
    sys.exit(1)
elif mode == 'memory':
    # Il test abbassa il limite del Job Object prima di lanciare questo processo.
    value = bytearray(256 * 1024 ** 2)
    time.sleep(120)
else:
    if mode == 'durable-slow':
        status({'phase': 'separate'})
        time.sleep(65)
    if mode == 'finish-race':
        status({'phase': 'convert', 'pid': os.getpid()})
        while not (work / 'finish').is_file():
            time.sleep(0.01)
    duration = 75 if mode == 'preview' else 1
    value = (bytes([255, 251, 208, 0]) + bytes(831)) * (2871 if mode == 'preview' else 39) if mode in ('persist', 'preview', 'durable-slow') else b'fixture-result'
    (work / 'result.mp3').write_bytes(value)
    status({'phase': 'ready', 'result': {'hash': hashlib.sha256(value).hexdigest(), 'size': len(value),
            'duration': duration, 'channels': 2, 'sampleRate': 44100}})
