import base64
import copy
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
import psutil

from vocalsheet_audio.catalog import AudioError, digest, install_model, load_catalog, verify_catalog, verified_model
from vocalsheet_audio.process import Runner, child_environment
from vocalsheet_audio.temporary import RunDirectory, MARKER, clean_interrupted


class CatalogTests(unittest.TestCase):
    def test_worker_network_guard_blocks_loopback_connections_and_dns(self):
        program = """
import socket, sys
from vocalsheet_audio.worker import deny_network
sys.addaudithook(deny_network)
for operation in (lambda: socket.getaddrinfo('example.org', 443), lambda: socket.socket().connect(('127.0.0.1', 1))):
    try:
        operation()
        raise AssertionError('accesso di rete consentito')
    except Exception as error:
        assert getattr(error, 'code', None) == 'OFFLINE', type(error).__name__
"""
        subprocess.run([sys.executable, '-c', program], cwd=Path(__file__).parent.parent, check=True, timeout=15)

    def test_bundled_signature_and_tamper(self):
        from vocalsheet_audio.catalog import ASSETS
        payload = (ASSETS / 'catalog.json').read_bytes()
        signature = (ASSETS / 'catalog.sig').read_bytes()
        self.assertEqual(verify_catalog(payload, signature)['version'], 1)
        with self.assertRaises(AudioError):
            verify_catalog(payload.replace(b'52786726', b'52786727'), signature)
        with self.assertRaises(AudioError):
            verify_catalog(payload, base64.b64encode(b'0' * 64))

    def test_even_signed_catalog_rejects_unsafe_paths_and_destinations(self):
        key = Ed25519PrivateKey.generate()
        public = base64.b64encode(key.public_key().public_bytes_raw()).decode()
        for name, value in [('name', '../outside'), ('name', '.hidden'), ('size', True), ('sha256', 'bad'),
                            ('url', 'https://github.com.evil.example/model'), ('url', 'http://github.com/model'),
                            ('url', 'https://user:pass@github.com/model')]:
            with self.subTest(name=name, value=value):
                catalog = copy.deepcopy(load_catalog())
                catalog['models']['mdx-karaoke']['files'][0][name] = value
                payload = json.dumps(catalog).encode()
                with self.assertRaises(AudioError):
                    verify_catalog(payload, base64.b64encode(key.sign(payload)), public)

    def test_redirect_does_not_allow_private_or_unlisted_hosts(self):
        from vocalsheet_audio.catalog import VerifiedRedirect
        import urllib.request
        for url in ('http://github.com/a', 'https://127.0.0.1/a', 'https://example.org/a', 'https://github.com:8443/a'):
            with self.subTest(url=url), self.assertRaises(AudioError):
                VerifiedRedirect().redirect_request(urllib.request.Request('https://github.com/a'), None, 302, '', {}, url)

    @unittest.skipUnless(os.name == 'nt', 'Cache e lock Windows')
    def test_install_requires_consent_and_does_not_activate_corrupted_or_partial_downloads(self):
        payload = b'complete-model'
        catalog = copy.deepcopy(load_catalog())
        entry = catalog['models']['mdx-karaoke']['files'][0]
        entry.update(size=len(payload), sha256=hashlib.sha256(payload).hexdigest())

        class Response(io.BytesIO):
            status = 200

        with tempfile.TemporaryDirectory() as temporary, patch('vocalsheet_audio.catalog.load_catalog', return_value=catalog):
            root = Path(temporary)
            with self.assertRaises(AudioError) as error:
                install_model(root, 'mdx-karaoke')
            self.assertEqual(error.exception.code, 'CONSENT')
            for invalid in (payload[:-1], payload + b'extra', b'x' * len(payload)):
                opener = unittest.mock.Mock()
                opener.open.return_value = Response(invalid)
                with patch('urllib.request.build_opener', return_value=opener), self.assertRaises(AudioError):
                    install_model(root, 'mdx-karaoke', consent=True)
                self.assertFalse((root / 'models' / 'mdx-karaoke').exists())
                self.assertFalse(list((root / 'models').glob('install-*')))
            opener = unittest.mock.Mock()
            opener.open.return_value = Response(payload)
            with patch('urllib.request.build_opener', return_value=opener):
                destination = install_model(root, 'mdx-karaoke', consent=True)
            self.assertTrue(verified_model(destination, catalog['models']['mdx-karaoke']))
            with patch('urllib.request.build_opener', side_effect=AssertionError('rete sulla cache verificata')):
                self.assertEqual(install_model(root, 'mdx-karaoke'), destination)
            (destination / entry['name']).write_bytes(b'corrupt')
            with self.assertRaises(AudioError) as error:
                install_model(root, 'mdx-karaoke')
            self.assertEqual(error.exception.code, 'CONSENT')

    @unittest.skipUnless(os.name == 'nt', 'Lock Windows')
    def test_cancelled_install_removes_staging(self):
        cancel = threading.Event()
        cancel.set()
        response = io.BytesIO(b'anything')
        response.status = 200
        opener = unittest.mock.Mock()
        opener.open.return_value = response
        with tempfile.TemporaryDirectory() as temporary, patch('urllib.request.build_opener', return_value=opener):
            with self.assertRaises(AudioError) as error:
                install_model(temporary, 'mdx-karaoke', consent=True, cancel=cancel)
            self.assertEqual(error.exception.code, 'CANCELLED')
            self.assertFalse(list(Path(temporary).glob('models/install-*')))


@unittest.skipUnless(os.name == 'nt', 'Job Objects Windows')
class ProcessTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.source = self.root / 'source.wav'
        self.source.write_bytes(b'fixture-input')
        self.output = self.root / 'result.mp3'
        self.runner = Runner(self.root / 'runtime')
        self.install = patch('vocalsheet_audio.process.install_model', return_value=self.root / 'model')
        self.install.start()
        self.addCleanup(self.install.stop)
        self.addCleanup(self.temporary.cleanup)

    def command(self, mode):
        return patch('vocalsheet_audio.process.worker_command', side_effect=lambda spec: [sys.executable, str(Path(__file__).parent / 'fixtures' / 'worker.py'), str(spec), mode])

    def test_success_never_overwrites_source_or_destination_and_cleans_run(self):
        original = digest(self.source)
        with self.command('success'):
            report = self.runner.run(self.source, self.output, 'mdx-karaoke')
        self.assertEqual(self.output.read_bytes(), b'fixture-result')
        self.assertEqual(report['phase'], 'ready')
        self.assertEqual(digest(self.source), original)
        self.assertFalse(list((self.runner.root / 'runs').iterdir()))
        with self.command('success'), self.assertRaises(AudioError):
            self.runner.run(self.source, self.output, 'mdx-karaoke')
        self.assertEqual(self.output.read_bytes(), b'fixture-result')

    def test_cancellation_and_timeout_terminate_descendants(self):
        for mode in ('cancel', 'timeout'):
            with self.subTest(mode=mode):
                cancel = threading.Event()
                children = []
                def progress(event):
                    if event.get('child'):
                        children.append(event['child'])
                        if mode == 'cancel':
                            cancel.set()
                with self.command(mode), self.assertRaises(AudioError) as error:
                    self.runner.run(self.source, self.output, 'mdx-karaoke', cancel=cancel, progress=progress, timeout=1.5)
                self.assertEqual(error.exception.code, 'CANCELLED' if mode == 'cancel' else 'TIMEOUT')
                self.assertGreater(error.exception.measurement['peakTreeRSSBytes'], 0)
                self.assertGreater(error.exception.measurement['peakTemporaryBytes'], 0)
                self.assertGreater(error.exception.measurement['wallSeconds'], 0)
                self.assertTrue(children)
                for pid in children:
                    self.assertFalse(psutil.pid_exists(pid))
                self.assertFalse(self.output.exists())
                self.assertFalse(list((self.runner.root / 'runs').iterdir()))

    def test_completion_between_status_observation_and_exit_check_keeps_the_result(self):
        phases = []
        def progress(event):
            phases.append(event['phase'])
            if event['phase'] == 'convert':
                # Il worker completa dopo lo snapshot letto dal supervisore e prima di poll().
                work = next((self.runner.root / 'runs').glob('run-*'))
                worker = psutil.Process(event['pid'])
                (work / 'finish').touch()
                self.assertEqual(worker.wait(timeout=10), 0)
                time.sleep(0.05)  # Rilascio del processo anche per l'handle Popen del supervisore.
        with self.command('finish-race'):
            result = self.runner.run(self.source, self.output, 'mdx-karaoke', progress=progress)
        self.assertEqual(result['phase'], 'ready')
        self.assertEqual(phases[-1], 'ready')
        self.assertEqual(self.output.read_bytes(), b'fixture-result')
        self.assertEqual(self.source.read_bytes(), b'fixture-input')
        self.assertFalse(list((self.runner.root / 'runs').iterdir()))

    def test_worker_error_and_log_budget_preserve_input_and_remove_temporaries(self):
        for mode in ('error', 'log'):
            with self.subTest(mode=mode), self.command(mode), self.assertRaises(AudioError) as error:
                self.runner.run(self.source, self.output, 'mdx-karaoke', timeout=10)
            self.assertEqual(error.exception.code, 'MEMORY' if mode == 'error' else 'BUDGET')
            self.assertEqual(self.source.read_bytes(), b'fixture-input')
            self.assertFalse(self.output.exists())
            self.assertFalse(list((self.runner.root / 'runs').iterdir()))

    def test_keyboard_interrupt_waits_for_descendants_before_removing_their_files(self):
        children = []
        def progress(event):
            if event.get('child'):
                children.append(event['child'])
                raise KeyboardInterrupt()
        with self.command('cancel'), self.assertRaises(KeyboardInterrupt) as error:
            self.runner.run(self.source, self.output, 'mdx-karaoke', progress=progress)
        self.assertTrue(children)
        self.assertTrue(all(not psutil.pid_exists(pid) for pid in children))
        self.assertGreater(error.exception.measurement['peakTreeRSSBytes'], 0)
        self.assertEqual(self.source.read_bytes(), b'fixture-input')
        self.assertFalse(self.output.exists())
        self.assertFalse(list((self.runner.root / 'runs').iterdir()))

    def test_concurrent_start_is_rejected_without_starting_another_worker(self):
        errors = []
        def progress(event):
            if event['phase'] == 'copy':
                try:
                    self.runner.run(self.source, self.root / 'another.mp3', 'mdx-karaoke')
                except AudioError as error:
                    errors.append(error.code)
        with self.command('success'):
            self.runner.run(self.source, self.output, 'mdx-karaoke', progress=progress)
        self.assertEqual(errors, ['BUSY'])

    def test_child_environment_does_not_inherit_credentials_python_or_provider_config(self):
        with patch.dict(os.environ, {'VOCALSHEET_DEEZER_ARL': 'test-secret', 'PYTHONPATH': 'personal',
                                     'AUDIO_SEPARATOR_MODEL_DIR': 'untrusted', 'HTTP_PROXY': 'http://untrusted'}):
            env = child_environment(self.root)
        for key in ('VOCALSHEET_DEEZER_ARL', 'PYTHONPATH', 'AUDIO_SEPARATOR_MODEL_DIR', 'HTTP_PROXY'):
            self.assertNotIn(key, env)
        self.assertEqual(env['CUDA_VISIBLE_DEVICES'], '-1')

    def test_windows_memory_limit_stops_an_actual_allocation(self):
        with patch('vocalsheet_audio.process.MEMORY_LIMIT', 64 * 1024 ** 2), self.command('memory'):
            with self.assertRaises(AudioError) as error:
                self.runner.run(self.source, self.output, 'mdx-karaoke', timeout=10)
        self.assertEqual(error.exception.code, 'PROCESS')
        self.assertFalse(self.output.exists())
        self.assertFalse(list((self.runner.root / 'runs').iterdir()))

    def test_restart_cleanup_preserves_active_and_unrecognized_directories(self):
        runs = self.root / 'runs'
        runs.mkdir()
        orphan = runs / 'run-abcdefgh'
        orphan.mkdir()
        (orphan / '.vocalsheet-audio-run').write_text(json.dumps(MARKER))
        (orphan / 'run.lock').write_bytes(b'0')
        (orphan / 'input.wav').write_bytes(b'incomplete')
        foreign = runs / 'run-12345678'
        foreign.mkdir()
        (foreign / 'keep').write_bytes(b'personal')
        with RunDirectory(runs) as active:
            self.assertFalse(orphan.exists())
            clean_interrupted(runs)
            self.assertTrue(Path(active).is_dir())
            self.assertEqual((foreign / 'keep').read_bytes(), b'personal')
        self.assertFalse(Path(active).exists())
        self.assertTrue(foreign.exists())

    def test_run_cleanup_retries_a_real_windows_sharing_violation(self):
        runs = self.root / 'runs'
        runs.mkdir()
        foreign = runs / 'personal'
        foreign.mkdir()
        (foreign / 'keep').write_bytes(b'personal')
        held = None
        release = None
        try:
            with RunDirectory(runs) as active:
                held = (Path(active) / 'engine.log').open('wb')
                held.write(b'fixture-log')
                held.flush()
                release = threading.Timer(0.1, held.close)
                release.start()
        finally:
            if release:
                release.join()
            if held:
                held.close()
        self.assertFalse(Path(active).exists())
        self.assertEqual((foreign / 'keep').read_bytes(), b'personal')


if __name__ == '__main__':
    unittest.main()
