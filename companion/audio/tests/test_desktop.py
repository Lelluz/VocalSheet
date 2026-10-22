"""Contratti della finestra Tk con root nascosta, senza separazione reale."""

import gc
import os
from pathlib import Path
import tempfile
import threading
import tkinter as tk
import unittest
from unittest.mock import patch

from vocalsheet_audio.catalog import AudioError
from vocalsheet_audio.desktop import open_window


def widgets(parent):
    for widget in parent.winfo_children():
        yield widget
        yield from widgets(widget)


@unittest.skipUnless(os.name == 'nt', 'GUI del prototipo Windows')
class DesktopTests(unittest.TestCase):
    def tearDown(self):
        # Tcl deve liberare i cicli delle finestre distrutte sul thread principale,
        # prima che un test successivo avvii thread HTTP che attivano il GC.
        gc.collect()

    def test_opening_does_not_download_or_start_inference(self):
        window = tk.Tk()
        window.withdraw()
        errors = []
        def inspect():
            try:
                labels = [widget.cget('text') for widget in widgets(window) if 'text' in widget.keys()]
                self.assertIn('Genera una base di prova', labels)
                self.assertIn('Installa candidato…', labels)
                self.assertEqual(str(next(w for w in widgets(window) if 'text' in w.keys() and w.cget('text') == 'Salva copia della base…').cget('state')), 'disabled')
            except Exception as error:
                errors.append(error)
            finally:
                window.tk.call(window.protocol('WM_DELETE_WINDOW'))
        with tempfile.TemporaryDirectory() as temporary, patch('tkinter.Tk', return_value=window), \
             patch('vocalsheet_audio.desktop.install_model') as install, patch('vocalsheet_audio.desktop.Runner') as runner:
            window.after(30, inspect)
            open_window(Path(temporary))
            install.assert_not_called()
            runner.assert_not_called()
        if errors:
            raise errors[0]

    def test_closing_cancels_and_waits_for_running_task(self):
        window = tk.Tk()
        window.withdraw()
        entered, stopped = threading.Event(), threading.Event()
        def run(*args, cancel, **kwargs):
            entered.set()
            cancel.wait(5)
            if cancel.is_set():
                stopped.set()
            raise AudioError('CANCELLED', 'Annullato (fixture).')
        def begin():
            buttons = {w.cget('text'): w for w in widgets(window) if 'text' in w.keys()}
            buttons['Scegli originale…'].invoke()
            buttons['Genera una base di prova'].invoke()
            window.after(50, lambda: window.tk.call(window.protocol('WM_DELETE_WINDOW')))
        with tempfile.TemporaryDirectory() as temporary, patch('tkinter.Tk', return_value=window), \
             patch('tkinter.filedialog.askopenfilename', return_value=str(Path(temporary) / 'fixture.wav')), \
             patch('vocalsheet_audio.desktop.Runner') as runner:
            runner.return_value.run.side_effect = run
            window.after(30, begin)
            open_window(Path(temporary))
        self.assertTrue(entered.is_set())
        self.assertTrue(stopped.is_set())


if __name__ == '__main__':
    unittest.main()
