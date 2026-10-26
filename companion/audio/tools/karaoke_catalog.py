"""Catalogo separato di ricerca: nessuna modifica al catalogo MDX del prodotto."""

import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import urllib.parse
import urllib.request

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

ASSETS = Path(__file__).with_name('karaoke-assets')
PUBLIC_KEY = '1Td5+uEpTIBhZ/oKIPNA3BavPosocvvwGyT/tgZTiCE='
HOSTS = frozenset(('huggingface.co', 'us.aws.cdn.hf.co', 'eu.aws.cdn.hf.co',
                   'cas-bridge.xethub.hf.co', 'cdn-lfs.huggingface.co', 'cdn-lfs-us-1.hf.co'))


def sha256(path):
    with Path(path).open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def catalog():
    payload = (ASSETS / 'catalog.json').read_bytes()
    Ed25519PublicKey.from_public_bytes(base64.b64decode(PUBLIC_KEY, validate=True)).verify(
        base64.b64decode((ASSETS / 'catalog.sig').read_bytes(), validate=True), payload)
    data = json.loads(payload)
    if data['version'] != 1 or data['purpose'] != 'karaoke-research-only':
        raise ValueError('Catalogo sperimentale non valido.')
    for model in data['models'].values():
        if not re.fullmatch('[a-f0-9]{40}', model['revision']):
            raise ValueError('Revisione non valida.')
        for asset in model['files']:
            if not re.fullmatch(r'[A-Za-z0-9_.-]+', asset['name']) or asset['name'].startswith('.'):
                raise ValueError('Nome non valido.')
            if not re.fullmatch('[a-f0-9]{64}', asset['sha256']) or not 0 < asset['size'] <= 2 * 1024 ** 3:
                raise ValueError('Hash/dimensione non validi.')
    return data


def verify(directory, model):
    directory = Path(directory)
    for asset in model['files']:
        target = directory / asset['name']
        if target.is_symlink() or not target.is_file() or target.stat().st_size != asset['size'] or sha256(target) != asset['sha256']:
            raise ValueError('Cache sperimentale assente o alterata.')


def validate_url(url):
    value = urllib.parse.urlsplit(url)
    if value.scheme != 'https' or value.hostname not in HOSTS or value.port not in (None, 443) or value.username or value.password:
        raise ValueError('Host del download non autorizzato.')


class Redirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, newurl):
        validate_url(newurl)
        return super().redirect_request(request, fp, code, message, headers, newurl)


def install(destination, *, consent=False):
    if not consent:
        raise ValueError('Serve consenso esplicito ai pesi sperimentali.')
    destination = Path(destination).resolve()
    if destination.is_relative_to(Path(__file__).resolve().parents[3]) or destination.exists():
        raise ValueError('Serve una directory nuova esterna al checkout.')
    models = catalog()['models']
    destination.mkdir(parents=True)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), Redirect())
    for name, model in models.items():
        directory = destination / name
        directory.mkdir()
        for asset in model['files']:
            url = f"https://huggingface.co/{model['repository']}/resolve/{model['revision']}/{asset['name']}"
            validate_url(url)
            target = directory / asset['name']
            partial = directory / (asset['name'] + '.part')
            size = 0
            try:
                with opener.open(url, timeout=60) as source, partial.open('xb') as output:
                    validate_url(source.url)
                    while block := source.read(1024 * 1024):
                        size += len(block)
                        if size > asset['size']:
                            raise ValueError('Download oltre la dimensione firmata.')
                        output.write(block)
                if size != asset['size'] or sha256(partial) != asset['sha256']:
                    raise ValueError('Download non conforme al catalogo firmato.')
                partial.rename(target)
            finally:
                partial.unlink(missing_ok=True)
        verify(directory, model)
        print(name, 'verificato', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    parser.add_argument('--consent', action='store_true')
    args = parser.parse_args()
    install(args.destination, consent=args.consent)
