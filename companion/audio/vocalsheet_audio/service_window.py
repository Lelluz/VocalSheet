"""Approvazione e revoca nel processo locale, senza endpoint di approvazione."""

import threading
import tkinter as tk
from tkinter import messagebox, ttk

from . import VERSION
from .service import HOST, LocalServer, ServiceState


def open_service_window(root=None):
    window = tk.Tk()
    window.title('VocalSheet Audio — collegamenti locali')
    window.geometry('660x560')
    window.minsize(460, 400)
    state = ServiceState(root=root)
    server = None
    task = None
    try:
        try:
            server = LocalServer(state)
        except OSError:
            messagebox.showerror('Porta locale occupata', f'Impossibile aprire {HOST}. Controlla il componente già aperto '
                                 'o il processo che occupa la porta. Nessuna porta alternativa verrà usata.', parent=window)
            return 1
        frame = ttk.Frame(window, padding=20)
        frame.pack(fill='both', expand=True)
        ttk.Label(frame, text='Collega VocalSheet', font=('Segoe UI', 16, 'bold')).pack(anchor='w')
        ttk.Label(frame, wraplength=420, text=f'VocalSheet Audio {VERSION} · protocollo 1 · http://{HOST}\n'
                  'Apri Audio → Base senza voce nel browser (oppure le Impostazioni). '
                  'Approva solo se origine e codice coincidono. MDX su CPU: un file alla volta, '
                  'massimo cinque minuti e 100 MiB. Ascolta e salva esplicitamente dal browser.').pack(anchor='w', pady=12)
        ttk.Label(frame, text='Richieste di abbinamento (scadenza: 60 secondi)').pack(anchor='w')
        pending = ttk.Frame(frame)
        pending.pack(fill='x', pady=(8, 16))
        ttk.Label(frame, text='Collegamenti attivi').pack(anchor='w')
        links = ttk.Frame(frame)
        links.pack(fill='x', pady=8)
        ttk.Label(frame, text='Lavori autonomi').pack(anchor='w')
        autonomous = ttk.Frame(frame)
        autonomous.pack(fill='x', pady=8)
        ttk.Label(frame, wraplength=420, text='Scollegare la scheda non interrompe i lavori presi in carico. '
                  'Revoca lavoro arresta il calcolo; logout e revoche account sono controllati direttamente nel backend. '
                  'Chiudere questa finestra interrompe il calcolo. Solo i risultati completi conservati possono riprendere la consegna '
                  '(entro 24 ore e la scadenza della delega). Le deleghe su disco sono protette con DPAPI Windows.').pack(anchor='w', pady=12)
        last_snapshot = None
        last_jobs = None

        def revoke_job(key):
            with state.lock:
                job = state.jobs.items.get(key)
                if job:
                    state.jobs.cancel(job, discard=False)
                elif state.jobs.delivery:
                    state.jobs.delivery.revoked.add(key)

        def poll():
            nonlocal last_snapshot, last_jobs
            snapshot = state.snapshot()
            with state.lock:
                jobs = [(job['id'], job['phase']) for job in state.jobs.items.values() if job.get('detached')]
                if state.jobs.delivery:
                    jobs += list(state.jobs.delivery.pending.copy().items())
            if jobs != last_jobs:
                last_jobs = jobs
                for widget in autonomous.winfo_children():
                    widget.destroy()
                for key, phase in jobs:
                    row = ttk.Frame(autonomous)
                    row.pack(fill='x')
                    ttk.Label(row, text=f'{key[:6]} · {phase}').pack(side='left')
                    ttk.Button(row, text=f'Revoca lavoro {key[:6]}', command=lambda k=key: revoke_job(k)).pack(side='right')
            if snapshot != last_snapshot:
                last_snapshot = snapshot
                for container in (pending, links):
                    for widget in container.winfo_children():
                        widget.destroy()
                if not snapshot[0]:
                    ttk.Label(pending, text='Nessuna richiesta.').pack(anchor='w')
                for key, origin, code, approved in snapshot[0]:
                    row = ttk.Frame(pending)
                    row.pack(fill='x', pady=6)
                    ttk.Label(row, wraplength=420, text=f'{origin}\nCodice: {code}' + (' · approvato, in attesa del browser' if approved else '')).pack(anchor='w')
                    if not approved:
                        ttk.Button(row, text=f'Approva {code}', command=lambda k=key: state.decide(k, True)).pack(side='left', pady=4)
                    ttk.Button(row, text=f'Rifiuta {code}', command=lambda k=key: state.decide(k, False)).pack(side='left', padx=8)
                if not snapshot[1]:
                    ttk.Label(links, text='Nessun collegamento attivo.').pack(anchor='w')
                for key, origin in snapshot[1]:
                    row = ttk.Frame(links)
                    row.pack(fill='x', pady=4)
                    ttk.Label(row, text=f'{origin} · {key[:6]}').pack(anchor='w')
                    ttk.Button(row, text=f'Revoca {key[:6]}', command=lambda k=key: state.revoke(k)).pack(anchor='w')
                window.after_idle(lambda: window.minsize(460, max(400, frame.winfo_reqheight())))
            window.after(200, poll)

        from .delivery import Delivery
        state.jobs.delivery = Delivery(state.jobs)
        state.ready = True
        task = threading.Thread(target=server.serve_forever, name='audio-loopback')
        task.start()
        window.protocol('WM_DELETE_WINDOW', window.destroy)
        window.after(50, poll)
        window.mainloop()
        return 0
    finally:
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
