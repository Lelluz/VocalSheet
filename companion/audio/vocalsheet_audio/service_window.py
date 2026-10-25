"""Finestra unica: preparazione del modello, collegamenti e lavori locali."""

import threading
import tkinter as tk
from tkinter import messagebox, ttk

from . import VERSION
from .catalog import load_catalog
from .model_setup import ModelSetup, model_message
from .service import HOST, LocalServer, ServiceState


def open_service_window(root=None):
    window = tk.Tk()
    window.title('VocalSheet Audio')
    window.geometry(f'720x{min(780, window.winfo_screenheight() - 100)}')
    window.minsize(480, 420)
    state = ServiceState(root=root)
    server = None
    task = None
    setup = None
    try:
        try:
            server = LocalServer(state)
        except OSError:
            messagebox.showerror('Porta locale occupata', f'Impossibile aprire {HOST}. Controlla il componente già aperto '
                                 'o il processo che occupa la porta. Nessuna porta alternativa verrà usata.', parent=window)
            return 1
        setup = ModelSetup(state.jobs.root)
        state.model_setup = setup
        container = ttk.Frame(window)
        container.pack(fill='both', expand=True)
        canvas = tk.Canvas(container, highlightthickness=0)
        scrollbar = ttk.Scrollbar(container, orient='vertical', command=canvas.yview)
        scrollbar.pack(side='right', fill='y')
        canvas.pack(side='left', fill='both', expand=True)
        canvas.configure(yscrollcommand=scrollbar.set)
        frame = ttk.Frame(canvas, padding=20)
        content = canvas.create_window((0, 0), window=frame, anchor='nw')
        labels = []

        def label(parent, text, **options):
            widget = ttk.Label(parent, text=text, wraplength=600, **options)
            widget.pack(anchor='w', fill='x', pady=4)
            labels.append(widget)
            return widget

        def resize(event):
            canvas.itemconfigure(content, width=event.width)
            for widget in labels:
                if widget.winfo_exists():
                    widget.configure(wraplength=max(240, event.width - 90))

        canvas.bind('<Configure>', resize)
        frame.bind('<Configure>', lambda event: canvas.configure(scrollregion=canvas.bbox('all')))
        window.bind('<MouseWheel>', lambda event: canvas.yview_scroll(-int(event.delta / 120), 'units'))
        window.bind('<Prior>', lambda event: canvas.yview_scroll(-1, 'pages'))
        window.bind('<Next>', lambda event: canvas.yview_scroll(1, 'pages'))
        def reveal_focus(event):
            if event.widget.winfo_class() != 'TButton':
                return
            top = event.widget.winfo_rooty() - frame.winfo_rooty()
            height = event.widget.winfo_height()
            visible = canvas.canvasy(0)
            if top < visible or top + height > visible + canvas.winfo_height():
                canvas.yview_moveto(max(0, top - 30) / max(1, frame.winfo_height()))
        window.bind('<FocusIn>', reveal_focus)
        label(frame, 'VocalSheet Audio', font=('Segoe UI', 18, 'bold'))
        label(frame, 'Prepara il modello, collega VocalSheet e genera le basi dal browser. Tutto il necessario è in questa finestra.')

        model_frame = ttk.LabelFrame(frame, text='1. Prepara il modello', padding=12)
        model_frame.pack(fill='x', pady=(12, 8))
        model_status = label(model_frame, 'Verifica del modello MDX…')
        label(model_frame, 'MDX separa la voce sul tuo PC. Il modello si scarica una sola volta; dopo la verifica, la generazione funziona offline.')
        progress = ttk.Progressbar(model_frame, mode='determinate', maximum=100)
        progress.pack(fill='x', pady=6)
        model_buttons = ttk.Frame(model_frame)
        model_buttons.pack(fill='x')

        def install_model():
            try:
                model = load_catalog()['models']['mdx-karaoke']
                size = sum(asset['size'] for asset in model['files']) / 1024 ** 2
                accepted = messagebox.askokcancel('Installa modello MDX',
                    f'Scaricare il modello MDX ({size:.1f} MiB) dalla fonte ufficiale?\n\n'
                    'Il download richiede Internet e almeno 563 MiB liberi per modello e temporanei. '
                    'Il file viene verificato prima dell’uso.\n\n'
                    f'{model["licenseStatus"]}\n\nNessun audio viene inviato.', parent=window)
                if accepted:
                    setup.install()
            except Exception:
                messagebox.showerror('Modello non disponibile', 'Impossibile verificare il catalogo. Reinstalla VocalSheet Audio.', parent=window)

        install = ttk.Button(model_buttons, text='Installa modello', command=install_model)
        install.pack(side='left', padx=(0, 8))
        check = ttk.Button(model_buttons, text='Verifica modello', command=setup.check)
        check.pack(side='left', padx=(0, 8))
        cancel = ttk.Button(model_buttons, text='Annulla download', command=setup.cancel.set)

        pairing_frame = ttk.LabelFrame(frame, text='2. Collega VocalSheet', padding=12)
        pairing_frame.pack(fill='x', pady=8)
        label(pairing_frame, 'Nel browser apri Audio → Base senza voce e premi Collega VocalSheet Audio. '
              'Quando compare la richiesta qui sotto, confronta origine e codice e premi Approva.')
        label(pairing_frame, 'Richieste di abbinamento · scadenza 60 secondi', font=('Segoe UI', 10, 'bold'))
        pending = ttk.Frame(pairing_frame)
        pending.pack(fill='x', pady=4)
        label(pairing_frame, 'Collegamenti attivi', font=('Segoe UI', 10, 'bold'))
        links = ttk.Frame(pairing_frame)
        links.pack(fill='x', pady=4)

        jobs_frame = ttk.LabelFrame(frame, text='3. Gestisci le generazioni', padding=12)
        jobs_frame.pack(fill='x', pady=8)
        label(jobs_frame, 'Dal browser scegli Genera dalla traccia con voce. Al termine ascolta la base e scegli Salva base nel brano. '
              'Un file alla volta, massimo cinque minuti e 100 MiB; il calcolo può richiedere fino a trenta minuti.')
        autonomous = ttk.Frame(jobs_frame)
        autonomous.pack(fill='x', pady=4)
        label(jobs_frame, 'Lascia aperta questa finestra durante la generazione. Puoi chiudere il browser solo dopo '
              '“Generazione avviata”. Chiudere questo programma interrompe il calcolo. Scollegare una scheda conserva i lavori già presi in carico.')
        label(frame, f'Versione {VERSION} · servizio locale http://{HOST}')
        last_snapshot = last_jobs = last_model = None
        closing = False
        phase_names = {'upload': 'Ricezione originale', 'prepare': 'Preparazione', 'copy': 'Copia originale',
                       'separate': 'Separazione della voce', 'convert': 'Conversione MP3', 'ready': 'Base pronta',
                       'delivery': 'Consegna in attesa', 'complete': 'Consegna in attesa', 'delivered': 'Bozza consegnata',
                       'processing': 'Generazione in corso', 'cancelling': 'Arresto in corso', 'cancelled': 'Annullato',
                       'error': 'Generazione non riuscita', 'interrupted': 'Generazione interrotta'}

        def revoke_job(key):
            with state.lock:
                job = state.jobs.items.get(key)
                if job:
                    state.jobs.cancel(job, discard=False)
                elif state.jobs.delivery:
                    state.jobs.delivery.revoked.add(key)

        def close():
            nonlocal closing
            closing = True
            setup.cancel.set()
            window.withdraw()
            wait_for_setup()

        def wait_for_setup():
            if setup.thread and setup.thread.is_alive():
                window.after(100, wait_for_setup)
            else:
                window.destroy()

        def poll():
            nonlocal last_snapshot, last_jobs, last_model
            if closing:
                return
            model = setup.snapshot()
            if model != last_model:
                last_model = model
                status = model['status']
                model_status.configure(text=model_message(model) + (
                    f' {model["received"] / model["total"] * 100:.0f}%' if status == 'downloading' and model['total'] else ''))
                progress.configure(value=100 if status == 'ready' else model['received'] / model['total'] * 100 if model['total'] else 0)
                install.configure(state='disabled' if status in ('ready', 'checking', 'downloading') else 'normal')
                check.configure(state='disabled' if status in ('checking', 'downloading') else 'normal')
                if status == 'downloading':
                    cancel.pack(side='left')
                else:
                    cancel.pack_forget()
            snapshot = state.snapshot()
            with state.lock:
                jobs = [(job['id'], job['phase']) for job in state.jobs.items.values()]
                known = {job.get('delegation', {}).get('id') for job in state.jobs.items.values()}
                if state.jobs.delivery:
                    jobs += [(key, phase) for key, phase in state.jobs.delivery.pending.copy().items() if key not in known]
            if jobs != last_jobs:
                last_jobs = jobs
                for widget in autonomous.winfo_children():
                    widget.destroy()
                if not jobs:
                    ttk.Label(autonomous, text='Nessuna generazione in corso.').pack(anchor='w')
                for key, phase in jobs:
                    row = ttk.Frame(autonomous)
                    row.pack(fill='x', pady=4)
                    ttk.Label(row, text=f'{key[:6]} · {phase_names.get(phase, "In attesa")}').pack(side='left')
                    ttk.Button(row, text=f'Revoca lavoro {key[:6]}', command=lambda k=key: revoke_job(k)).pack(side='right')
            if snapshot != last_snapshot:
                last_snapshot = snapshot
                for container in (pending, links):
                    for widget in container.winfo_children():
                        widget.destroy()
                if not snapshot[0]:
                    ttk.Label(pending, text='Nessuna richiesta. Premi Collega nel browser.').pack(anchor='w')
                for key, origin, code, approved in snapshot[0]:
                    row = ttk.Frame(pending)
                    row.pack(fill='x', pady=6)
                    ttk.Label(row, text=f'{origin}\nCodice: {code}' + (' · approvato, in attesa del browser' if approved else '')).pack(anchor='w')
                    if not approved:
                        ttk.Button(row, text=f'Approva {code}', command=lambda k=key: state.decide(k, True)).pack(side='left', pady=4)
                    ttk.Button(row, text=f'Rifiuta {code}', command=lambda k=key: state.decide(k, False)).pack(side='left', padx=8)
                if not snapshot[1]:
                    ttk.Label(links, text='Nessun collegamento attivo.').pack(anchor='w')
                for key, origin in snapshot[1]:
                    row = ttk.Frame(links)
                    row.pack(fill='x', pady=4)
                    ttk.Label(row, text=f'{origin} · {key[:6]}').pack(side='left')
                    ttk.Button(row, text=f'Revoca {key[:6]}', command=lambda k=key: state.revoke(k)).pack(side='right')
            window.after(200, poll)

        from .delivery import Delivery
        state.jobs.delivery = Delivery(state.jobs)
        state.ready = True
        setup.check()
        task = threading.Thread(target=server.serve_forever, name='audio-loopback')
        task.start()
        window.protocol('WM_DELETE_WINDOW', close)
        window.after(50, poll)
        window.mainloop()
        return 0
    finally:
        if setup:
            setup.close()
        state.close()
        if task:
            server.shutdown()
        if server:
            server.server_close()
        if task:
            task.join()
        try:
            window.destroy()
        except tk.TclError:
            pass
