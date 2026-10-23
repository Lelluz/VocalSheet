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


class BundleIntegrityTests(unittest.TestCase):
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


if __name__ == '__main__':
    unittest.main()
