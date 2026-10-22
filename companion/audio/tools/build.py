"""Produce soltanto artefatti locali, in una nuova directory esterna al checkout."""

import argparse
import hashlib
from importlib import metadata
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root))
from vocalsheet_audio import VERSION
from vocalsheet_audio.catalog import load_catalog
from vocalsheet_audio.worker import FFMPEG_HASH, FFMPEG_NAME, ffmpeg_path


def collect_licenses(bundle):
    licenses = bundle / 'licenses'
    licenses.mkdir()
    inventory = []
    for number, distribution in enumerate(sorted(metadata.distributions(), key=lambda d: d.metadata['Name'].lower())):
        record = {'name': distribution.metadata['Name'], 'version': distribution.version,
                  'licenseExpression': distribution.metadata.get('License-Expression'),
                  'license': distribution.metadata.get('License'), 'licenseFiles': []}
        for filename in distribution.files or []:
            if any(label in Path(str(filename)).name.lower() for label in ('license', 'licence', 'copying', 'notice')) and distribution.locate_file(filename).is_file():
                target = licenses / str(number) / str(filename).replace('..', '_').replace(':', '_')
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(distribution.locate_file(filename), target)
                record['licenseFiles'].append(target.relative_to(bundle).as_posix())
        inventory.append(record)
    (bundle / 'dependency-inventory.json').write_text(json.dumps(inventory, indent=2), encoding='utf-8')


def collect_runtime_notices(bundle):
    # Il runtime non è una distribuzione pip: il suo avviso era escluso dall'inventario.
    licenses = bundle / 'licenses' / 'runtime'
    licenses.mkdir(parents=True)
    shutil.copyfile(Path(sys.base_prefix) / 'LICENSE.txt', licenses / 'Python-LICENSE.txt')
    codec = bundle / '_internal' / 'imageio_ffmpeg' / 'binaries' / FFMPEG_NAME
    with codec.open('rb') as source:
        codec_hash = hashlib.file_digest(source, 'sha256').hexdigest()
    if codec_hash != FFMPEG_HASH:
        raise RuntimeError('Il convertitore confezionato non corrisponde a quello verificato.')
    evidence = {'python': {'version': platform.python_version(), 'licenseFile': 'licenses/runtime/Python-LICENSE.txt'},
                'ffmpeg': {'path': codec.relative_to(bundle).as_posix(), 'sha256': codec_hash,
                           'size': codec.stat().st_size, 'evidenceFiles': []},
                'releaseReady': False,
                'reviewRequired': ['model-weight-licenses', 'ffmpeg-corresponding-source-and-linked-libraries',
                                   'binary-dependency-notices']}
    for option, name in (('-version', 'FFmpeg-version.txt'), ('-L', 'FFmpeg-license-declaration.txt')):
        result = subprocess.run([str(codec), '-nostdin', option], stdin=subprocess.DEVNULL,
                                capture_output=True, check=True, timeout=30)
        # -L è una dichiarazione del binario, non il testo integrale GPL o i sorgenti.
        (licenses / name).write_bytes(result.stdout + result.stderr)
        evidence['ffmpeg']['evidenceFiles'].append('licenses/runtime/' + name)
    (bundle / 'binary-inventory.json').write_text(json.dumps(evidence, indent=2), encoding='utf-8')


def build(destination):
    if os.name != 'nt' or platform.machine().lower() != 'amd64' or sys.version_info[:2] != (3, 13):
        raise RuntimeError('Build supportata soltanto su Windows x64 con Python 3.13.')
    repository = root.parent.parent
    destination = destination.resolve()
    if destination.is_relative_to(repository) or destination.exists():
        raise RuntimeError('Scegli una nuova directory esterna al repository. Nessun artefatto viene sovrascritto.')
    load_catalog()
    ffmpeg_path()
    if not (Path(sys.base_prefix) / 'LICENSE.txt').is_file():
        raise RuntimeError('Manca LICENSE.txt del runtime Python da includere nel pacchetto.')
    subprocess.run([sys.executable, '-m', 'pip', 'check'], check=True)
    locked = dict(line.split('==', 1) for line in (root / 'requirements-win-cpu.lock').read_text(encoding='utf-8-sig').splitlines() if line and not line.startswith('#'))
    for name, version in locked.items():
        if metadata.version(name) != version:
            raise RuntimeError(f'Ambiente diverso dal lock: {name}. Crea un ambiente pulito.')
    destination.mkdir(parents=True)
    subprocess.run([sys.executable, '-m', 'PyInstaller', '--noconfirm', '--distpath', str(destination / 'dist'),
                    '--workpath', str(destination / 'build'), str(root / 'packaging' / 'probe.spec')], cwd=root, check=True)
    bundle = destination / 'dist' / 'VocalSheetAudioProbe'
    collect_licenses(bundle)
    collect_runtime_notices(bundle)
    for filename in ('THIRD_PARTY.md', 'benchmark.md', 'protocol.md'):
        shutil.copyfile(root / filename, bundle / filename)
    (bundle / 'LEGGIMI.txt').write_text(
        f'VocalSheet Audio {VERSION} - laboratorio e collegamento locale\n\n'
        'Apri VocalSheet Audio.exe. Python e FFmpeg sono inclusi.\n'
        'Installa un candidato con consenso al download, poi scegli un MP3/WAV.\n'
        'CPU: fino a 100 MiB e 10 minuti; timeout 30 minuti; memoria 8 GiB.\n'
        'I risultati sono prove da ascoltare: nessun brano VocalSheet viene modificato.\n'
        'La cache e i risultati sono in %LOCALAPPDATA%/VocalSheet/Audio/probe-v1.\n'
        'I pesi non sono inclusi; dopo il download verificato il calcolo e offline.\n'
        'Questo pacchetto non e una versione distribuibile approvata.\n'
        'Leggi THIRD_PARTY.md, benchmark.md e gli inventari dependency/binary-inventory.json.\n'
        'Il binario Probe con console e destinato ai soli test di sviluppo.\n', encoding='utf-8')
    manifest = {'component': 'vocalsheet-audio-probe', 'version': VERSION, 'releaseReady': False,
                'python': platform.python_version(), 'files': []}
    for path in sorted(bundle.rglob('*')):
        if path.is_file():
            with path.open('rb') as source:
                manifest['files'].append({'path': path.relative_to(bundle).as_posix(), 'size': path.stat().st_size,
                                          'sha256': hashlib.file_digest(source, 'sha256').hexdigest()})
    (bundle / 'package-manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    print(f'Bundle locale: {bundle}')
    print(f'Dimensione: {sum(entry["size"] for entry in manifest["files"])} byte (pesi esclusi).')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('destination', type=Path)
    build(parser.parse_args().destination)
