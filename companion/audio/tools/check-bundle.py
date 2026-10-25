"""Smoke test del bundle con PATH ripulito; non equivale a una VM Windows pulita."""

import argparse
import hashlib
import json
import marshal
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import wave
from types import CodeType

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from vocalsheet_audio import VERSION


def verify_manifest(bundle):
    manifest = json.loads((bundle / 'package-manifest.json').read_text(encoding='utf-8'))
    paths = set()
    for entry in manifest['files']:
        name = entry['path']
        path = bundle / name
        if name in paths or path.is_symlink() or not path.resolve().is_relative_to(bundle.resolve()) or not path.is_file() or path.stat().st_size != entry['size']:
            raise ValueError('File mancante, duplicato o percorso non valido nel pacchetto.')
        paths.add(name)
        with path.open('rb') as source:
            if hashlib.file_digest(source, 'sha256').hexdigest() != entry['sha256']:
                raise ValueError('Hash del pacchetto non valido.')
    actual = {path.relative_to(bundle).as_posix() for path in bundle.rglob('*') if path.is_file()}
    if actual != paths | {'package-manifest.json'}:
        raise ValueError('Il pacchetto contiene file non inventariati.')
    return manifest


def normalized(code):
    return code.replace(co_filename='<source>', co_consts=tuple(normalized(value) if isinstance(value, CodeType) else value for value in code.co_consts))


def check_sources(executable):
    # Evita di consegnare un binario vecchio dopo modifiche fatte durante la build.
    from PyInstaller.archive.readers import CArchiveReader
    source_root = Path(__file__).resolve().parent.parent
    archive = CArchiveReader(str(executable))
    modules = archive.open_embedded_archive('PYZ.pyz')
    for path in (source_root / 'vocalsheet_audio').glob('*.py'):
        name = 'vocalsheet_audio' if path.stem == '__init__' else 'vocalsheet_audio.' + path.stem
        if normalized(modules.extract(name)) != normalized(compile(path.read_text(encoding='utf-8'), str(path), 'exec')):
            raise ValueError(f'Il pacchetto non contiene il sorgente corrente: {name}')
    if normalized(marshal.loads(archive.extract('entry'))) != normalized(compile((source_root / 'entry.py').read_text(encoding='utf-8'), 'entry.py', 'exec')):
        raise ValueError('Entry point del pacchetto non aggiornato.')


def verify_build_inputs(bundle):
    source_root = Path(__file__).resolve().parent.parent
    entries = json.loads((bundle / 'build-inputs.json').read_text(encoding='utf-8'))
    for entry in entries:
        scope = entry.get('scope', 'component')
        if scope == 'repository' and entry['path'] == 'LICENSE':
            base = source_root.parent.parent
        elif scope == 'component':
            base = source_root
        else:
            raise ValueError('Ambito degli input della build non valido.')
        path = base / entry['path']
        if path.is_symlink() or not path.resolve().is_relative_to(base) or hashlib.sha256(path.read_bytes()).hexdigest() != entry['sha256']:
            raise ValueError('Gli input della build non corrispondono al checkout corrente.')
    if any(entry.get('scope') == 'repository' for entry in entries):
        if (bundle / 'LICENSE.txt').read_bytes() != (source_root.parent.parent / 'LICENSE').read_bytes():
            raise ValueError('La licenza applicativa del bundle non corrisponde al checkout.')


def check(bundle, runtime, output):
    if output.exists():
        raise ValueError('Il report esiste già.')
    source_root = Path(__file__).resolve().parent.parent
    if output.is_relative_to(source_root.parent.parent) or output.is_relative_to(bundle):
        raise ValueError('Il report deve restare fuori dal checkout e dal pacchetto.')
    manifest = verify_manifest(bundle)
    if (manifest['version'], manifest['protocol'], manifest['defaultCommand'], manifest['releaseReady']) != (VERSION, 1, 'serve', False) or 'durable-mdx-v1' not in manifest.get('capabilities', []):
        raise ValueError('Versione o contratto del pacchetto inattesi.')
    # Firma del catalogo e hash cache prima di copiare; mai download o scritture nella cache originale.
    import sys
    sys.path.insert(0, str(source_root))
    from vocalsheet_audio.catalog import load_catalog, verified_model
    model = load_catalog()['models']['mdx-karaoke']
    cached = runtime / 'models' / 'mdx-karaoke'
    if not verified_model(cached, model):
        raise ValueError('Cache MDX mancante o corrotta; nessun download.')
    verify_build_inputs(bundle)
    executable = bundle / 'VocalSheet Audio Probe.exe'
    check_sources(executable)
    check_sources(bundle / 'VocalSheet Audio.exe')
    with tempfile.TemporaryDirectory(prefix='vocalsheet-bundle-check-') as temporary:
        work = Path(temporary)
        isolated_runtime = work / 'runtime'
        target = isolated_runtime / 'models' / 'mdx-karaoke'
        target.mkdir(parents=True)
        for asset in model['files']:
            shutil.copyfile(cached / asset['name'], target / asset['name'])
        if not verified_model(target, model):
            raise ValueError('Copia della cache MDX non integra.')
        env = {k: v for k, v in os.environ.items() if k.upper() in ('SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE')}
        env.update(PATH=os.environ.get('SystemRoot', 'C:\\Windows') + '\\System32', TEMP=str(work), TMP=str(work),
                   LOCALAPPDATA=str(work), APPDATA=str(work), USERPROFILE=str(work))
        info = subprocess.run([str(executable), 'info'], env=env, cwd=work, capture_output=True, check=True, timeout=30)
        metadata = json.loads(info.stdout)
        if not metadata['frozen'] or metadata['device'] != 'CPU' or metadata['version'] != manifest['version'] or metadata['protocol'] != 1 or metadata['defaultCommand'] != 'serve':
            raise ValueError('Il processo non è il bundle CPU atteso.')
        # Tono stereo: prova il percorso reale, senza file personali o giudizi musicali.
        import math
        import struct
        source = work / 'synthetic.wav'
        with wave.open(str(source), 'wb') as audio:
            audio.setparams((2, 2, 44100, 0, 'NONE', 'not compressed'))
            audio.writeframes(b''.join(struct.pack('<hh', int(2000 * math.sin(2 * math.pi * 220 * i / 44100)),
                                                  int(1500 * math.sin(2 * math.pi * 330 * i / 44100))) for i in range(44100)))
        generated = work / 'generated.mp3'
        report = work / 'result.json'
        rejected = []
        invalid_runtime = work / 'invalid-runtime'
        for condition in ('missing', 'corrupt'):
            if condition == 'corrupt':
                invalid_model = invalid_runtime / 'models' / 'mdx-karaoke'
                invalid_model.mkdir(parents=True, exist_ok=True)
                for asset in model['files']:
                    shutil.copyfile(cached / asset['name'], invalid_model / asset['name'])
                with (invalid_model / model['files'][0]['name']).open('r+b') as damaged:
                    damaged.write(b'INVALID')
            failure = subprocess.run([str(executable), '--root', str(invalid_runtime), 'separate', str(source), str(generated),
                                      '--model', 'mdx-karaoke'], env=env, cwd=work, capture_output=True, timeout=30)
            if failure.returncode != 1 or b'CONSENT:' not in failure.stderr or generated.exists():
                raise ValueError('Cache assente/corrotta non rifiutata in sicurezza.')
            rejected.append(condition)
        try:
            subprocess.run([str(executable), '--root', str(isolated_runtime), 'separate', str(source), str(generated),
                            '--model', 'mdx-karaoke', '--report', str(report)], env=env, cwd=work, check=True, timeout=1800)
        except subprocess.CalledProcessError:
            diagnostic = isolated_runtime / 'last-engine-error.log'
            if diagnostic.is_file():
                with output.with_suffix('.engine.log').open('xb') as destination, diagnostic.open('rb') as source_log:
                    shutil.copyfileobj(source_log, destination)
            raise
        result = json.loads(report.read_text(encoding='utf-8'))
        if not generated.is_file() or result['phase'] != 'ready' or result['result']['channels'] != 2:
            raise ValueError('Il bundle non ha prodotto una base stereo.')
        verify_manifest(bundle)
        evidence = {'info': metadata, 'manifestVerified': True, 'sourcesVerified': True,
                    'capabilities': manifest['capabilities'],
                    'frozenDeliveryAndDPAPISourceVerified': True,
                    'scope': 'CLI-real-MDX-and-source-integrity-not-durable-browser-lifecycle',
                    'packageManifestSha256': hashlib.sha256((bundle / 'package-manifest.json').read_bytes()).hexdigest(),
                    'packageFiles': len(manifest['files']), 'packageBytes': sum(entry['size'] for entry in manifest['files']),
                    'isolatedVerifiedCache': True, 'pathContainsPythonOrFFmpeg': False,
                    'cacheRejectedWithoutConsent': rejected,
                    'cleanWindowsVM': False, 'installerTested': False, 'result': result}
        with output.open('x', encoding='utf-8') as destination:
            json.dump(evidence, destination, indent=2)
        return evidence


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('bundle', type=Path)
    parser.add_argument('--runtime', type=Path, required=True, help='Cache verificata con il candidato MDX già installato')
    parser.add_argument('--report', type=Path, required=True)
    args = parser.parse_args()
    check(args.bundle.resolve(), args.runtime.resolve(), args.report.resolve())
