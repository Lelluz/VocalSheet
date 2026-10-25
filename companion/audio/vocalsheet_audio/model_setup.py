"""Preparazione MDX dalla finestra principale; nessun download richiesto via HTTP."""

from pathlib import Path
import threading

from .catalog import AudioError, install_model, load_catalog, private_root, verified_model


MODEL_MESSAGES = {
    'checking': 'Verifica del modello MDX…',
    'missing': 'Modello MDX da installare. Premi Installa modello per preparare la generazione.',
    'ready': 'Modello MDX pronto. Puoi generare le basi da VocalSheet.',
    'downloading': 'Download del modello MDX…',
    'cancelled': 'Installazione annullata. Puoi riprovare quando vuoi.',
    'error': 'Preparazione del modello non riuscita. Controlla la connessione e riprova.',
}
ERROR_MESSAGES = {
    'DISK': 'Spazio insufficiente per il modello. Libera almeno 563 MiB e riprova.',
    'MODEL_HASH': 'Modello incompleto o non valido. Riprova l’installazione.',
    'MODEL_BUSY': 'Un’altra installazione è in corso. Attendi e premi Verifica modello.',
    'CATALOG': 'Catalogo del modello non valido. Reinstalla VocalSheet Audio.',
    'MODEL_PATH': 'La cartella del modello non è valida. Controlla l’installazione locale.',
    'PATH': 'La cartella del modello non è valida. Controlla l’installazione locale.',
}


class ModelSetup:
    def __init__(self, root=None):
        self.root = Path(root) if root is not None else private_root()
        self.lock = threading.Lock()
        self.cancel = threading.Event()
        self.thread = None
        self.value = {'status': 'checking', 'received': 0, 'total': 0}

    def snapshot(self):
        with self.lock:
            return dict(self.value)

    def _set(self, status, **values):
        with self.lock:
            self.value = {'status': status, 'received': 0, 'total': 0, **values}

    def _launch(self, install):
        with self.lock:
            if self.thread and self.thread.is_alive():
                return False
            self.cancel.clear()
            self.value = {'status': 'downloading' if install else 'checking', 'received': 0, 'total': 0}
            self.thread = threading.Thread(target=self._run, args=(install,), name='audio-model-setup')
            self.thread.start()
        return True

    def check(self):
        return self._launch(False)

    def install(self):
        # Chiamata soltanto dal pulsante nativo dopo il consenso, mai dal server.
        return self._launch(True)

    def _run(self, install):
        try:
            model = load_catalog()['models']['mdx-karaoke']
            total = sum(asset['size'] for asset in model['files'])
            if install:
                self._set('downloading', total=total)
                def progress(event):
                    self._set('downloading', received=event['received'], total=event['total'])
                install_model(self.root, 'mdx-karaoke', consent=True, cancel=self.cancel, progress=progress)
            ready = verified_model(self.root / 'models' / 'mdx-karaoke', model)
            self._set('ready' if ready else 'missing', total=total)
        except Exception as error:
            code = error.code if isinstance(error, AudioError) else 'DOWNLOAD'
            self._set('cancelled' if code == 'CANCELLED' else 'error', code=code if code in ERROR_MESSAGES else 'DOWNLOAD')

    def close(self):
        self.cancel.set()
        if self.thread:
            self.thread.join()


def model_message(value):
    return ERROR_MESSAGES.get(value.get('code'), MODEL_MESSAGES.get(value['status'], MODEL_MESSAGES['error']))
