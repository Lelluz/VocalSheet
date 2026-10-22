"""Smoke test del bundle con PATH ripulito; non equivale a una VM Windows pulita."""

import argparse
import hashlib
import json
import marshal
import os
from pathlib import Path
import subprocess
import tempfile
import wave
from types import CodeType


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


def check(bundle, runtime, output):
    if output.exists():
        raise ValueError('Il report esiste già.')
    manifest = json.loads((bundle / 'package-manifest.json').read_text(encoding='utf-8'))
    for entry in manifest['files']:
        path = (bundle / entry['path']).resolve()
        if not path.is_relative_to(bundle.resolve()) or not path.is_file() or path.stat().st_size != entry['size']:
            raise ValueError('File mancante o percorso non valido nel pacchetto.')
        with path.open('rb') as source:
            if hashlib.file_digest(source, 'sha256').hexdigest() != entry['sha256']:
                raise ValueError('Hash del pacchetto non valido.')
    executable = bundle / 'VocalSheet Audio Probe.exe'
    check_sources(executable)
    with tempfile.TemporaryDirectory(prefix='vocalsheet-bundle-check-') as temporary:
        work = Path(temporary)
        env = {k: v for k, v in os.environ.items() if k.upper() in ('SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE')}
        env.update(PATH=os.environ.get('SystemRoot', 'C:\\Windows') + '\\System32', TEMP=str(work), TMP=str(work),
                   LOCALAPPDATA=str(work), APPDATA=str(work), USERPROFILE=str(work))
        info = subprocess.run([str(executable), 'info'], env=env, cwd=work, capture_output=True, check=True, timeout=30)
        metadata = json.loads(info.stdout)
        if not metadata['frozen'] or metadata['device'] != 'CPU':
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
        subprocess.run([str(executable), '--root', str(runtime), 'separate', str(source), str(generated),
                        '--model', 'mdx-karaoke', '--report', str(report)], env=env, cwd=work, check=True, timeout=1800)
        result = json.loads(report.read_text(encoding='utf-8'))
        if not generated.is_file() or result['phase'] != 'ready' or result['result']['channels'] != 2:
            raise ValueError('Il bundle non ha prodotto una base stereo.')
        evidence = {'info': metadata, 'manifestVerified': True, 'pathContainsPythonOrFFmpeg': False,
                    'cleanWindowsVM': False, 'result': result}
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
