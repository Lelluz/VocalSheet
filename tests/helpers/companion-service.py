"""Harness E2E: finestra Tk nascosta, veri pulsanti; comandi solo via stdin."""

import json
from pathlib import Path
import queue
import sys
import threading
import tkinter as tk
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'companion' / 'audio'))
from vocalsheet_audio.service import ServiceState
from vocalsheet_audio.service_window import open_service_window

state = ServiceState()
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
                          'transfers': sum(bool(link['transfer']) for link in state.links.values())}), flush=True)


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
sys.exit(result)
