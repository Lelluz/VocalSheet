"""Catalogo incluso nel programma, verificato prima di usare URL o pesi."""

import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import ssl
import tempfile
import time
import urllib.parse
import urllib.request

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

# Chiave del solo catalogo di prototipo. Non è una firma del programma Windows.
PUBLIC_KEY = '/xSIT5//pL7V3nYmvzRbieV+cpDSYVi/JsEPvBtPGJw='
ASSETS = Path(__file__).resolve().parent / 'assets'
CHUNK = 1024 * 1024
DOWNLOAD_HOSTS = frozenset(('github.com', 'release-assets.githubusercontent.com', 'raw.githubusercontent.com'))


class AudioError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def digest(path):
    with Path(path).open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def verify_catalog(payload, signature, public_key=PUBLIC_KEY):
    if len(payload) > 64 * 1024:
        raise AudioError('CATALOG', 'Catalogo troppo grande.')
    try:
        Ed25519PublicKey.from_public_bytes(base64.b64decode(public_key, validate=True)).verify(
            base64.b64decode(signature, validate=True), payload)
        catalog = json.loads(payload)
        if catalog['version'] != 1 or catalog['component'] != 'vocalsheet-audio-probe':
            raise ValueError('version')
        if set(catalog['models']) != {'mdx-karaoke', 'bs-roformer'}:
            raise ValueError('models')
        for key, model in catalog['models'].items():
            if model['architecture'] != ('MDX' if key == 'mdx-karaoke' else 'MDXC') or not 1 <= len(model['files']) <= 2:
                raise ValueError('architecture/files')
            names = {asset['name'] for asset in model['files']}
            if len(names) != len(model['files']) or model['filename'] not in names or model.get('config', model['filename']) not in names:
                raise ValueError('model/config')
            for asset in model['files']:
                if not re.fullmatch(r'[A-Za-z0-9_.-]{1,120}', asset['name']) or asset['name'].startswith('.'):
                    raise ValueError('name')
                if not re.fullmatch(r'[a-f0-9]{64}', asset['sha256']) or type(asset['size']) is not int or not 0 < asset['size'] <= 1024 ** 3:
                    raise ValueError('size/hash')
                validate_url(asset['url'])
        return catalog
    except Exception as error:
        raise AudioError('CATALOG', 'Firma o struttura del catalogo non valida. Reinstalla il componente.') from error


def load_catalog():
    return verify_catalog((ASSETS / 'catalog.json').read_bytes(), (ASSETS / 'catalog.sig').read_bytes())


def validate_url(url):
    try:
        parsed = urllib.parse.urlsplit(url)
        if parsed.scheme == 'https' and parsed.hostname in DOWNLOAD_HOSTS and parsed.port in (None, 443) and not (parsed.username or parsed.password or parsed.fragment):
            return
    except (ValueError, TypeError):
        pass
    raise AudioError('DOWNLOAD_HOST', 'Destinazione del download non consentita.')


class VerifiedRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        validate_url(new_url)
        return super().redirect_request(request, fp, code, message, headers, new_url)


def private_root():
    if os.name != 'nt' or not os.environ.get('LOCALAPPDATA'):
        raise AudioError('PLATFORM', 'Questo prototipo richiede Windows x64.')
    return Path(os.environ['LOCALAPPDATA']) / 'VocalSheet' / 'Audio' / 'probe-v1'


def private_directory(path):
    path = Path(path).absolute()
    for ancestor in (path, *path.parents):
        if ancestor.is_symlink() or ancestor.is_junction():
            raise AudioError('PATH', 'La directory privata non può attraversare collegamenti o junction.')
    path.mkdir(parents=True, exist_ok=True)
    return path


def verified_model(directory, model):
    directory = Path(directory)
    if directory.is_symlink() or directory.is_junction():
        return False
    try:
        return all((directory / asset['name']).is_file() and not (directory / asset['name']).is_symlink()
                   and (directory / asset['name']).stat().st_size == asset['size']
                   and digest(directory / asset['name']) == asset['sha256'] for asset in model['files'])
    except OSError:
        return False


def install_model(root, model_id, *, consent=False, cancel=None, progress=lambda event: None):
    catalog = load_catalog()
    if model_id not in catalog['models']:
        raise AudioError('MODEL', 'Candidato non riconosciuto.')
    model = catalog['models'][model_id]
    root = private_directory(root)
    models = private_directory(root / 'models')
    destination = models / model_id
    if verified_model(destination, model):
        return destination
    if not consent:
        raise AudioError('CONSENT', 'Il modello manca o è incompleto. Approva il download prima di procedere.')
    # Un lock Windows inter-processo evita installazioni concorrenti, anche fra GUI e CLI.
    import msvcrt
    with (models / '.install.lock').open('a+b') as lock:
        lock.seek(0)
        if lock.read(1) == b'':
            lock.write(b'0')
            lock.flush()
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as error:
            raise AudioError('MODEL_BUSY', 'Un’altra installazione è in corso.') from error
        try:
            if verified_model(destination, model):
                return destination
            required = sum(asset['size'] for asset in model['files']) + 512 * 1024 ** 2
            if shutil.disk_usage(models).free < required:
                raise AudioError('DISK', 'Spazio insufficiente per installare il modello.')
            with tempfile.TemporaryDirectory(prefix='install-', dir=models) as staging:
                opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), VerifiedRedirect(),
                                                     urllib.request.HTTPSHandler(context=ssl.create_default_context()))
                total = sum(asset['size'] for asset in model['files'])
                received = 0
                for asset in model['files']:
                    if cancel and cancel.is_set():
                        raise AudioError('CANCELLED', 'Installazione annullata.')
                    validate_url(asset['url'])
                    value = hashlib.sha256()
                    size = 0
                    deadline = time.monotonic() + 900
                    with opener.open(asset['url'], timeout=15) as response, (Path(staging) / asset['name']).open('xb') as output:
                        if response.status != 200:
                            raise AudioError('DOWNLOAD', 'Download del modello non riuscito.')
                        while True:
                            if cancel and cancel.is_set():
                                raise AudioError('CANCELLED', 'Installazione annullata.')
                            if time.monotonic() > deadline:
                                raise AudioError('TIMEOUT', 'Tempo massimo del download superato.')
                            block = response.read(CHUNK)
                            if not block:
                                break
                            size += len(block)
                            if size > asset['size']:
                                raise AudioError('MODEL_HASH', 'Dimensione del modello non valida.')
                            value.update(block)
                            output.write(block)
                            received += len(block)
                            progress({'phase': 'download', 'received': received, 'total': total})
                        output.flush()
                        os.fsync(output.fileno())
                    if size != asset['size'] or value.hexdigest() != asset['sha256']:
                        raise AudioError('MODEL_HASH', 'Download incompleto o hash del modello non valido.')
                # Cache corrotta: non seguire link e non rimuovere cartelle non riconosciute.
                if destination.exists():
                    if destination.is_symlink() or destination.is_junction() or any(p.name not in {a['name'] for a in model['files']} for p in destination.iterdir()):
                        raise AudioError('MODEL_PATH', 'Directory modello non sicura. Reinstalla il componente.')
                    shutil.rmtree(destination)
                os.replace(staging, destination)
                # TemporaryDirectory tollera la directory già rinominata.
            return destination
        finally:
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)
