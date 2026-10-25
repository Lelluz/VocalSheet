"""HTTP reale e finestra Tk; byte sintetici, nessuna inferenza o dato personale."""

import gc
import hashlib
import http.client
import json
import os
import socket
import threading
import tkinter as tk
import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch

from vocalsheet_audio.service import (CHUNK, HOST, LEASE_SECONDS, LINK_SECONDS, MAX_FILE, ORIGINS,
                                      PAIR_SECONDS, PORT, TRANSFER_SECONDS, LocalServer, ServiceState)
from vocalsheet_audio.service_window import open_service_window

ORIGIN = 'http://127.0.0.1:5173'


def widgets(parent):
    for widget in parent.winfo_children():
        yield widget
        yield from widgets(widget)


class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.now = 1000
        self.state = ServiceState(clock=lambda: self.now)
        self.state.ready = True
        self.server = LocalServer(self.state)
        self.task = threading.Thread(target=self.server.serve_forever, kwargs={'poll_interval': 0.01})
        self.task.start()

    def tearDown(self):
        self.state.close()
        self.server.shutdown()
        self.server.server_close()
        self.task.join()

    def request(self, path, method='GET', body=None, token=None, origin=ORIGIN, headers=None):
        request_headers = {'Host': HOST}
        if origin is not None:
            request_headers['Origin'] = origin
        if token:
            request_headers['Authorization'] = 'Bearer ' + token
        if body is not None:
            request_headers['Content-Type'] = 'application/octet-stream' if isinstance(body, bytes) else 'application/json'
            if not isinstance(body, bytes):
                body = json.dumps(body)
        request_headers.update(headers or {})
        connection = http.client.HTTPConnection('127.0.0.1', PORT, timeout=7)
        try:
            connection.request(method, path, body=body, headers=request_headers)
            with connection.getresponse() as response:
                data = response.read()
                return response.status, dict(response.getheaders()), json.loads(data) if response.getheader('Content-Type') == 'application/json' else data
        finally:
            connection.close()

    def pair(self, origin=ORIGIN):
        status, _, pair = self.request('/v1/pairings', 'POST', {}, origin=origin)
        self.assertEqual(status, 201)
        return pair

    def claim(self, pair, origin=ORIGIN):
        return self.request(f'/v1/pairings/{pair["id"]}/claim', 'POST', {}, origin=origin,
                            headers={'Authorization': 'Pair ' + pair['secret']})

    def link(self, origin=ORIGIN):
        pair = self.pair(origin)
        self.state.decide(pair['id'], True)
        status, _, linked = self.claim(pair, origin)
        self.assertEqual(status, 200)
        return linked

    def transfer(self, token, size):
        status, _, transfer = self.request('/v1/transfers', 'POST', {'size': size}, token)
        self.assertEqual(status, 201)
        return '/v1/transfers/' + transfer['id']

    def test_identification_host_origin_cookie_and_preflight(self):
        for origin in ORIGINS:
            status, headers, info = self.request('/v1/info', origin=origin)
            self.assertEqual((status, info['protocol'], info['capabilities']), (200, 1, ['file-echo', 'mdx-jobs', 'durable-mdx-v1']))
            self.assertEqual(headers['Access-Control-Allow-Origin'], origin)
            self.assertNotIn('Access-Control-Allow-Credentials', headers)
        for origin in (None, 'null', 'https://evil.test', 'http://localhost:5173', ORIGIN + '/', ORIGIN + '.evil.test'):
            status, headers, _ = self.request('/v1/info', origin=origin)
            self.assertEqual(status, 403)
            self.assertNotIn('Access-Control-Allow-Origin', headers)
        for host in ('localhost:47831', 'evil.test', '127.0.0.1', HOST + '.evil.test'):
            self.assertEqual(self.request('/v1/info', headers={'Host': host})[0], 403)
        self.assertEqual(self.request('/v1/info', headers={'Cookie': 'app=not-forwarded'})[0], 403)
        status, headers, _ = self.request('/v1/transfers', 'OPTIONS', headers={
            'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'authorization, content-type, range'})
        self.assertEqual(status, 204)
        self.assertEqual(headers['Access-Control-Max-Age'], '0')
        self.assertEqual(self.request('/v1/transfers', 'OPTIONS', headers={
            'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'x-csrf-token'})[0], 403)
        self.assertEqual(self.request('/v1/info?token=secret')[0], 404)

    def test_native_approval_one_time_claim_secret_and_origin_binding(self):
        pair = self.pair()
        self.assertEqual(self.claim(pair)[2], {'status': 'pending'})
        self.assertEqual(self.request(f'/v1/pairings/{pair["id"]}/approve', 'POST', {})[0], 401)
        self.assertEqual(self.claim({**pair, 'secret': 'a' * 43})[0], 401)
        self.assertEqual(self.claim(pair, 'http://127.0.0.1:3000')[0], 401)
        self.state.decide(pair['id'], True)
        linked = self.claim(pair)[2]
        self.assertEqual(linked['status'], 'linked')
        self.assertEqual(self.claim(pair)[0], 401)
        self.assertEqual(self.request('/v1/link/heartbeat', 'POST', {}, linked['token'], origin='http://127.0.0.1:3000')[0], 401)
        self.assertEqual(self.request('/v1/link/heartbeat', 'POST', {}, linked['token'])[0], 200)
        self.assertNotIn(linked['token'], repr(self.state.links))
        self.assertNotIn(pair['secret'], repr(self.state.pairings))

    def test_model_status_is_read_only_and_blocks_unprepared_jobs_before_allocation(self):
        from vocalsheet_audio.model_setup import ModelSetup
        with tempfile.TemporaryDirectory() as temporary:
            setup = ModelSetup(Path(temporary))
            self.state.model_setup = setup
            setup.check()
            setup.thread.join(5)
            info = self.request('/v1/info')[2]
            self.assertIn('model-status-v1', info['capabilities'])
            self.assertEqual(info['model']['status'], 'missing')
            self.assertNotIn(temporary, repr(info))
            token = self.link()['token']
            self.assertEqual(self.request('/v1/link/heartbeat', 'POST', {}, token)[2]['model']['status'], 'missing')
            for path, data in [('/v1/jobs', {'size': 1, 'format': 'wav', 'sha256': 'a' * 64}),
                               ('/v1/durable-jobs', {'size': 1, 'format': 'wav', 'sha256': 'a' * 64, 'delegation': {}})]:
                status, _, value = self.request(path, 'POST', data, token)
                self.assertEqual(status, 409)
                self.assertEqual(value['error']['code'], 'MODEL_NOT_READY')
            self.assertEqual(self.state.jobs.items, {})
            self.assertEqual(list(Path(temporary).iterdir()), [])

    def test_rejection_cancellation_expiry_and_window_not_ready(self):
        self.state.ready = False
        self.assertEqual(self.request('/v1/pairings', 'POST', {})[0], 503)
        self.state.ready = True
        pair = self.pair()
        self.state.decide(pair['id'], False)
        self.assertEqual(self.claim(pair)[0], 401)
        pair = self.pair()
        self.assertEqual(self.request('/v1/pairings/' + pair['id'], 'DELETE', {},
                        headers={'Authorization': 'Pair ' + pair['secret']})[0], 200)
        self.assertEqual(self.claim(pair)[0], 401)
        pair = self.pair()
        self.state.decide(pair['id'], True)
        self.now += PAIR_SECONDS
        self.assertEqual(self.claim(pair)[0], 401)
        self.assertEqual(self.state.links, {})

    def test_bounded_bidirectional_transfer_duplicates_ranges_and_cleanup(self):
        token = self.link()['token']
        content = bytes(range(256)) * 300
        path = self.transfer(token, len(content))
        self.assertEqual(self.request(path + '/complete', 'POST', {}, token)[0], 409)
        self.assertEqual(self.request(path + '/chunks/1', 'PUT', content[CHUNK:], token)[0], 409)
        self.assertEqual(self.request(path + '/chunks/0', 'PUT', content[:CHUNK], token)[0], 200)
        self.assertEqual(self.request(path + '/chunks/0', 'PUT', content[:CHUNK], token)[0], 200)
        self.assertEqual(self.request(path + '/chunks/0', 'PUT', b'X' * CHUNK, token)[0], 409)
        self.assertEqual(self.request(path + '/chunks/1', 'PUT', content[CHUNK:], token)[0], 200)
        self.assertEqual(self.request(path + '/complete', 'POST', {}, token)[2], {
            'size': len(content), 'sha256': hashlib.sha256(content).hexdigest()})
        self.assertEqual(self.request(path, token=token)[0], 416)
        for value in ('bytes=0-', 'bytes=0-1,4-5', f'bytes=0-{CHUNK}', f'bytes=0-{len(content)}'):
            self.assertEqual(self.request(path, token=token, headers={'Range': value})[0], 416)
        returned = bytearray()
        for start in range(0, len(content), CHUNK):
            end = min(start + CHUNK, len(content)) - 1
            status, headers, block = self.request(path, token=token, headers={'Range': f'bytes={start}-{end}'})
            self.assertEqual(status, 206)
            self.assertEqual(headers['Content-Range'], f'bytes {start}-{end}/{len(content)}')
            returned.extend(block)
        self.assertEqual(returned, content)
        file = next(iter(self.state.links.values()))['transfer']['file']
        self.assertEqual(self.request(path, 'DELETE', {}, token)[0], 200)
        self.assertTrue(file.closed)
        self.assertEqual(self.request(path, token=token, headers={'Range': 'bytes=0-1'})[0], 404)

    def test_isolation_native_and_browser_revocation_and_lease(self):
        a, b = self.link(), self.link()
        path = self.transfer(a['token'], 3)
        self.assertEqual(self.request(path + '/chunks/0', 'PUT', b'abc', b['token'])[0], 404)
        file = self.state.links[a['id']]['transfer']['file']
        self.state.revoke(a['id'])
        self.assertTrue(file.closed)
        self.assertEqual(self.request('/v1/link/heartbeat', 'POST', {}, a['token'])[0], 401)
        self.assertEqual(self.request('/v1/link', 'DELETE', {}, b['token'])[0], 200)
        c = self.link()
        self.now += LEASE_SECONDS - 1
        self.assertEqual(self.request('/v1/link/heartbeat', 'POST', {}, c['token'])[0], 200)
        self.now += LEASE_SECONDS
        self.assertEqual(self.request('/v1/link/heartbeat', 'POST', {}, c['token'])[0], 401)
        self.assertEqual(self.state.links, {})

    def test_absolute_deadlines_transfer_retention_and_shutdown(self):
        linked = self.link()
        self.transfer(linked['token'], 3)
        file = self.state.links[linked['id']]['transfer']['file']
        for _ in range(TRANSFER_SECONDS // 30):
            self.now += 30
            self.request('/v1/link/heartbeat', 'POST', {}, linked['token'])
        self.assertTrue(file.closed)
        self.assertIsNone(self.state.links[linked['id']]['transfer'])
        for _ in range((LINK_SECONDS - TRANSFER_SECONDS) // 30):
            self.now += 30
            self.request('/v1/link/heartbeat', 'POST', {}, linked['token'])
        self.assertEqual(self.state.links, {})
        linked = self.link()
        self.transfer(linked['token'], 3)
        file = self.state.links[linked['id']]['transfer']['file']
        self.state.close()
        self.assertTrue(file.closed)
        self.assertEqual(self.state.links, {})

    def test_file_and_request_limits_and_no_second_transfer(self):
        token = self.link()['token']
        for size in (0, MAX_FILE + 1, -1, True, '3'):
            self.assertEqual(self.request('/v1/transfers', 'POST', {'size': size}, token)[0], 413)
        self.assertEqual(self.request('/v1/transfers', 'POST', {'size': 3, 'path': 'private'}, token)[0], 400)
        path = self.transfer(token, MAX_FILE)
        self.assertEqual(self.request('/v1/transfers', 'POST', {'size': 3}, token)[0], 409)
        # Il server rifiuta già la lunghezza dichiarata, prima di ricevere il corpo.
        # Inviare comunque byte dopo il rifiuto può produrre un reset TCP Windows.
        self.assertEqual(self.request(path + '/chunks/0', 'PUT', b'', token,
                        headers={'Content-Length': str(CHUNK + 1)})[0], 413)
        self.assertEqual(self.request(path + '/chunks/0', 'PUT', b'x', token)[0], 409)
        self.assertEqual(self.request(path + '/chunks/0', 'PUT', b'x', token, headers={'Content-Type': 'text/plain'})[0], 415)

    def test_repeated_attempts_bounded_links_and_occupied_port(self):
        for _ in range(4):
            self.pair()
        self.assertEqual(self.request('/v1/pairings', 'POST', {})[0], 409)
        self.assertEqual(self.request('/v1/pairings', 'POST', {})[0], 429)
        self.assertLessEqual(len(self.state.pairings), 4)
        for _ in range(10):
            self.assertEqual(self.request('/v1/link/heartbeat', 'POST', {}, 'a' * 43)[0], 401)
        self.assertEqual(self.request('/v1/link/heartbeat', 'POST', {}, 'a' * 43)[0], 429)
        self.assertLessEqual(len(self.state.rates), 10)
        with self.assertRaises(OSError):
            LocalServer(ServiceState())

    def test_truncated_body_and_slow_headers_do_not_block_revocation(self):
        linked = self.link()
        path = self.transfer(linked['token'], 3)
        with socket.create_connection(('127.0.0.1', PORT)) as client:
            client.sendall((f'PUT {path}/chunks/0 HTTP/1.1\r\nHost: {HOST}\r\nOrigin: {ORIGIN}\r\n'
                            f'Authorization: Bearer {linked["token"]}\r\nContent-Type: application/octet-stream\r\n'
                            'Content-Length: 3\r\n\r\na').encode())
            client.shutdown(socket.SHUT_WR)
            self.assertIn(b'400', client.recv(4096))
        with socket.create_connection(('127.0.0.1', PORT)) as slow:
            slow.settimeout(7)
            slow.sendall(b'GET /v1/info HTTP/1.1\r\nHost: ')
            self.assertEqual(self.request('/v1/link', 'DELETE', {}, linked['token'])[0], 200)
            self.assertEqual(slow.recv(4096), b'')


@unittest.skipUnless(os.name == 'nt', 'Finestra Windows')
class ServiceWindowTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()

    def tearDown(self):
        gc.collect()
        self.temporary.cleanup()

    def test_occupied_port_shows_error_without_opening_another_listener(self):
        owner = LocalServer(ServiceState())
        window = tk.Tk()
        window.withdraw()
        try:
            with patch('tkinter.Tk', return_value=window), patch('tkinter.messagebox.showerror') as error:
                self.assertEqual(open_service_window(), 1)
                error.assert_called_once()
                self.assertIn(HOST, error.call_args.args[1])
        finally:
            owner.server_close()

    def test_real_tk_buttons_approve_reject_revoke_and_close(self):
        state = ServiceState(root=Path(self.temporary.name))
        window = tk.Tk()
        window.withdraw()
        errors = []
        pairs = []

        def step_one():
            try:
                with state.lock:
                    pairs.append(state.pair(ORIGIN))
                    pairs.append(state.pair(ORIGIN))
                window.after(300, step_two)
            except Exception as error:
                errors.append(error); window.destroy()

        def step_two():
            try:
                buttons = {w.cget('text'): w for w in widgets(window) if w.winfo_class() == 'TButton'}
                buttons['Approva ' + pairs[0]['code']].invoke()
                buttons['Rifiuta ' + pairs[1]['code']].invoke()
                self.assertNotIn(pairs[1]['id'], state.pairings)
                with state.lock:
                    linked = state.claim(pairs[0]['id'], ORIGIN, pairs[0]['secret'])
                window.after(300, lambda: step_three(linked))
            except Exception as error:
                errors.append(error); window.destroy()

        def step_three(linked):
            try:
                button = next(w for w in widgets(window) if w.winfo_class() == 'TButton' and w.cget('text') == 'Revoca ' + linked['id'][:6])
                button.invoke()
                self.assertEqual(state.links, {})
            except Exception as error:
                errors.append(error)
            finally:
                window.tk.call(window.protocol('WM_DELETE_WINDOW'))

        with patch('tkinter.Tk', return_value=window), patch('vocalsheet_audio.service_window.ServiceState', return_value=state):
            window.after(100, step_one)
            self.assertEqual(open_service_window(), 0)
        self.assertFalse(state.ready)
        if errors:
            raise errors[0]

    def test_model_installation_uses_the_main_window_and_requires_native_consent(self):
        state = ServiceState(root=Path(self.temporary.name))
        window = tk.Tk()
        window.withdraw()
        errors = []
        def step():
            try:
                setup = state.model_setup
                if setup.snapshot()['status'] == 'checking':
                    window.after(50, step)
                    return
                buttons = {w.cget('text'): w for w in widgets(window) if w.winfo_class() == 'TButton'}
                self.assertEqual(setup.snapshot()['status'], 'missing')
                with patch('tkinter.messagebox.askokcancel', return_value=False), patch('vocalsheet_audio.model_setup.install_model') as install:
                    buttons['Installa modello'].invoke()
                    install.assert_not_called()
                with patch('tkinter.messagebox.askokcancel', return_value=True), patch('vocalsheet_audio.model_setup.install_model') as install, patch('vocalsheet_audio.model_setup.verified_model', return_value=True):
                    buttons['Installa modello'].invoke()
                    setup.thread.join(5)
                    install.assert_called_once()
                    self.assertTrue(install.call_args.kwargs['consent'])
                    self.assertEqual(setup.snapshot()['status'], 'ready')
                self.assertTrue(state.ready, 'Setup must not replace or stop the pairing service')
            except Exception as error:
                errors.append(error)
            finally:
                if state.model_setup.snapshot()['status'] != 'checking':
                    window.tk.call(window.protocol('WM_DELETE_WINDOW'))
        with patch('tkinter.Tk', return_value=window), patch('vocalsheet_audio.service_window.ServiceState', return_value=state):
            window.after(300, step)
            self.assertEqual(open_service_window(), 0)
        if errors:
            raise errors[0]


if __name__ == '__main__':
    unittest.main()
