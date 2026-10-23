"""Riconcilia offline un bundle verificato con TOC e ambiente della sua build.

Non scarica materiali, non modifica il bundle e non attesta diritti di distribuzione.
"""

import argparse
import ast
from collections import Counter, defaultdict
import hashlib
from importlib import metadata, util
import json
from pathlib import Path
import sys

spec = util.spec_from_file_location('check_bundle', Path(__file__).with_name('check-bundle.py'))
checker = util.module_from_spec(spec)
spec.loader.exec_module(checker)


def digest(path):
    with path.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def distribution_files(distributions):
    owners = defaultdict(list)
    for distribution in distributions:
        owner = {'name': distribution.metadata['Name'], 'version': distribution.version}
        for filename in distribution.files or []:
            owners[Path(distribution.locate_file(filename)).resolve()].append(
                {**owner, 'file': str(filename).replace('\\', '/')})
    return owners


def reconcile_native(bundle, manifest, entries, owners, build_dir, runtime, msvc_redist=None):
    native = {item['path']: item for item in manifest['files']
              if Path(item['path']).suffix.lower() in ('.dll', '.pyd', '.exe')}
    by_target = {}
    for name, source, kind in entries:
        if Path(name).suffix.lower() not in ('.dll', '.pyd', '.exe'):
            continue
        target = name.replace('\\', '/')
        if kind != 'EXECUTABLE':
            target = '_internal/' + target
        if target in by_target:
            raise ValueError('Destinazione nativa duplicata nel TOC.')
        by_target[target] = Path(source).resolve()
    if native.keys() != by_target.keys():
        raise ValueError('Inventario nativo e TOC non corrispondono.')
    result = []
    for name, item in sorted(native.items()):
        source = by_target[name]
        if not source.is_file() or source.stat().st_size != item['size'] or digest(source) != item['sha256']:
            raise ValueError(f'Sorgente nativa mancante o diversa dai byte confezionati: {name}')
        candidates = owners.get(source, [])
        if candidates:
            origin = {'kind': 'installed-distribution', 'owners': candidates}
        elif source.is_relative_to(runtime):
            origin = {'kind': 'python-installation', 'file': source.relative_to(runtime).as_posix()}
        elif source.is_relative_to(build_dir):
            origin = {'kind': 'generated-by-pyinstaller', 'file': source.relative_to(build_dir).as_posix()}
        elif msvc_redist and source.is_relative_to(msvc_redist):
            origin = {'kind': 'explicit-msvc-redistributable', 'file': source.relative_to(msvc_redist).as_posix(),
                      'redistributionRightsVerified': False}
        else:
            # Non riversare percorsi personali o attribuire diritti dal nome del file.
            origin = {'kind': 'ambient-build-path', 'file': source.name,
                      'redistributionRightsVerified': False}
        result.append({**item, 'sourceBytesMatch': True, 'origin': origin})
    return result


def reconcile(bundle, build_dir, msvc_redist=None):
    from PyInstaller.archive.readers import CArchiveReader

    manifest = checker.verify_manifest(bundle)
    inventory = json.loads((bundle / 'dependency-inventory.json').read_text(encoding='utf-8'))
    distributions = list(metadata.distributions())
    current = {d.metadata['Name'].lower(): d.version for d in distributions}
    expected = {d['name'].lower(): d['version'] for d in inventory}
    if current != expected:
        raise ValueError('Ambiente diverso dalle distribuzioni inventariate nella build.')
    owners = distribution_files(distributions)
    collect = build_dir / 'COLLECT-00.toc'
    pyz = build_dir / 'PYZ-00.toc'
    entries = ast.literal_eval(collect.read_text(encoding='utf-8'))[0]
    pure = ast.literal_eval(pyz.read_text(encoding='utf-8'))[1]
    # I TOC sono evidenze di build: non vengono eseguiti e non entrano nel bundle.
    frozen = []
    for name in ('VocalSheet Audio.exe', 'VocalSheet Audio Probe.exe'):
        modules = CArchiveReader(str(bundle / name)).open_embedded_archive('PYZ.pyz')
        if set(modules.toc) != {item[0] for item in pure}:
            raise ValueError('Moduli PYZ diversi dal TOC della build.')
        frozen.append({'path': name, 'moduleCount': len(modules.toc), 'moduleNamesMatchTOC': True})
    native_inventory = json.loads((bundle / 'packaged-binaries.json').read_text(encoding='utf-8'))['files']
    expected_native = [item for item in manifest['files']
                       if Path(item['path']).suffix.lower() in ('.dll', '.pyd', '.exe')]
    if sorted(native_inventory, key=lambda x: x['path']) != sorted(expected_native, key=lambda x: x['path']):
        raise ValueError('packaged-binaries.json diverso dal manifest.')
    native = reconcile_native(bundle, manifest, entries, owners, build_dir.resolve(), Path(sys.base_prefix).resolve(),
                              msvc_redist=msvc_redist)
    native_counts = Counter()
    pure_counts = Counter()
    for item in native:
        for owner in item['origin'].get('owners', []):
            native_counts[owner['name'].lower()] += 1
    for name, source, kind in pure:
        for owner in owners.get(Path(source).resolve(), []):
            pure_counts[owner['name'].lower()] += 1
    inclusion = []
    for item in inventory:
        key = item['name'].lower()
        inclusion.append({'name': item['name'], 'version': item['version'],
                          'nativeFiles': native_counts[key], 'pyzModules': pure_counts[key],
                          'inclusionEvidence': 'native-bytes-or-pyz-name-and-toc' if native_counts[key] or pure_counts[key]
                          else 'not-observed-as-standalone-native-or-pyz-module',
                          'licenseFilesInAuditedBundle': len(item['licenseFiles'])})
    return {'reportVersion': 1, 'releaseReady': False,
            'scope': 'native-byte-provenance-and-python-module-presence-not-license-clearance',
            'limitations': ['TOC provenance is local build evidence, not an authenticated upstream source claim',
                            'PYZ presence checks module names and TOC paths, not upstream Python source identity',
                            'No detection of statically embedded dependencies or code in other data archives',
                            'No inclusion evidence does not establish absence of embedded code',
                            'Matching installed files does not authenticate the original wheel or grant rights'],
            'packageManifestSha256': digest(bundle / 'package-manifest.json'),
            'manifestVerified': True,
            'tocEvidence': [{'name': path.name, 'size': path.stat().st_size, 'sha256': digest(path)}
                            for path in (collect, pyz)],
            'frozenArchives': frozen, 'nativeFileCount': len(native),
            'originCounts': dict(sorted(Counter(item['origin']['kind'] for item in native).items())),
            'distributions': inclusion, 'nativeFiles': native}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('bundle', type=Path)
    parser.add_argument('--build-dir', type=Path, required=True, help='Directory con i TOC della stessa build')
    parser.add_argument('--report', type=Path, required=True)
    parser.add_argument('--msvc-redist-dir', type=Path, help='Stessa directory redistributable esplicita usata dalla build')
    args = parser.parse_args()
    output = args.report.resolve()
    repository = Path(__file__).resolve().parents[3]
    if output.is_relative_to(repository) or output.is_relative_to(args.bundle.resolve()):
        raise ValueError('Il report deve restare fuori dal checkout e dal pacchetto.')
    if output.exists():
        raise ValueError('Il report esiste già.')
    evidence = reconcile(args.bundle.resolve(), args.build_dir.resolve(), args.msvc_redist_dir.resolve() if args.msvc_redist_dir else None)
    with output.open('x', encoding='utf-8') as destination:
        json.dump(evidence, destination, indent=2)
    print(json.dumps({'nativeFileCount': evidence['nativeFileCount'], 'originCounts': evidence['originCounts'],
                      'releaseReady': False}))
