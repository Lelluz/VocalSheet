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

NOTICES_ROOT = root / 'packaging' / 'notices'


def supplemental_notices():
    manifest = json.loads((NOTICES_ROOT / 'sources.json').read_text(encoding='utf-8'))
    seen = set()
    for item in manifest['files']:
        relative = Path(item['path'])
        path = NOTICES_ROOT / relative
        if relative.drive or relative.is_absolute() or '..' in relative.parts or item['path'] in seen \
                or path.is_symlink() or not path.resolve().is_relative_to(NOTICES_ROOT.resolve()):
            raise RuntimeError('Percorso degli avvisi upstream non valido.')
        seen.add(item['path'])
        record = file_record(path, NOTICES_ROOT)
        if any(record[key] != item[key] for key in ('size', 'sha256')):
            raise RuntimeError('Avviso upstream diverso dal materiale revisionato.')
    return manifest['files']


def file_record(path, base):
    with path.open('rb') as source:
        return {'path': path.relative_to(base).as_posix(), 'size': path.stat().st_size,
                'sha256': hashlib.file_digest(source, 'sha256').hexdigest()}


def collect_licenses(bundle):
    supplements = supplemental_notices()
    licenses = bundle / 'licenses'
    licenses.mkdir()
    for item in supplements:
        target = licenses / 'upstream' / item['path']
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(NOTICES_ROOT / item['path'], target)
    shutil.copyfile(NOTICES_ROOT / 'sources.json', licenses / 'upstream' / 'sources.json')
    inventory = []
    environment_missing = []
    for number, distribution in enumerate(sorted(metadata.distributions(), key=lambda d: d.metadata['Name'].lower())):
        record = {'name': distribution.metadata['Name'], 'version': distribution.version,
                  'licenseExpression': distribution.metadata.get('License-Expression'),
                  'license': distribution.metadata.get('License'), 'licenseFiles': [], 'materials': []}
        for filename in distribution.files or []:
            if any(label in Path(str(filename)).name.lower() for label in ('license', 'licence', 'copying', 'notice')) and distribution.locate_file(filename).is_file():
                target = licenses / str(number) / str(filename).replace('..', '_').replace(':', '_')
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(distribution.locate_file(filename), target)
                record['licenseFiles'].append(target.relative_to(bundle).as_posix())
                record['materials'].append(file_record(target, bundle))
        if not record['licenseFiles']:
            environment_missing.append({'name': record['name'], 'version': record['version']})
        record['supplementalMaterials'] = []
        for item in supplements:
            if item['component'].lower() == record['name'].lower() and item['version'] == record['version']:
                target = licenses / 'upstream' / item['path']
                material = {**file_record(target, bundle), 'url': item['url'], 'kind': item['kind']}
                record['materials'].append(material)
                record['supplementalMaterials'].append(material['path'])
                if item['kind'] in ('license', 'notice'):
                    record['licenseFiles'].append(material['path'])
        # METADATA conserva dichiarazioni e riferimenti disponibili anche quando manca LICENSE.
        package_metadata = distribution.read_text('METADATA')
        if package_metadata:
            target = licenses / str(number) / 'METADATA.txt'
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(package_metadata, encoding='utf-8')
            record['materials'].append(file_record(target, bundle))
        inventory.append(record)
    (bundle / 'dependency-inventory.json').write_text(json.dumps(inventory, indent=2), encoding='utf-8')
    (bundle / 'license-review.json').write_text(json.dumps({
        'releaseReady': False, 'scope': 'installed-build-environment-not-proof-of-binary-inclusion',
        'environmentWithoutLicenseFiles': environment_missing,
        'supplementalNotices': 'licenses/upstream/sources.json',
        'withoutLicenseFiles': [{'name': item['name'], 'version': item['version']} for item in inventory if not item['licenseFiles']],
        'open': ['mdx-weight-permission-for-exact-hash', 'ffmpeg-corresponding-source-build-scripts-and-notices',
                 'embedded-runtime-and-native-library-notices', 'ambient-native-binary-redistribution-rights',
                 'application-license-and-attributions',
                 'installer-signature-upgrade-rollback-clean-windows']}, indent=2), encoding='utf-8')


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
                           'size': codec.stat().st_size, 'evidenceFiles': [],
                           'upstreamNotices': [file_record(bundle / 'licenses' / 'upstream' / item['path'], bundle)
                                               for item in supplemental_notices() if item['component'] == 'FFmpeg'
                                               and (bundle / 'licenses' / 'upstream' / item['path']).is_file()],
                           'correspondingSourceComplete': False},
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
    supplemental_notices()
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
    for filename in ('README.md', 'THIRD_PARTY.md', 'benchmark.md', 'protocol.md', 'packaging/windows-clean.md',
                     'packaging/installer.iss', 'requirements-win-cpu.lock'):
        (bundle / filename).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / filename, bundle / filename)
    (bundle / 'component-version.iss').write_text(f'#define ComponentVersion "{VERSION}"\n', encoding='utf-8')
    inputs = [*sorted((root / 'vocalsheet_audio').rglob('*.py')), *sorted((root / 'vocalsheet_audio/assets').iterdir()),
              root / 'entry.py', root / 'tools/build.py', root / 'tools/reconcile-bundle.py',
              root / 'packaging/probe.spec', root / 'requirements-win-cpu.lock',
              *sorted(path for path in NOTICES_ROOT.rglob('*') if path.is_file())]
    (bundle / 'build-inputs.json').write_text(json.dumps([file_record(path, root) for path in inputs], indent=2), encoding='utf-8')
    (bundle / 'LEGGIMI.txt').write_text(
        f'VocalSheet Audio {VERSION} / protocollo 1 - sviluppo locale Windows x64\n\n'
        'Apri VocalSheet Audio.exe: avvia la finestra di collegamento su 127.0.0.1:47831.\n'
        'Python e FFmpeg sono inclusi; nessun download o avvio automatico del modello.\n'
        'Nel browser: Audio > Base senza voce > Collega. Confronta origine e codice nella finestra nativa.\n'
        'Genera dalla traccia salvata, ascolta senza autoplay, poi scegli Salva base nel brano.\n'
        'Solo il salvataggio esplicito modifica la base; originale invariato.\n'
        'MDX/CPU: fino a 100 MiB e 5 minuti; timeout 30 minuti; memoria worker 8 GiB.\n'
        'Qualita variabile: possono restare voce, fruscii o strumenti attenuati.\n'
        'Risultato temporaneo: 5 minuti dal completamento, subordinato al collegamento attivo.\n'
        'Chiudere la finestra revoca i collegamenti, arresta il worker e pulisce i temporanei.\n'
        'Il laboratorio separato richiede il comando lab (limite sperimentale 10 minuti).\n'
        'La cache e i risultati sono in %LOCALAPPDATA%/VocalSheet/Audio/probe-v1.\n'
        'I pesi non sono inclusi; dopo il download verificato il calcolo e offline.\n'
        'Installazione MDX solo esplicita: VocalSheet Audio Probe.exe install-model --model mdx-karaoke --consent\n'
        'Questo pacchetto non e una versione distribuibile approvata.\n'
        'Leggi THIRD_PARTY.md, license-review.json e gli inventari dependency/binary-inventory.json.\n'
        'Installer non compilato o firmato; collaudo Windows pulito separato in packaging/windows-clean.md.\n'
        'Il binario Probe con console e destinato ai soli test di sviluppo.\n', encoding='utf-8')
    manifest = {'component': 'vocalsheet-audio', 'version': VERSION, 'protocol': 1, 'defaultCommand': 'serve', 'releaseReady': False,
                'python': platform.python_version(), 'files': []}
    for path in sorted(bundle.rglob('*')):
        if path.is_file():
            manifest['files'].append(file_record(path, bundle))
    native = bundle / 'packaged-binaries.json'
    native.write_text(json.dumps({'scope': 'packaged-native-files-not-license-clearance', 'releaseReady': False,
                                 'files': [entry for entry in manifest['files'] if Path(entry['path']).suffix.lower() in ('.dll', '.pyd', '.exe')]}, indent=2), encoding='utf-8')
    manifest['files'].append(file_record(native, bundle))
    (bundle / 'package-manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    print(f'Bundle locale: {bundle}')
    print(f'Dimensione: {sum(entry["size"] for entry in manifest["files"])} byte (pesi esclusi).')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('destination', type=Path)
    build(parser.parse_args().destination)
