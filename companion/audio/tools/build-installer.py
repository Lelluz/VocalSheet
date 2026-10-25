"""Compila un installer locale con un compilatore esplicito e un bundle integro.

Non installa strumenti, non firma, non pubblica e non approva la distribuzione.
"""

import argparse
import hashlib
from importlib import util
import json
import os
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parent.parent
REPOSITORY = ROOT.parent.parent
spec = util.spec_from_file_location('check_bundle', Path(__file__).with_name('check-bundle.py'))
checker = util.module_from_spec(spec)
spec.loader.exec_module(checker)
VERSION = checker.VERSION


def record(path):
    with path.open('rb') as source:
        return {'size': path.stat().st_size, 'sha256': hashlib.file_digest(source, 'sha256').hexdigest()}


def build_installer(bundle, destination, compiler, compiler_hash):
    bundle, destination, compiler = bundle.resolve(), destination.resolve(), compiler.resolve()
    if destination.exists() or destination.is_relative_to(REPOSITORY) or destination.is_relative_to(bundle):
        raise ValueError('Scegli una nuova directory esterna al checkout e al bundle.')
    if compiler.name.lower() != 'iscc.exe' or not compiler.is_file() or record(compiler)['sha256'] != compiler_hash:
        raise ValueError('Compilatore Inno esplicito mancante o hash diverso da quello verificato.')
    manifest = checker.verify_manifest(bundle)
    package_record = record(bundle / 'package-manifest.json')
    if any(len(str(bundle / entry['path'])) >= 260 for entry in manifest['files']):
        raise ValueError('Percorsi troppo lunghi per Inno 6: copia il bundle integro in una directory esterna più corta.')
    if (manifest.get('version'), manifest.get('protocol'), manifest.get('defaultCommand')) != (VERSION, 1, 'serve') \
            or 'durable-mdx-v1' not in manifest.get('capabilities', []):
        raise ValueError(f'Bundle {VERSION}/protocollo 1 con consegna autonoma richiesto.')
    if (bundle / 'component-version.iss').read_text(encoding='utf-8').strip() != f'#define ComponentVersion "{VERSION}"':
        raise ValueError('Versione installer diversa dal manifest.')
    script = ROOT / 'packaging/installer.iss'
    script_record = record(script)
    destination.mkdir(parents=True)
    profile = destination / 'compiler-profile'
    profile.mkdir()
    environment = {key: value for key, value in os.environ.items()
                   if key.upper() in ('SYSTEMROOT', 'WINDIR', 'SYSTEMDRIVE', 'COMSPEC')}
    environment.update(PATH=str(Path(os.environ.get('SystemRoot', 'C:/Windows')) / 'System32'),
                       TEMP=str(profile), TMP=str(profile), USERPROFILE=str(profile),
                       APPDATA=str(profile), LOCALAPPDATA=str(profile))
    with (destination / 'compile.log').open('xb') as log:
        subprocess.run([str(compiler), f'/DBundleDir={bundle}', f'/DOutputDir={destination}', str(script)],
                       env=environment, cwd=destination, stdin=subprocess.DEVNULL, stdout=log,
                       stderr=subprocess.STDOUT, timeout=600, check=True)
    installer = destination / f'VocalSheetAudio-dev-{VERSION}-windows-x64.exe'
    if not installer.is_file() or installer.stat().st_size == 0:
        raise ValueError('Il compilatore non ha prodotto l’installer atteso.')
    checker.verify_manifest(bundle)
    if record(bundle / 'package-manifest.json') != package_record or record(script) != script_record \
            or record(compiler)['sha256'] != compiler_hash:
        raise ValueError('Gli input dell’installer sono cambiati durante la compilazione.')
    evidence = {'componentVersion': manifest['version'], 'protocol': 1, 'releaseReady': False,
                'scope': 'local-installer-compilation-not-license-signature-or-clean-windows-approval',
                'compiler': record(compiler), 'script': script_record,
                'packageManifest': package_record,
                'bundleVerifiedBeforeAndAfter': True,
                'installer': {'name': installer.name, **record(installer)},
                'compileLog': record(destination / 'compile.log'),
                'signed': False, 'installed': False, 'cleanWindowsTested': False,
                'downloads': False, 'published': False}
    with (destination / 'installer-build.json').open('x', encoding='utf-8') as output:
        json.dump(evidence, output, indent=2)
    return evidence


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('bundle', type=Path)
    parser.add_argument('destination', type=Path)
    parser.add_argument('--compiler', type=Path, required=True)
    parser.add_argument('--compiler-sha256', required=True, help='SHA-256 del compilatore già verificato')
    args = parser.parse_args()
    print(json.dumps(build_installer(args.bundle, args.destination, args.compiler, args.compiler_sha256)))
