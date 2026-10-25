"""Produce soltanto artefatti locali, in una nuova directory esterna al checkout."""

import argparse
import ast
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
FFMPEG_SOURCE = {
    'path': 'FFmpeg-b08d7969c550a804a59511c7b83f2dd8cc0499b8.tar.gz',
    'size': 15900622, 'sha256': '02fa6d9827da3b6786e4df821218cc036db2b4481e7f48267c2dcda695633afc',
    'commit': 'b08d7969c550a804a59511c7b83f2dd8cc0499b8',
    'url': 'https://codeload.github.com/FFmpeg/FFmpeg/tar.gz/b08d7969c550a804a59511c7b83f2dd8cc0499b8',
    'completeCorrespondingSourceForPackagedBinary': False,
}
MSVC_REDIST_FILES = ('x64/Microsoft.VC143.CRT/msvcp140.dll',
                    'x64/Microsoft.VC143.CRT/msvcp140_1.dll',
                    'x64/Microsoft.VC143.CRT/msvcp140_atomic_wait.dll',
                    'x64/Microsoft.VC143.OpenMP/vcomp140.dll')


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


def verify_ffmpeg_source(path):
    record = file_record(path, path.parent)
    if any(record[key] != FFMPEG_SOURCE[key] for key in ('size', 'sha256')):
        raise RuntimeError('Snapshot sorgente FFmpeg diverso dal materiale documentato. Nessun download.')


def collect_ffmpeg_source(bundle, path):
    verify_ffmpeg_source(path)
    target = bundle / 'licenses/source' / FFMPEG_SOURCE['path']
    target.parent.mkdir(parents=True)
    shutil.copyfile(path, target)
    (target.parent / 'source-review.json').write_text(json.dumps({
        'scope': 'FFmpeg-only-not-complete-corresponding-source-of-static-codec',
        'releaseReady': False, 'source': FFMPEG_SOURCE,
        'missing': ['Gyan build scripts and patches', 'exact linked library sources and notices',
                    'cryptographic binding to executable in Gyan archive']}, indent=2), encoding='utf-8')


def build_environment(destination):
    # Non ereditare PATH, PYTHONPATH, proxy o configurazioni degli strumenti della macchina.
    environment = {key: value for key, value in os.environ.items()
                   if key.upper() in ('SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'COMSPEC', 'TEMP', 'TMP')}
    environment['PATH'] = os.pathsep.join((sys.base_prefix, str(Path(os.environ['SystemRoot']) / 'System32')))
    environment['PYINSTALLER_CONFIG_DIR'] = str(destination / 'pyinstaller-config')
    profile = destination / 'build-profile'
    profile.mkdir(parents=True)
    environment.update(USERPROFILE=str(profile), APPDATA=str(profile), LOCALAPPDATA=str(profile))
    return environment


def native_inputs(bundle, build_dir, msvc_redist=None):
    # I TOC della stessa build sono dati, mai codice da eseguire.
    from importlib.util import module_from_spec, spec_from_file_location
    spec = spec_from_file_location('reconcile_bundle', root / 'tools/reconcile-bundle.py')
    auditor = module_from_spec(spec)
    spec.loader.exec_module(auditor)
    toc = build_dir / 'COLLECT-00.toc'
    entries = ast.literal_eval(toc.read_text(encoding='utf-8'))[0]
    manifest = {'files': [file_record(path, bundle) for path in sorted(bundle.rglob('*'))
                          if path.suffix.lower() in ('.dll', '.pyd', '.exe')]}
    rows = auditor.reconcile_native(bundle, manifest, entries,
                                    auditor.distribution_files(metadata.distributions()), build_dir.resolve(), Path(sys.base_prefix).resolve(),
                                    msvc_redist=msvc_redist)
    evidence = {'scope': 'local-byte-provenance-not-upstream-authentication-or-redistribution-rights',
                'releaseReady': False, 'collectTOC': file_record(toc, build_dir), 'files': rows}
    (bundle / 'native-inputs.json').write_text(json.dumps(evidence, indent=2), encoding='utf-8')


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


def collect_application_license(bundle):
    license_path = root.parent.parent / 'LICENSE'
    if not license_path.is_file() or license_path.is_symlink():
        raise RuntimeError('Manca la licenza applicativa del checkout.')
    shutil.copyfile(license_path, bundle / 'LICENSE.txt')


def build(destination, ffmpeg_source=None, msvc_redist=None):
    if os.name != 'nt' or platform.machine().lower() != 'amd64' or sys.version_info[:2] != (3, 13):
        raise RuntimeError('Build supportata soltanto su Windows x64 con Python 3.13.')
    repository = root.parent.parent
    destination = destination.resolve()
    if destination.is_relative_to(repository) or destination.exists():
        raise RuntimeError('Scegli una nuova directory esterna al repository. Nessun artefatto viene sovrascritto.')
    load_catalog()
    ffmpeg_path()
    supplemental_notices()
    if ffmpeg_source:
        verify_ffmpeg_source(ffmpeg_source)
    if msvc_redist:
        msvc_redist = msvc_redist.resolve()
        for name in MSVC_REDIST_FILES:
            path = msvc_redist / name
            if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(msvc_redist):
                raise RuntimeError('Directory redistributable MSVC x64 incompleta o non valida.')
    if not (Path(sys.base_prefix) / 'LICENSE.txt').is_file():
        raise RuntimeError('Manca LICENSE.txt del runtime Python da includere nel pacchetto.')
    subprocess.run([sys.executable, '-m', 'pip', 'check'], check=True)
    locked = dict(line.split('==', 1) for line in (root / 'requirements-win-cpu.lock').read_text(encoding='utf-8-sig').splitlines() if line and not line.startswith('#'))
    for name, version in locked.items():
        if metadata.version(name) != version:
            raise RuntimeError(f'Ambiente diverso dal lock: {name}. Crea un ambiente pulito.')
    destination.mkdir(parents=True)
    environment = build_environment(destination)
    if msvc_redist:
        environment['VOCALSHEET_MSVC_REDIST_DIR'] = str(msvc_redist)
    subprocess.run([sys.executable, '-m', 'PyInstaller', '--noconfirm', '--distpath', str(destination / 'dist'),
                    '--workpath', str(destination / 'build'), str(root / 'packaging' / 'probe.spec')],
                   cwd=root, env=environment, check=True)
    bundle = destination / 'dist' / 'VocalSheetAudioProbe'
    native_inputs(bundle, destination / 'build/probe', msvc_redist)
    if msvc_redist:
        (bundle / 'msvc-redistributable-inputs.json').write_text(json.dumps({
            'scope': 'explicit-redistributable-inputs-not-distributor-license-entitlement',
            'redistList': 'https://learn.microsoft.com/en-us/visualstudio/releases/2022/redistribution#visual-c-runtime-files',
            'distributorLicenseEntitlementVerified': False,
            'files': [file_record(msvc_redist / name, msvc_redist) for name in MSVC_REDIST_FILES],
        }, indent=2), encoding='utf-8')
    (bundle / 'build-environment.json').write_text(json.dumps({
        'pathPolicy': ['CPython sys.base_prefix', '%SystemRoot%/System32'],
        'inheritedPath': False, 'inheritedPythonPathOrProxy': False,
        'pyinstallerVersion': metadata.version('pyinstaller'), 'python': platform.python_version(),
        'cleanWindows': False, 'releaseReady': False}, indent=2), encoding='utf-8')
    collect_licenses(bundle)
    collect_runtime_notices(bundle)
    collect_application_license(bundle)
    if ffmpeg_source:
        collect_ffmpeg_source(bundle, ffmpeg_source)
    for filename in ('README.md', 'THIRD_PARTY.md', 'benchmark.md', 'protocol.md', 'packaging/windows-clean.md',
                     'packaging/installer.iss', 'requirements-win-cpu.lock'):
        (bundle / filename).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / filename, bundle / filename)
    (bundle / 'component-version.iss').write_text(f'#define ComponentVersion "{VERSION}"\n', encoding='utf-8')
    inputs = [*sorted((root / 'vocalsheet_audio').rglob('*.py')), *sorted((root / 'vocalsheet_audio/assets').iterdir()),
              root / 'entry.py', root / 'tools/build.py', root / 'tools/reconcile-bundle.py',
              root / 'tools/check-bundle.py',
              root / 'packaging/probe.spec', root / 'requirements-win-cpu.lock',
              *sorted(path for path in NOTICES_ROOT.rglob('*') if path.is_file())]
    input_records = [file_record(path, root) for path in inputs]
    input_records.append({'scope': 'repository', **file_record(repository / 'LICENSE', repository)})
    (bundle / 'build-inputs.json').write_text(json.dumps(input_records, indent=2), encoding='utf-8')
    (bundle / 'LEGGIMI.txt').write_text(
        f'VocalSheet Audio {VERSION} / protocollo 1 - sviluppo locale Windows x64\n\n'
        'Apri VocalSheet Audio.exe: una finestra per modello, collegamenti e generazioni.\n'
        'Passo 1: Installa modello, conferma il download e attendi Modello MDX pronto.\n'
        'Passo 2: collega il browser; passo 3: genera, ascolta e salva dal browser.\n'
        'Python e FFmpeg sono inclusi; nessun download o avvio automatico del modello.\n'
        'Nel browser: Audio > Base senza voce > Collega. Confronta origine e codice nella finestra nativa.\n'
        'Genera dalla traccia salvata, ascolta senza autoplay, poi scegli Salva base nel brano.\n'
        'Solo il salvataggio esplicito modifica la base; originale invariato.\n'
        'MDX/CPU: fino a 100 MiB e 5 minuti; timeout 30 minuti; memoria worker 8 GiB.\n'
        'Qualita variabile: possono restare voce, fruscii o strumenti attenuati.\n'
        'Capacita durable-mdx-v1: dopo Generazione avviata puoi chiudere il browser.\n'
        'Il supervisore consegna al backend locale con delega limitata, protetta su disco con DPAPI CurrentUser.\n'
        'Solo i risultati completi possono riprendere la consegna al riavvio, entro la scadenza della delega (massimo 24 ore).\n'
        'La bozza privata nel backend dura 24 ore dalla ricezione e richiede Salva base nel brano.\n'
        'Logout e revoche interrompono il lavoro; il backend assente non prolunga la delega.\n'
        'Chiudere la finestra interrompe il calcolo; conserva solo consegne complete in attesa.\n'
        'La prova da file nelle Impostazioni resta effimera: risultato 5 minuti, entro il collegamento attivo.\n'
        'Il laboratorio separato richiede il comando lab (limite sperimentale 10 minuti).\n'
        'La cache e i risultati sono in %LOCALAPPDATA%/VocalSheet/Audio/probe-v1.\n'
        'I pesi non sono inclusi; dopo il download verificato il calcolo e offline.\n'
        'Installazione MDX dalla finestra principale, con avanzamento e annullamento.\n'
        'Questo pacchetto non e una versione distribuibile approvata.\n'
        'Leggi THIRD_PARTY.md, license-review.json e gli inventari dependency/binary-inventory.json.\n'
        'Installer non compilato o firmato; collaudo Windows pulito separato in packaging/windows-clean.md.\n'
        'Il binario Probe con console e destinato ai soli test di sviluppo.\n', encoding='utf-8')
    manifest = {'component': 'vocalsheet-audio', 'version': VERSION, 'protocol': 1, 'capabilities': ['file-echo', 'mdx-jobs', 'durable-mdx-v1', 'model-status-v1'], 'defaultCommand': 'serve', 'releaseReady': False,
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
    parser.add_argument('--ffmpeg-source', type=Path, help='Snapshot locale già documentato; verifica hash, non scarica nulla')
    parser.add_argument('--msvc-redist-dir', type=Path, help='Directory VC/Redist/MSVC/versione esplicita, con CRT e OpenMP x64')
    args = parser.parse_args()
    build(args.destination, args.ffmpeg_source, args.msvc_redist_dir)
