"""Harness E2E: finestra Tk nascosta, veri pulsanti; comandi solo via stdin."""

import json
from pathlib import Path
import queue
import shutil
import sys
import tempfile
import threading
import tkinter as tk
from unittest.mock import patch
import psutil

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'companion' / 'audio'))
from vocalsheet_audio.service import ServiceState
from vocalsheet_audio.service_window import open_service_window
from vocalsheet_audio.catalog import load_catalog, verified_model

temporary = tempfile.TemporaryDirectory(prefix='vocalsheet-browser-jobs-')
root = Path(temporary.name)
mode = sys.argv[1] if len(sys.argv) > 1 else 'success'
patches = []
if mode == 'real':
    source = Path(sys.argv[2]) / 'models' / 'mdx-karaoke'
    model = load_catalog()['models']['mdx-karaoke']
    if not verified_model(source, model):
        raise RuntimeError('Cache MDX di test mancante o corrotta; nessun download automatico.')
    target = root / 'models' / 'mdx-karaoke'
    target.mkdir(parents=True)
    for asset in model['files']:
        shutil.copyfile(source / asset['name'], target / asset['name'])
else:
    if mode not in ('success', 'cancel', 'persist', 'preview'):
        raise ValueError('Modalità fixture non valida')
    patches = [patch('vocalsheet_audio.process.install_model', return_value=root / 'model'),
               patch('vocalsheet_audio.process.worker_command', side_effect=lambda spec: [sys.executable,
                   str(Path(__file__).resolve().parents[2] / 'companion/audio/tests/fixtures/worker.py'), str(spec), mode])]
    for item in patches:
        item.start()
state = ServiceState(root=root)
window = tk.Tk()
window.withdraw()
commands = queue.Queue()


def widgets(parent):
    for widget in parent.winfo_children():
        yield widget
        yield from widgets(widget)


def receive():
    for line in sys.stdin:
        commands.put(json.loads(line))
    commands.put({'operation': 'close'})


def answer():
    with state.lock:
        pending, linked = state.snapshot()
        print(json.dumps({'pending': pending, 'linked': linked,
                          'transfers': sum(bool(link['transfer']) for link in state.links.values()),
                          'jobs': [state.jobs.status(j) for j in state.jobs.items.values()],
                          'active': bool(state.jobs.active),
                          'workerProcesses': len(psutil.Process().children(recursive=True)),
                          'temporaryFiles': sum(1 for folder in ('runs', 'browser-runs') for p in (root / folder).rglob('*') if p.is_file())}), flush=True)


def poll():
    try:
        command = commands.get_nowait()
    except queue.Empty:
        window.after(30, poll)
        return
    operation = command['operation']
    if operation == 'close':
        window.tk.call(window.protocol('WM_DELETE_WINDOW'))
        return
    buttons = [w for w in widgets(window) if w.winfo_class() == 'TButton']
    if operation in ('approve', 'reject'):
        label = ('Approva ' if operation == 'approve' else 'Rifiuta ') + command['code']
        button = next((w for w in buttons if w.cget('text') == label), None)
        if button is None:
            commands.put(command)
            window.after(30, poll)
            return
        button.invoke()
    elif operation == 'revoke':
        with state.lock:
            expected = {'Revoca ' + key[:6] for key in state.links}
        if {w.cget('text') for w in buttons if w.cget('text').startswith('Revoca ')} != expected:
            commands.put(command)
            window.after(30, poll)
            return
        for widget in buttons:
            if widget.cget('text').startswith('Revoca '):
                widget.invoke()
    elif operation != 'snapshot':
        raise ValueError('Comando di fixture non valido')
    answer()
    window.after(30, poll)


threading.Thread(target=receive, daemon=True).start()
window.after(50, lambda: print(json.dumps({'ready': True}), flush=True))
window.after(60, poll)
with patch('tkinter.Tk', return_value=window), patch('vocalsheet_audio.service_window.ServiceState', return_value=state):
    result = open_service_window()
for item in patches:
    item.stop()
temporary.cleanup()
sys.exit(result)
