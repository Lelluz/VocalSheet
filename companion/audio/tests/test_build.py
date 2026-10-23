import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from tools import build as tool

spec = importlib.util.spec_from_file_location('check_bundle', Path(tool.__file__).with_name('check-bundle.py'))
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)
audit_spec = importlib.util.spec_from_file_location('reconcile_bundle', Path(tool.__file__).with_name('reconcile-bundle.py'))
auditor = importlib.util.module_from_spec(audit_spec)
audit_spec.loader.exec_module(auditor)


class BundleIntegrityTests(unittest.TestCase):
    def test_repository_license_scope_is_limited_and_bundled_bytes_must_match(self):
        with tempfile.TemporaryDirectory() as temporary:
            repository = Path(temporary) / 'repository'
            component = repository / 'companion/audio'
            component.mkdir(parents=True)
            (repository / 'LICENSE').write_bytes(b'application MIT fixture\n')
            bundle = repository.parent / 'bundle'
            bundle.mkdir()
            with patch.object(tool, 'root', component):
                tool.collect_application_license(bundle)
            self.assertEqual((bundle / 'LICENSE.txt').read_bytes(), (repository / 'LICENSE').read_bytes())
            entries = [{'scope': 'repository', **tool.file_record(repository / 'LICENSE', repository)}]
            manifest = bundle / 'build-inputs.json'
            manifest.write_text(json.dumps(entries))
            with patch.object(checker, '__file__', str(component / 'tools/check-bundle.py')):
                checker.verify_build_inputs(bundle)
                (bundle / 'LICENSE.txt').write_bytes(b'other license')
                with self.assertRaisesRegex(ValueError, 'licenza'):
                    checker.verify_build_inputs(bundle)
                for invalid in ({'scope': 'repository', 'path': 'credentials.txt'},
                                {'scope': 'repository', 'path': '../../outside'},
                                {'scope': 'arbitrary', 'path': 'LICENSE'}):
                    manifest.write_text(json.dumps([invalid]))
                    with self.assertRaisesRegex(ValueError, 'Ambito'):
                        checker.verify_build_inputs(bundle)

    def test_modified_missing_extra_duplicate_and_escaping_files_are_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            bundle = directory / 'bundle'
            bundle.mkdir()
            content = bundle / 'program.exe'
            content.write_bytes(b'fixture')
            manifest = {'files': [tool.file_record(content, bundle)]}
            path = bundle / 'package-manifest.json'
            path.write_text(json.dumps(manifest), encoding='utf-8')
            self.assertEqual(checker.verify_manifest(bundle), manifest)
            content.write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'Hash'):
                checker.verify_manifest(bundle)
            content.unlink()
            with self.assertRaises(ValueError):
                checker.verify_manifest(bundle)
            content.write_bytes(b'fixture')
            extra = bundle / 'untracked.dll'
            extra.write_bytes(b'extra')
            with self.assertRaisesRegex(ValueError, 'non inventariati'):
                checker.verify_manifest(bundle)
            extra.unlink()
            path.write_text(json.dumps({'files': manifest['files'] * 2}), encoding='utf-8')
            with self.assertRaises(ValueError):
                checker.verify_manifest(bundle)
            outside = directory / 'outside.dll'
            outside.write_bytes(b'external')
            record = tool.file_record(outside, directory)
            record['path'] = '../outside.dll'
            path.write_text(json.dumps({'files': [record]}), encoding='utf-8')
            with self.assertRaises(ValueError):
                checker.verify_manifest(bundle)


class BuildNoticesTests(unittest.TestCase):
    def test_partial_ffmpeg_source_is_hash_pinned_and_never_claims_complete_correspondence(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            archive = directory / 'source.tar.gz'
            archive.write_bytes(b'altered-source')
            bundle = directory / 'bundle'
            bundle.mkdir()
            with self.assertRaises(RuntimeError):
                tool.collect_ffmpeg_source(bundle, archive)
            self.assertEqual(list(bundle.iterdir()), [])
            record = {**tool.FFMPEG_SOURCE, **tool.file_record(archive, directory)}
            with patch.object(tool, 'FFMPEG_SOURCE', record):
                tool.collect_ffmpeg_source(bundle, archive)
            review = json.loads((bundle / 'licenses/source/source-review.json').read_text())
            self.assertFalse(review['source']['completeCorrespondingSourceForPackagedBinary'])
            self.assertFalse(review['releaseReady'])

    def test_build_does_not_search_ambient_path_or_inherit_personal_tool_configuration(self):
        with tempfile.TemporaryDirectory() as temporary:
            with patch.dict(tool.os.environ, {'SystemRoot': 'C:/Windows', 'PATH': 'C:/ambient-tools',
                                             'PYTHONPATH': 'C:/personal-code', 'HTTP_PROXY': 'private-proxy',
                                             'VOCALSHEET_MSVC_REDIST_DIR': 'C:/unverified-redist',
                                             'IMAGEIO_FFMPEG_EXE': 'ambient-codec'}, clear=True):
                environment = tool.build_environment(Path(temporary))
            self.assertNotIn('ambient', environment['PATH'])
            for key in ('PYTHONPATH', 'HTTP_PROXY', 'IMAGEIO_FFMPEG_EXE', 'VOCALSHEET_MSVC_REDIST_DIR'):
                self.assertNotIn(key, environment)
            self.assertTrue(Path(environment['USERPROFILE']).is_relative_to(temporary))

    def test_supplements_require_exact_version_and_fail_before_copying_if_tampered(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            notices = directory / 'notices'
            notices.mkdir()
            notice = notices / 'COPYING'
            notice.write_bytes(b'upstream notice\r\n')
            source = {**tool.file_record(notice, notices), 'component': 'fixture', 'version': '1',
                      'kind': 'notice', 'url': 'https://example.invalid/immutable/COPYING'}
            (notices / 'sources.json').write_text(json.dumps({'files': [source]}), encoding='utf-8')
            distributions = [SimpleNamespace(metadata={'Name': 'fixture'}, version='2', files=[], read_text=lambda name: None)]
            with patch.object(tool, 'NOTICES_ROOT', notices), \
                    patch.object(tool.metadata, 'distributions', return_value=distributions):
                bundle = directory / 'bundle'
                bundle.mkdir()
                tool.collect_licenses(bundle)
                inventory = json.loads((bundle / 'dependency-inventory.json').read_text())
                self.assertEqual(inventory[0]['licenseFiles'], [])
                distributions[0].version = '1'
                matching = directory / 'matching'
                matching.mkdir()
                tool.collect_licenses(matching)
                inventory = json.loads((matching / 'dependency-inventory.json').read_text())
                self.assertEqual(inventory[0]['licenseFiles'], ['licenses/upstream/COPYING'])
                notice.write_bytes(b'altered')
                failed = directory / 'failed'
                failed.mkdir()
                with self.assertRaises(RuntimeError):
                    tool.collect_licenses(failed)
                self.assertEqual(list(failed.iterdir()), [])

    def test_notices_with_both_spellings_are_preserved_and_missing_ones_remain_visible(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            bundle = directory / 'bundle'
            bundle.mkdir()
            files = [Path('example.dist-info/licenses/LICENCE'), Path('example.dist-info/LICENSE'),
                     Path('example.dist-info/NOTICE.txt')]
            for path in files:
                (directory / path).parent.mkdir(parents=True, exist_ok=True)
                (directory / path).write_bytes(b'attribution\r\nunchanged')
            distributions = [SimpleNamespace(metadata={'Name': 'example'}, version='1', files=files,
                                             locate_file=lambda name: directory / name, read_text=lambda name: 'fixture metadata'),
                             SimpleNamespace(metadata={'Name': 'missing'}, version='2', files=[], read_text=lambda name: None)]
            with patch.object(tool.metadata, 'distributions', return_value=distributions):
                tool.collect_licenses(bundle)
            inventory = json.loads((bundle / 'dependency-inventory.json').read_text(encoding='utf-8'))
            self.assertEqual(len(inventory[0]['licenseFiles']), 3)
            for path in inventory[0]['licenseFiles']:
                self.assertEqual((bundle / path).read_bytes(), b'attribution\r\nunchanged')
            self.assertEqual(inventory[1]['name'], 'missing')
            self.assertEqual(inventory[1]['licenseFiles'], [])
            review = json.loads((bundle / 'license-review.json').read_text(encoding='utf-8'))
            self.assertEqual(review['withoutLicenseFiles'], [{'name': 'missing', 'version': '2'}])
            self.assertFalse(review['releaseReady'])
            for material in inventory[0]['materials']:
                self.assertEqual(hashlib.sha256((bundle / material['path']).read_bytes()).hexdigest(), material['sha256'])

    def test_runtime_notice_is_copied_and_codec_evidence_comes_from_the_packaged_binary(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            python = directory / 'python'
            python.mkdir()
            (python / 'LICENSE.txt').write_bytes(b'Python notice\r\n')
            bundle = directory / 'bundle'
            codec = bundle / '_internal' / 'imageio_ffmpeg' / 'binaries' / tool.FFMPEG_NAME
            codec.parent.mkdir(parents=True)
            codec.write_bytes(b'fixture-codec')
            calls = []

            def run(arguments, **kwargs):
                self.assertEqual(arguments[0], str(codec))
                calls.append(arguments[-1])
                return subprocess.CompletedProcess(arguments, 0, b'fixture-stdout\n', b'fixture-stderr\n')

            with patch.object(tool.sys, 'base_prefix', str(python)), \
                    patch.object(tool, 'FFMPEG_HASH', hashlib.sha256(codec.read_bytes()).hexdigest()), \
                    patch.object(tool.subprocess, 'run', side_effect=run):
                tool.collect_runtime_notices(bundle)
            inventory = json.loads((bundle / 'binary-inventory.json').read_text(encoding='utf-8'))
            self.assertFalse(inventory['releaseReady'])
            self.assertEqual((bundle / inventory['python']['licenseFile']).read_bytes(), b'Python notice\r\n')
            self.assertEqual(calls, ['-version', '-L'])
            for path in inventory['ffmpeg']['evidenceFiles']:
                self.assertEqual((bundle / path).read_bytes(), b'fixture-stdout\nfixture-stderr\n')
            self.assertNotIn(str(directory), json.dumps(inventory))

    def test_changed_packaged_codec_is_rejected_before_execution(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory / 'LICENSE.txt').write_text('fixture notice', encoding='utf-8')
            bundle = directory / 'bundle'
            codec = bundle / '_internal' / 'imageio_ffmpeg' / 'binaries' / tool.FFMPEG_NAME
            codec.parent.mkdir(parents=True)
            codec.write_bytes(b'changed codec')
            with patch.object(tool.sys, 'base_prefix', str(directory)), \
                    patch.object(tool.subprocess, 'run') as run:
                with self.assertRaises(RuntimeError):
                    tool.collect_runtime_notices(bundle)
                run.assert_not_called()
            self.assertFalse((bundle / 'binary-inventory.json').exists())


class NativeProvenanceTests(unittest.TestCase):
    def test_explicit_redistributable_requires_actual_source_path_and_matching_bytes(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            redist = directory / 'redist'
            source = redist / 'x64/Microsoft.VC143.CRT/msvcp140.dll'
            source.parent.mkdir(parents=True)
            source.write_bytes(b'native fixture')
            manifest = {'files': [{**tool.file_record(source, source.parent), 'path': '_internal/msvcp140.dll'}]}
            entries = [('msvcp140.dll', str(source), 'BINARY')]
            arguments = (directory, manifest, entries, {}, directory / 'build', directory / 'runtime')
            rows = auditor.reconcile_native(*arguments, msvc_redist=redist.resolve())
            self.assertEqual(rows[0]['origin']['kind'], 'explicit-msvc-redistributable')
            self.assertFalse(rows[0]['origin']['redistributionRightsVerified'])
            rows = auditor.reconcile_native(*arguments, msvc_redist=directory / 'unrelated')
            self.assertEqual(rows[0]['origin']['kind'], 'ambient-build-path')
            source.write_bytes(b'tampered')
            with self.assertRaisesRegex(ValueError, 'diversa'):
                auditor.reconcile_native(*arguments, msvc_redist=redist)

    def test_byte_match_does_not_grant_rights_or_hide_ambient_dlls_and_ambiguous_owners(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            source = directory / 'external.dll'
            source.write_bytes(b'native fixture')
            item = {**tool.file_record(source, directory), 'path': '_internal/external.dll'}
            entries = [('external.dll', str(source), 'BINARY')]
            build_dir = directory / 'build'
            runtime = directory / 'runtime'
            manifest = {'files': [item]}
            rows = auditor.reconcile_native(directory, manifest, entries, {}, build_dir, runtime)
            self.assertEqual(rows[0]['origin']['kind'], 'ambient-build-path')
            self.assertFalse(rows[0]['origin']['redistributionRightsVerified'])
            self.assertNotIn(str(directory), json.dumps(rows))
            owners = {source.resolve(): [{'name': 'one', 'version': '1'}, {'name': 'two', 'version': '2'}]}
            rows = auditor.reconcile_native(directory, manifest, entries, owners, build_dir, runtime)
            self.assertEqual(len(rows[0]['origin']['owners']), 2)
            with self.assertRaisesRegex(ValueError, 'duplicata'):
                auditor.reconcile_native(directory, manifest, entries * 2, {}, build_dir, runtime)
            with self.assertRaisesRegex(ValueError, 'non corrispondono'):
                auditor.reconcile_native(directory, manifest, [], {}, build_dir, runtime)
            source.write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'diversa'):
                auditor.reconcile_native(directory, manifest, entries, {}, build_dir, runtime)


if __name__ == '__main__':
    unittest.main()
