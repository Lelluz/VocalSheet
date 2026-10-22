"""HTTP e Runner veri con worker di fixture: limiti, isolamento e arresto figli."""

import hashlib
from pathlib import Path
import shutil
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import psutil

import test_service
from vocalsheet_audio.jobs import RESULT_SECONDS, UPLOAD_SECONDS
from vocalsheet_audio.service import CHUNK, LEASE_SECONDS


class JobTests(unittest.TestCase):
    request = test_service.ServiceTests.request
    pair = test_service.ServiceTests.pair
    claim = test_service.ServiceTests.claim
    link = test_service.ServiceTests.link

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        test_service.ServiceTests.setUp(self)
        self.state.jobs.root = self.root
        self.token = self.link()['token']
        self.install = patch('vocalsheet_audio.process.install_model', return_value=self.root / 'model')
        self.install.start()

    def tearDown(self):
        test_service.ServiceTests.tearDown(self)
        self.install.stop()
        self.temp.cleanup()

    def command(self, mode):
        return patch('vocalsheet_audio.process.worker_command', side_effect=lambda spec: [sys.executable,
            str(Path(__file__).parent / 'fixtures' / 'worker.py'), str(spec), mode])

    def create(self, content=b'fixture-source', token=None, sha256=None):
        status, _, value = self.request('/v1/jobs', 'POST', {'size': len(content), 'format': 'wav',
            'sha256': sha256 or hashlib.sha256(content).hexdigest()}, token or self.token)
        self.assertEqual(status, 201, value)
        return '/v1/jobs/' + value['id']

    def upload(self, path, content=b'fixture-source'):
        for index, start in enumerate(range(0, len(content), CHUNK)):
            block = content[start:start + CHUNK]
            status, _, value = self.request(f'{path}/chunks/{index}', 'PUT', block, self.token)
            self.assertEqual(status, 200, value)
            self.assertEqual(value['sha256'], hashlib.sha256(block).hexdigest())

    def wait(self, predicate):
        deadline = time.monotonic() + 8
        while time.monotonic() < deadline:
            if predicate():
                return
            time.sleep(0.02)
        self.fail('Lavoro non terminato')

    def clean(self):
        self.wait(lambda: self.state.jobs.active is None)
        self.assertFalse(list((self.root / 'browser-runs').iterdir()))
        if (self.root / 'runs').exists():
            self.assertFalse(list((self.root / 'runs').iterdir()))

    def test_source_limit_schema_order_hash_and_global_concurrency(self):
        for fields in ({'size': 100 * 1024 ** 2 + 1, 'format': 'wav', 'sha256': 'a' * 64},
                       {'size': True, 'format': 'wav', 'sha256': 'a' * 64},
                       {'size': 4, 'format': '../wav', 'sha256': 'a' * 64},
                       {'size': 4, 'format': 'mp3', 'sha256': 'invalid'}):
            self.assertEqual(self.request('/v1/jobs', 'POST', fields, self.token)[0], 413)
        self.assertEqual(self.request('/v1/jobs', 'POST', {'path': 'private'}, self.token)[0], 400)
        other = self.link()['token']
        content = b'a' * (CHUNK + 2)
        path = self.create(content)
        self.assertEqual(self.request('/v1/jobs', 'POST', {'size': 1, 'format': 'wav', 'sha256': 'a' * 64}, other)[0], 409)
        self.assertEqual(self.request(path, token=other)[0], 404)
        self.assertEqual(self.request(path + '/chunks/1', 'PUT', b'aa', self.token)[0], 409)
        self.assertEqual(self.request(path + '/start', 'POST', {}, self.token)[0], 409)
        self.upload(path, content)
        self.assertEqual(self.request(path + '/chunks/0', 'PUT', content[:CHUNK], self.token)[0], 200)
        self.assertEqual(self.request(path + '/chunks/0', 'PUT', b'b' * CHUNK, self.token)[0], 409)
        self.assertEqual(self.request(path + '/result', token=self.token, headers={'Range': 'bytes=0-1'})[0], 409)
        self.request(path, 'DELETE', {}, self.token)
        self.clean()
        path = self.create(sha256='a' * 64)
        self.upload(path)
        self.assertEqual(self.request(path + '/start', 'POST', {}, self.token)[0], 409)
        self.assertEqual(self.request(path, token=self.token)[2]['phase'], 'error')
        self.clean()

    def test_success_result_ranges_expiration_and_processing_deadline_are_distinct(self):
        path = self.create()
        self.upload(path)
        # Un worker lungo non eredita la scadenza di cinque minuti del trasferimento.
        with self.command('success'):
            self.assertEqual(self.request(path + '/start', 'POST', {}, self.token)[0], 202)
            job = next(iter(self.state.jobs.items.values()))
            self.assertEqual(job['deadline'], self.now + 1800)
            self.wait(lambda: job['phase'] == 'ready')
        self.assertEqual(self.request(path + '/start', 'POST', {}, self.token)[0], 409)
        value = self.request(path, token=self.token)[2]
        self.assertEqual(value['result']['sha256'], hashlib.sha256(b'fixture-result').hexdigest())
        self.assertFalse(job['source'].exists())
        size = len(b'fixture-result')
        status, headers, data = self.request(path + '/result', token=self.token, headers={'Range': f'bytes=0-{size - 1}'})
        self.assertEqual((status, headers['Content-Range'], data), (206, f'bytes 0-{size - 1}/{size}', b'fixture-result'))
        for value in ('', 'bytes=0-', 'bytes=0-999999', 'bytes=1-0', 'bytes=0-1,3-4'):
            self.assertEqual(self.request(path + '/result', token=self.token, headers={'Range': value})[0], 416)
        self.now += RESULT_SECONDS
        for link in self.state.links.values():
            link['lease'] = self.now + LEASE_SECONDS
        self.assertEqual(self.request(path, token=self.token)[0], 404)
        self.clean()

    def test_upload_expiry_low_disk_and_restart_cleanup(self):
        with patch('vocalsheet_audio.jobs.shutil.disk_usage', return_value=shutil._ntuple_diskusage(1, 1, 0)):
            self.assertEqual(self.request('/v1/jobs', 'POST', {'size': 1, 'format': 'wav', 'sha256': 'a' * 64}, self.token)[0], 507)
        path = self.create()
        self.now += UPLOAD_SECONDS
        for link in self.state.links.values():
            link['lease'] = self.now + LEASE_SECONDS
        self.assertEqual(self.request(path, token=self.token)[0], 404)
        self.clean()
        runs = self.root / 'browser-runs'
        orphan = runs / 'run-abcdefgh'
        orphan.mkdir()
        from vocalsheet_audio.temporary import MARKER
        import json
        (orphan / '.vocalsheet-audio-run').write_text(json.dumps(MARKER))
        (orphan / 'run.lock').write_bytes(b'0')
        (orphan / 'source.wav').write_bytes(b'incomplete')
        foreign = runs / 'foreign'
        foreign.mkdir()
        path = self.create()
        self.assertFalse(orphan.exists())
        self.assertTrue(foreign.exists())
        self.request(path, 'DELETE', {}, self.token)

    def test_cancellation_revoke_lease_close_and_timeout_wait_for_descendants(self):
        for mode in ('delete', 'revoke', 'lease', 'close', 'timeout'):
            with self.subTest(mode=mode):
                if not self.state.links:
                    self.token = self.link()['token']
                path = self.create()
                self.upload(path)
                children = []
                from vocalsheet_audio.process import Runner
                real = Runner(self.root)
                def run(*args, **kwargs):
                    callback = kwargs['progress']
                    def progress(event):
                        if event.get('child'):
                            children.append(event['child'])
                        callback(event)
                    kwargs['progress'] = progress
                    return real.run(*args, **kwargs)
                self.state.jobs.runner = type('Fixture', (), {'run': staticmethod(run)})()
                self.state.jobs.timeout = 1.5 if mode == 'timeout' else 1800
                with self.command('cancel'):
                    self.request(path + '/start', 'POST', {}, self.token)
                    self.wait(lambda: bool(children))
                    if mode == 'delete':
                        self.request(path, 'DELETE', {}, self.token)
                    elif mode == 'revoke':
                        self.request('/v1/link', 'DELETE', {}, self.token)
                    elif mode == 'lease':
                        self.now += LEASE_SECONDS
                        with self.state.lock:
                            self.state.sweep()
                    elif mode == 'close':
                        self.state.close()
                        self.state.ready = True
                    self.wait(lambda: self.state.jobs.active is None)
                self.assertTrue(all(not psutil.pid_exists(pid) for pid in children))
                self.clean()
                if mode == 'timeout':
                    self.assertEqual(self.request(path, token=self.token)[2]['error']['code'], 'TIMEOUT')
                    self.request(path, 'DELETE', {}, self.token)

    def test_copied_source_hash_is_checked_before_starting_worker(self):
        path = self.create()
        self.upload(path)
        job = next(iter(self.state.jobs.items.values()))
        job['file'].seek(0)
        job['file'].write(b'altered-source')
        with self.command('success') as command:
            self.request(path + '/start', 'POST', {}, self.token)
            self.wait(lambda: job['phase'] == 'error')
            command.assert_not_called()
        self.assertEqual(job['error']['code'], 'INPUT_HASH')
        self.clean()

    def test_cancelling_keeps_the_slot_reserved_until_runner_returns(self):
        path = self.create()
        self.upload(path)
        from vocalsheet_audio.process import Runner
        real = Runner(self.root)
        started, stopped, release = threading.Event(), threading.Event(), threading.Event()
        def run(*args, **kwargs):
            callback = kwargs['progress']
            def progress(event):
                if event.get('child'):
                    started.set()
                callback(event)
            kwargs['progress'] = progress
            try:
                return real.run(*args, **kwargs)
            finally:
                stopped.set()
                release.wait(8)
        self.state.jobs.runner = type('Fixture', (), {'run': staticmethod(run)})()
        try:
            with self.command('cancel'):
                self.request(path + '/start', 'POST', {}, self.token)
                self.assertTrue(started.wait(5))
                self.assertEqual(self.request(path, 'DELETE', {}, self.token)[2]['phase'], 'cancelling')
                self.assertTrue(stopped.wait(5))
                self.assertEqual(self.request('/v1/jobs', 'POST', {'size': 1, 'format': 'wav', 'sha256': 'a' * 64}, self.token)[0], 409)
                self.assertTrue(list((self.root / 'browser-runs').iterdir()))
        finally:
            release.set()
        self.clean()
        self.assertEqual(self.request(path, token=self.token)[0], 404)

    def test_service_processing_clock_timeout_stops_worker_and_retains_error_only(self):
        path = self.create()
        self.upload(path)
        with self.command('cancel'):
            self.request(path + '/start', 'POST', {}, self.token)
            self.wait(lambda: next(iter(self.state.jobs.items.values()))['phase'] == 'separate')
            self.now += 1800
            for link in self.state.links.values():
                link['lease'] = self.now + LEASE_SECONDS
            self.request(path, token=self.token)
            self.wait(lambda: self.state.jobs.active is None)
        self.assertEqual(self.request(path, token=self.token)[2]['error']['code'], 'TIMEOUT')
        self.clean()

    def test_missing_model_never_downloads_or_launches_a_worker(self):
        path = self.create()
        self.upload(path)
        self.install.stop()
        with self.command('success') as command, patch('urllib.request.build_opener') as network:
            self.request(path + '/start', 'POST', {}, self.token)
            self.wait(lambda: self.state.jobs.active is None)
            command.assert_not_called()
            network.assert_not_called()
        self.assertEqual(self.request(path, token=self.token)[2]['error']['code'], 'CONSENT')
        self.clean()

    def test_disk_write_failure_leaves_no_received_bytes_and_is_cleanable(self):
        import http.client
        path = self.create()
        job = next(iter(self.state.jobs.items.values()))
        with patch.object(job['file'], 'write', side_effect=OSError('simulated disk full')):
            with self.assertRaises(http.client.RemoteDisconnected):
                self.request(path + '/chunks/0', 'PUT', b'fixture-source', self.token)
        self.assertEqual(job['received'], 0)
        self.request(path, 'DELETE', {}, self.token)
        self.clean()
