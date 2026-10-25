import hashlib
from importlib import util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch


spec = util.spec_from_file_location('build_installer', Path(__file__).resolve().parents[1] / 'tools/build-installer.py')
tool = util.module_from_spec(spec)
spec.loader.exec_module(tool)


class InstallerBuildTests(unittest.TestCase):
    def prepare(self, directory):
        bundle = directory / 'bundle'
        bundle.mkdir()
        (bundle / 'component-version.iss').write_text(f'#define ComponentVersion "{tool.VERSION}"\n')
        (bundle / 'program.exe').write_bytes(b'fixture bundle')
        manifest = {'version': tool.VERSION, 'protocol': 1, 'defaultCommand': 'serve',
                    'capabilities': ['durable-mdx-v1'], 'releaseReady': False,
                    'files': [{'path': path.name, **tool.record(path)} for path in bundle.iterdir()]}
        (bundle / 'package-manifest.json').write_text(json.dumps(manifest))
        compiler = directory / 'ISCC.exe'
        compiler.write_bytes(b'fixture compiler, never executed')
        return bundle, compiler, tool.record(compiler)['sha256']

    def test_tampered_bundle_or_compiler_fails_before_running_or_creating_output(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            bundle, compiler, digest = self.prepare(directory)
            output = directory / 'output'
            with patch.object(tool.subprocess, 'run') as run:
                compiler.write_bytes(b'wrong compiler')
                with self.assertRaisesRegex(ValueError, 'Compilatore'):
                    tool.build_installer(bundle, output, compiler, digest)
                compiler.write_bytes(b'fixture compiler, never executed')
                (bundle / 'program.exe').write_bytes(b'tampered')
                with self.assertRaises(ValueError):
                    tool.build_installer(bundle, output, compiler, digest)
                run.assert_not_called()
            self.assertFalse(output.exists())

    def test_existing_checkout_and_bundle_output_are_rejected_without_overwrite(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            bundle, compiler, digest = self.prepare(directory)
            existing = directory / 'existing'
            existing.mkdir()
            sentinel = existing / 'keep.txt'
            sentinel.write_bytes(b'keep')
            with patch.object(tool.subprocess, 'run') as run:
                for destination in (existing, bundle / 'new', tool.REPOSITORY / 'new-installer'):
                    with self.assertRaisesRegex(ValueError, 'directory'):
                        tool.build_installer(bundle, destination, compiler, digest)
                run.assert_not_called()
            self.assertEqual(sentinel.read_bytes(), b'keep')

    def test_version_disagreement_prevents_compilation(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            bundle, compiler, digest = self.prepare(directory)
            path = bundle / 'package-manifest.json'
            manifest = json.loads(path.read_text())
            manifest['version'] = '0.3.0'
            path.write_text(json.dumps(manifest))
            with patch.object(tool.subprocess, 'run') as run:
                with self.assertRaisesRegex(ValueError, tool.VERSION):
                    tool.build_installer(bundle, directory / 'output', compiler, digest)
                run.assert_not_called()

    def test_compile_records_actual_artifact_without_claiming_release_or_installation(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            bundle, compiler, digest = self.prepare(directory)
            output = directory / 'output'

            def compile_fixture(arguments, **kwargs):
                self.assertEqual(arguments[0], str(compiler.resolve()))
                self.assertIn(f'/DBundleDir={bundle.resolve()}', arguments)
                self.assertEqual(kwargs['stdin'], subprocess.DEVNULL)
                self.assertNotIn('HTTP_PROXY', kwargs['env'])
                self.assertEqual(Path(kwargs['env']['TEMP']), output.resolve() / 'compiler-profile')
                (output / f'VocalSheetAudio-dev-{tool.VERSION}-windows-x64.exe').write_bytes(b'compiled fixture')
                kwargs['stdout'].write(b'fixture log')

            with patch.object(tool.subprocess, 'run', side_effect=compile_fixture):
                evidence = tool.build_installer(bundle, output, compiler, digest)
            self.assertEqual(evidence['installer']['sha256'], hashlib.sha256(b'compiled fixture').hexdigest())
            self.assertTrue(evidence['bundleVerifiedBeforeAndAfter'])
            for key in ('releaseReady', 'signed', 'installed', 'cleanWindowsTested', 'downloads', 'published'):
                self.assertFalse(evidence[key])
            self.assertEqual(json.loads((output / 'installer-build.json').read_text()), evidence)

    def test_failed_compilation_retains_log_without_a_success_report(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            bundle, compiler, digest = self.prepare(directory)
            output = directory / 'output'
            with patch.object(tool.subprocess, 'run', side_effect=subprocess.CalledProcessError(2, 'fixture')):
                with self.assertRaises(subprocess.CalledProcessError):
                    tool.build_installer(bundle, output, compiler, digest)
            self.assertTrue((output / 'compile.log').is_file())
            self.assertFalse((output / 'installer-build.json').exists())

    def test_changed_bundle_even_with_a_new_valid_manifest_cannot_produce_a_success_report(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            bundle, compiler, digest = self.prepare(directory)
            output = directory / 'output'

            def change_inputs(arguments, **kwargs):
                (output / f'VocalSheetAudio-dev-{tool.VERSION}-windows-x64.exe').write_bytes(b'compiled fixture')
                path = bundle / 'package-manifest.json'
                manifest = json.loads(path.read_text())
                manifest['extra'] = 'changed during compilation'
                path.write_text(json.dumps(manifest))

            with patch.object(tool.subprocess, 'run', side_effect=change_inputs):
                with self.assertRaisesRegex(ValueError, 'cambiati'):
                    tool.build_installer(bundle, output, compiler, digest)
            self.assertFalse((output / 'installer-build.json').exists())
