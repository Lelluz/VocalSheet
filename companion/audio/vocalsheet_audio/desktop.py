"""Finestra del laboratorio fase 1: non è ancora il servizio di abbinamento."""

import json
from pathlib import Path
import queue
import shutil
import threading
import tkinter as tk
from tkinter import filedialog, messagebox, ttk
import uuid

from .catalog import install_model, load_catalog, private_directory
from .process import Runner


def open_window(directory):
    directory = private_directory(directory)
    window = tk.Tk()
    window.title('VocalSheet Audio — laboratorio locale')
    window.geometry('650x520')
    window.minsize(420, 460)
    frame = ttk.Frame(window, padding=20)
    frame.pack(fill='both', expand=True)
    catalog = load_catalog()
    ttk.Label(frame, text='Prova del motore · fase 1', font=('Segoe UI', 16, 'bold')).pack(anchor='w')
    ttk.Label(frame, wraplength=570, text='Il laboratorio genera un nuovo MP3 sul computer. Non modifica brani o dati VocalSheet. '
              'I candidati non sono ancora approvati per la distribuzione.').pack(anchor='w', pady=(8, 16))
    selected_model = tk.StringVar(value='mdx-karaoke')
    ttk.Label(frame, text='Candidato da misurare (sviluppo)').pack(anchor='w')
    model = ttk.Combobox(frame, textvariable=selected_model, values=list(catalog['models']), state='readonly')
    model.pack(fill='x', pady=(4, 12))
    ttk.Label(frame, wraplength=570, text='Dispositivo: CPU · massimo 100 MiB / 10 minuti · timeout 30 minuti\n'
              'Limite memoria: 8 GiB · riservare almeno 768 MiB per i temporanei.\n'
              'Limiti sperimentali: nessuna garanzia di qualità o tempo residuo.').pack(anchor='w')
    selected_source = tk.StringVar(value='Nessuna traccia selezionata')
    source = None
    result = None
    task = None
    closing = False
    events = queue.Queue()
    cancel = threading.Event()
    status = tk.StringVar(value='Seleziona un originale e installa il candidato con consenso.')
    buttons = ttk.Frame(frame)
    buttons.pack(fill='x', pady=(16, 8))

    def pick():
        nonlocal source
        path = filedialog.askopenfilename(parent=window, title='Scegli la traccia originale', filetypes=[('Audio MP3/WAV', '*.mp3 *.wav')])
        if path:
            source = Path(path)
            selected_source.set(source.name)

    choose = ttk.Button(buttons, text='Scegli originale…', command=pick)
    choose.pack(side='left')
    ttk.Label(frame, textvariable=selected_source, wraplength=570).pack(anchor='w', pady=4)

    def busy(value):
        for widget in (choose, install, start, model):
            widget.configure(state='disabled' if value else 'readonly' if widget is model else 'normal')
        stop.configure(state='normal' if value else 'disabled')
        save.configure(state='normal' if result and not value else 'disabled')

    def launch(operation):
        nonlocal task
        cancel.clear()
        busy(True)
        def execute():
            try:
                value = operation()
                events.put(('done', value))
            except Exception as error:
                events.put(('error', str(error)))
        task = threading.Thread(target=execute, daemon=False)
        task.start()

    def install_selected():
        key = selected_model.get()
        data = catalog['models'][key]
        size = sum(a['size'] for a in data['files']) / 1024 ** 2
        if not messagebox.askokcancel('Download del candidato', f'{data["label"]}\n\nDownload: {size:.1f} MiB. Riservare altri 512 MiB.\n'
                                      f'{data["licenseStatus"]}\n\nVuoi scaricare questi file verificati per la prova locale?', parent=window):
            return
        launch(lambda: install_model(directory, key, consent=True, cancel=cancel, progress=lambda e: events.put(('progress', e))))

    def generate():
        nonlocal result
        if not source:
            messagebox.showinfo('Manca la sorgente', 'Scegli prima una traccia con voce MP3 o WAV.', parent=window)
            choose.focus_set()
            return
        result = None
        outputs = private_directory(directory / 'results')
        target = outputs / f'{uuid.uuid4()}.mp3'
        key = selected_model.get()
        def operation():
            report = Runner(directory).run(source, target, key, cancel=cancel, progress=lambda e: events.put(('progress', e)))
            target.with_suffix('.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
            return target
        launch(operation)

    def save_result():
        if not result:
            return
        target = filedialog.asksaveasfilename(parent=window, title='Salva una copia della base', defaultextension='.mp3',
                                             initialfile='base-generata.mp3', filetypes=[('MP3', '*.mp3')], confirmoverwrite=False)
        if not target:
            return
        created = False
        try:
            with Path(target).open('xb') as output, result.open('rb') as audio:
                created = True
                shutil.copyfileobj(audio, output, 1024 * 1024)
            status.set('Copia salvata. Aprila con il tuo lettore per valutare la qualità.')
        except FileExistsError:
            messagebox.showerror('File esistente', 'Scegli un nuovo nome: il laboratorio conserva i file esistenti.', parent=window)
        except OSError:
            if created:
                Path(target).unlink(missing_ok=True)
            messagebox.showerror('Salvataggio non riuscito', 'Controlla spazio e permessi. La base nel laboratorio è conservata.', parent=window)

    install = ttk.Button(buttons, text='Installa candidato…', command=install_selected)
    install.pack(side='left', padx=8)
    start = ttk.Button(frame, text='Genera una base di prova', command=generate)
    start.pack(anchor='w', pady=8)
    stop = ttk.Button(frame, text='Annulla elaborazione', command=cancel.set, state='disabled')
    stop.pack(anchor='w')
    ttk.Label(frame, textvariable=status, wraplength=570).pack(anchor='w', pady=12)
    save = ttk.Button(frame, text='Salva copia della base…', command=save_result, state='disabled')
    save.pack(anchor='w')
    ttk.Label(frame, text='I risultati di prova restano nella cartella Audio/probe-v1/results del profilo locale.',
              wraplength=570).pack(anchor='w', pady=8)
    phase_names = {'copy': 'Copia della traccia…', 'prepare': 'Preparazione e verifica…', 'separate': 'Separazione su CPU…',
                   'convert': 'Conversione MP3…', 'ready': 'Finalizzazione della base…'}

    def poll():
        nonlocal result, task
        try:
            while True:
                kind, value = events.get_nowait()
                if kind == 'progress':
                    if value['phase'] == 'download':
                        status.set(f'Download del candidato: {value["received"] / value["total"] * 100:.0f}%')
                    elif value['phase'] in phase_names:
                        status.set(phase_names[value['phase']])
                elif kind == 'done':
                    if isinstance(value, Path) and value.suffix == '.mp3':
                        result = value
                        status.set('Base pronta. Salva una copia per ascoltarla. Nessun brano è stato modificato.')
                    else:
                        status.set('Candidato installato e verificato; le prossime separazioni funzionano offline.')
                    busy(False)
                elif kind == 'error':
                    status.set(value)
                    busy(False)
        except queue.Empty:
            pass
        if closing and (not task or not task.is_alive()):
            window.destroy()
            return
        window.after(100, poll)

    def close():
        nonlocal closing
        closing = True
        cancel.set()
        busy(True)
        status.set('Arresto e pulizia del processo…')

    window.protocol('WM_DELETE_WINDOW', close)
    choose.focus_set()
    window.after(100, poll)
    window.mainloop()
    return 0
