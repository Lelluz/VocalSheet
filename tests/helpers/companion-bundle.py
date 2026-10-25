"""Harness esterno: avvia il vero bundle, senza automatizzare approvazione o chiusura Tk."""

import http.client
import argparse
import json
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time

import psutil

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'companion/audio'))
from vocalsheet_audio.catalog import load_catalog, verified_model
from vocalsheet_audio import VERSION
from vocalsheet_audio.process import child_environment


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('bundle', type=Path)
    parser.add_argument('runtime', type=Path)
    parser.add_argument('--work-root', type=Path)
    parser.add_argument('--legacy', action='store_true', help='Solo collaudo esplicito del bundle storico 0.3.0')
    args = parser.parse_args()
    bundle, runtime = args.bundle.resolve(), args.runtime.resolve()
    model = load_catalog()['models']['mdx-karaoke']
    cached = runtime / 'models/mdx-karaoke'
    if not verified_model(cached, model):
        raise ValueError('Cache MDX mancante/corrotta: nessun download.')
    with socket.socket() as probe:
        probe.settimeout(1)
        if probe.connect_ex(('127.0.0.1', 47831)) == 0:
            raise RuntimeError('Porta 47831 occupata: non adotto o termino altri servizi.')
    with tempfile.TemporaryDirectory(prefix='vocalsheet-native-bundle-') as temporary:
        root = Path(temporary)
        if args.work_root:
            root = args.work_root.resolve()
            if not root.is_relative_to(Path(tempfile.gettempdir()).resolve()) or root.is_symlink() or root.is_junction():
                raise ValueError('Root di test non temporanea.')
            root.mkdir(parents=True, exist_ok=True)
        target = root / 'runtime/models/mdx-karaoke'
        target.mkdir(parents=True, exist_ok=True)
        for asset in model['files']:
            shutil.copyfile(cached / asset['name'], target / asset['name'])
        if not verified_model(target, model):
            raise ValueError('Copia MDX non integra.')
        profile = root / 'profile'
        profile.mkdir(exist_ok=True)
        process = subprocess.Popen([str(bundle / 'VocalSheet Audio.exe'), '--root', str(root / 'runtime')],
                                   cwd=profile, env=child_environment(profile), stdin=subprocess.DEVNULL,
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        observed_workers = set()
        observing = threading.Event()

        def observe_workers():
            while not observing.is_set():
                try:
                    for child in psutil.Process(process.pid).children(recursive=True):
                        try:
                            if '--worker' in child.cmdline():
                                observed_workers.add(child.pid)
                        except psutil.NoSuchProcess:
                            pass
                except psutil.NoSuchProcess:
                    return
                observing.wait(0.1)

        observer = threading.Thread(target=observe_workers, daemon=True)
        observer.start()
        try:
            deadline = time.monotonic() + 20
            while True:
                if process.poll() is not None or time.monotonic() > deadline:
                    raise RuntimeError('Avvio nativo del bundle non riuscito.')
                owner = psutil.Process(process.pid)
                listeners = [connection for child in [owner, *owner.children(recursive=True)]
                             for connection in child.net_connections(kind='inet') if connection.status == psutil.CONN_LISTEN]
                if any(connection.laddr.ip == '127.0.0.1' and connection.laddr.port == 47831 for connection in listeners):
                    connection = http.client.HTTPConnection('127.0.0.1', 47831, timeout=2)
                    try:
                        connection.request('GET', '/v1/info', headers={'Origin': 'http://127.0.0.1:5173'})
                        response = connection.getresponse()
                        info = json.loads(response.read())
                        expected = '0.3.0' if args.legacy else VERSION
                        durable = 'durable-mdx-v1' in info.get('capabilities', [])
                        if response.status == 200 and info.get('windowReady') and info.get('version') == expected and info.get('protocol') == 1 and durable != args.legacy:
                            break
                    finally:
                        connection.close()
                time.sleep(0.1)
            print(json.dumps({'ready': True}), flush=True)
            for line in sys.stdin:
                command = json.loads(line)
                if command['operation'] != 'snapshot':
                    raise ValueError('Solo snapshot del filesystem temporaneo, nessun comando Tk.')
                owner = psutil.Process(process.pid)
                print(json.dumps({'temporaryFiles': sum(1 for folder in ('runs', 'browser-runs')
                      for path in (root / 'runtime' / folder).rglob('*') if path.is_file()),
                      'pendingResults': sum(1 for path in (root / 'runtime/deliveries').glob('*/result.mp3') if path.is_file()),
                      'workerProcesses': len(owner.children(recursive=True)),
                      'inferenceWorkersObserved': len(observed_workers)}), flush=True)
            # Il test richiede la vera chiusura nativa, non equivale a terminate().
            if process.wait(timeout=30) != 0:
                raise RuntimeError('Chiusura nativa non riuscita.')
        finally:
            observing.set()
            observer.join(timeout=2)
            if process.poll() is None:
                owned = psutil.Process(process.pid)
                children = owned.children(recursive=True)
                for child in reversed(children):
                    try:
                        child.kill()
                    except psutil.NoSuchProcess:
                        pass
                process.kill()
                process.wait()
                psutil.wait_procs(children, timeout=10)


if __name__ == '__main__':
    main()
