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
import ctypes
import os

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'companion' / 'audio'))
from vocalsheet_audio.service import ServiceState
from vocalsheet_audio.service_window import open_service_window
from vocalsheet_audio.catalog import load_catalog, verified_model
from vocalsheet_audio.delivery import Backend

backend_port = None
backend_request = Backend.request


def request_fixture_backend(self, *args, **kwargs):
    if backend_port is not None:
        self.port = backend_port
    return backend_request(self, *args, **kwargs)


patch('vocalsheet_audio.delivery.Backend.request', request_fixture_backend).start()

temporary = tempfile.TemporaryDirectory(prefix='vocalsheet-browser-jobs-')
root = Path(temporary.name)
if '--work-root' in sys.argv:
    root = Path(sys.argv[sys.argv.index('--work-root') + 1]).resolve()
    if not root.is_relative_to(Path(tempfile.gettempdir()).resolve()) or root.is_symlink() or root.is_junction():
        raise ValueError('Root di fixture esterna non temporanea')
    root.mkdir(parents=True, exist_ok=True)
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
    if mode not in ('success', 'cancel', 'persist', 'preview', 'durable-slow'):
        raise ValueError('Modalità fixture non valida')
    patches = [patch('vocalsheet_audio.model_setup.verified_model', return_value=True),
               patch('vocalsheet_audio.process.install_model', return_value=root / 'model'),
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
                          'pendingResults': sum(1 for path in (root / 'deliveries').glob('*/result.mp3') if path.is_file()),
                          'temporaryFiles': sum(1 for folder in ('runs', 'browser-runs') for p in (root / folder).rglob('*') if p.is_file())}), flush=True)


def poll():
    global backend_port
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
    if operation == 'background-browser':
        user32 = ctypes.windll.user32
        user32.GetWindowTextLengthW.argtypes = [ctypes.c_void_p]
        user32.GetWindowTextW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_int]
        user32.IsWindowVisible.argtypes = [ctypes.c_void_p]
        user32.GetAncestor.argtypes = [ctypes.c_void_p, ctypes.c_uint]
        user32.GetAncestor.restype = ctypes.c_void_p
        user32.GetForegroundWindow.restype = ctypes.c_void_p
        user32.SetForegroundWindow.argtypes = [ctypes.c_void_p]
        target = []
        callback_type = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)

        def visit(handle, unused):
            size = user32.GetWindowTextLengthW(handle)
            title = ctypes.create_unicode_buffer(size + 1)
            user32.GetWindowTextW(handle, title, size + 1)
            if title.value.startswith(command['title']) and user32.IsWindowVisible(handle):
                target.append(handle)
            return True

        user32.EnumWindows(callback_type(visit), None)
        if len(target) != 1:
            commands.put(command)
            window.after(50, poll)
            return
        user32.ShowWindow(ctypes.c_void_p(target[0]), 6)
        window.deiconify()
        window.update()
        window.lift()
        window.focus_force()
        native_handle = user32.GetAncestor(window.winfo_id(), 2)
        user32.GetWindowThreadProcessId.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_ulong)]
        foreground = user32.GetForegroundWindow()
        foreground_thread = user32.GetWindowThreadProcessId(foreground, None)
        current_thread = ctypes.windll.kernel32.GetCurrentThreadId()
        attached = user32.AttachThreadInput(current_thread, foreground_thread, True) if foreground_thread != current_thread else False
        try:
            user32.SetForegroundWindow(native_handle)
            window.update()
        finally:
            if attached:
                user32.AttachThreadInput(current_thread, foreground_thread, False)
        foreground_pid = ctypes.c_ulong()
        user32.GetWindowThreadProcessId(user32.GetForegroundWindow(), ctypes.byref(foreground_pid))
        print(json.dumps({'minimized': bool(user32.IsIconic(ctypes.c_void_p(target[0]))),
                          'foregroundNative': foreground_pid.value == os.getpid()}), flush=True)
        window.after(30, poll)
        return
    elif operation == 'backend':
        from urllib.parse import urlsplit
        address = urlsplit(command['origin'])
        if address.hostname != '127.0.0.1' or address.scheme != 'http':
            raise ValueError('Backend di fixture non locale')
        backend_port = address.port
    elif operation in ('approve', 'reject'):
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
        if {w.cget('text') for w in buttons if w.cget('text').startswith('Revoca ') and not w.cget('text').startswith('Revoca lavoro ')} != expected:
            commands.put(command)
            window.after(30, poll)
            return
        for widget in buttons:
            if widget.cget('text').startswith('Revoca ') and not widget.cget('text').startswith('Revoca lavoro '):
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
