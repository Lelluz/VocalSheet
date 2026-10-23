"""Consegna autonoma con backend simulato e DPAPI Windows reale; nessun modello scaricato."""

import hashlib
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from vocalsheet_audio.delivery import Backend, Delivery, Revoked, crypt
from vocalsheet_audio.service import ServiceState


class DeliveryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.now = 1000
        self.state = ServiceState(clock=lambda: self.now, root=self.root)
        self.state.ready = True
        self.jobs = self.state.jobs
        self.jobs.delivery = Delivery(self.jobs)
        self.content = b'synthetic-input'
        self.hash = hashlib.sha256(self.content).hexdigest()
        self.key = 'a' * 8 + '-aaaa-aaaa-aaaa-' + 'a' * 12
        self.token = 's' * 43
        self.remote = {'state': 'transfer', 'source': {'hash': self.hash, 'size': len(self.content)}, 'received': 0}
        self.blocks = bytearray()
        self.outage = False
        self.lose_accept = True
        self.lose_chunk = True
        self.lose_complete = True
        self.calls = []
        self.patch = patch.object(Backend, 'request', autospec=True, side_effect=self.request)
        self.patch.start()

    def tearDown(self):
        self.state.close()
        self.patch.stop()
        self.temp.cleanup()

    def request(self, backend, suffix='', data=None, method=None):
        self.calls.append(suffix)
        if self.outage:
            raise OSError('Backend assente (fixture)')
        if self.remote['state'] == 'cancelled':
            raise Revoked()
        if suffix == '/accept':
            previous = self.remote.get('claim')
            if previous and previous != data['claim']:
                raise Revoked()
            self.remote.update(state='accepted', claim=data['claim'])
            if self.lose_accept:
                self.lose_accept = False
                raise OSError('Risposta persa dopo accettazione')
        elif suffix == '/status':
            self.remote['state'] = 'processing' if data['phase'] in {'copy', 'prepare', 'separate', 'convert'} else data['phase']
        elif suffix == '/result':
            self.remote['state'] = 'receiving'
        elif suffix.startswith('/chunks/'):
            self.blocks.extend(data)
            self.remote.update(received=len(self.blocks), lastHash=hashlib.sha256(data).hexdigest(), chunkHash=hashlib.sha256(data).hexdigest())
            if self.lose_chunk:
                self.lose_chunk = False
                raise OSError('Risposta persa dopo blocco')
        elif suffix == '/complete':
            self.remote['state'] = 'ready'
            if self.lose_complete:
                self.lose_complete = False
                raise OSError('Risposta persa dopo finalizzazione')
        return dict(self.remote)

    def create(self):
        deadline = int(time.time() * 1000)
        owner = 'paired-browser'
        self.state.links[owner] = {'origin': 'http://127.0.0.1:5173', 'lease': self.now + 45, 'deadline': self.now + 3600, 'transfer': None}
        value = self.jobs.durable_create(owner, {'size': len(self.content), 'format': 'wav', 'sha256': self.hash,
            'delegation': {'id': self.key, 'token': self.token, 'expires': deadline + 86400000, 'acceptUntil': deadline + 300000}}, 'http://127.0.0.1:5173')
        job = self.jobs.items[value['id']]
        self.jobs.chunk(job, 0, self.content)
        return job

    def wait(self, condition, timeout=10):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if condition():
                return
            time.sleep(.02)
        self.fail('Condizione non osservata')

    def runner(self, gate=None):
        parent = self

        class Runner:
            count = 0

            def run(self, source, output, model, **kwargs):
                self.count += 1
                if gate:
                    while not gate.wait(.02):
                        if kwargs['cancel'].is_set():
                            raise Revoked()
                value = (bytes([255, 251, 208, 0]) + bytes(831)) * 100
                output.write_bytes(value)
                parent.expected = value
                return {'result': {'size': len(value), 'hash': hashlib.sha256(value).hexdigest(), 'duration': 1, 'channels': 2, 'sampleRate': 44100}}

        return Runner()

    def test_acceptance_response_loss_and_browser_lease_never_duplicate_or_cancel_inference(self):
        gate = threading.Event()
        self.jobs.runner = self.runner(gate)
        job = self.create()
        self.jobs.start(job)
        self.wait(lambda: self.remote['state'] == 'accepted' and self.jobs.runner.count == 1)
        self.jobs.start(job)  # Repeated start after a lost response is harmless.
        self.now += 100  # No browser requests, well beyond the former 45 second lease.
        with self.state.lock:
            self.state.sweep()
        self.assertFalse(self.state.links)
        self.assertFalse(job['cancel'].is_set())
        manifest = (self.root / 'deliveries' / self.key / 'manifest.json').read_bytes()
        self.assertNotIn(self.token.encode(), manifest)
        self.assertNotIn(self.token.encode(), (self.root / 'deliveries' / self.key / 'delegate.bin').read_bytes())
        gate.set()
        self.wait(lambda: self.remote['state'] == 'ready')
        self.wait(lambda: not (self.root / 'deliveries' / self.key).exists())
        self.assertEqual(self.jobs.runner.count, 1)
        self.assertEqual(self.blocks, self.expected, 'Offset reconciliation must never append a lost block twice')
        self.assertEqual(self.calls.count('/complete'), 1)

    def test_complete_result_recovers_after_backend_outage_and_supervisor_restart_without_inference(self):
        self.lose_accept = False
        gate = threading.Event()
        self.jobs.runner = self.runner(gate)
        job = self.create()
        self.jobs.start(job)
        self.wait(lambda: self.jobs.runner.count == 1)
        self.outage = True
        gate.set()
        self.wait(lambda: not job['running'])
        self.assertTrue((self.root / 'deliveries' / self.key / 'result.mp3').is_file())
        self.jobs.delivery.close()
        self.outage = False
        recovered = Delivery(self.jobs)
        self.jobs.delivery = recovered
        recovered.recover()
        self.wait(lambda: self.remote['state'] == 'ready')
        self.wait(lambda: not (self.root / 'deliveries' / self.key).exists())
        self.assertEqual(self.jobs.runner.count, 1)
        self.assertEqual(self.blocks, self.expected)

    def test_revoked_delegation_does_not_start_inference_and_interrupted_manifest_is_not_a_checkpoint(self):
        self.jobs.runner = self.runner()
        job = self.create()
        self.remote['state'] = 'cancelled'
        self.jobs.start(job)
        self.wait(lambda: not job['running'])
        self.assertEqual(self.jobs.runner.count, 0)
        self.assertFalse((self.root / 'deliveries' / self.key).exists())

    def test_revocation_during_inference_stops_the_runner_without_a_browser_heartbeat(self):
        self.lose_accept = False
        self.jobs.runner = self.runner(threading.Event())
        job = self.create()
        self.jobs.start(job)
        self.wait(lambda: self.jobs.runner.count == 1)
        self.remote['state'] = 'cancelled'
        self.wait(lambda: not job['running'])
        self.assertTrue(job['cancel'].is_set())
        self.assertFalse((self.root / 'deliveries' / self.key).exists())
        self.assertEqual(self.blocks, b'')

    def test_restart_marks_an_incomplete_inference_interrupted_without_running_the_model(self):
        self.jobs.runner = self.runner()
        job = self.create()
        self.jobs.delivery.record(job, 'processing')
        recovered = Delivery(self.jobs)
        self.jobs.delivery = recovered
        recovered.recover()
        self.wait(lambda: self.remote['state'] == 'interrupted')
        self.wait(lambda: not (self.root / 'deliveries' / self.key).exists())
        self.assertEqual(self.jobs.runner.count, 0)

    def test_dpapi_roundtrip_and_exact_destinations(self):
        self.patch.stop()
        encrypted = crypt(self.token.encode())
        self.assertNotIn(self.token.encode(), encrypted)
        self.assertEqual(crypt(encrypted, decrypt=True), self.token.encode())
        for origin in ('http://localhost:5173', 'http://127.0.0.1:5173.evil.test', 'https://127.0.0.1:5173', 'http://127.0.0.1:5173/path', 'http://10.0.0.1:5173'):
            with self.assertRaises(Exception):
                Backend(origin, self.key, self.token)
        with patch('vocalsheet_audio.delivery.http.client.HTTPConnection') as connection:
            response = connection.return_value.getresponse.return_value
            response.status = 302
            response.read.return_value = b'{}'
            with self.assertRaises(OSError):
                Backend('http://127.0.0.1:5173', self.key, self.token).request()
            self.assertEqual(connection.call_count, 1, 'Redirects must never open another destination')


if __name__ == '__main__':
    unittest.main()
