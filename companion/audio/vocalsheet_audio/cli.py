"""Servizio con approvazione nativa; laboratorio solo su comando esplicito."""

import argparse
import json
from pathlib import Path
import platform
import sys

from . import VERSION
from .catalog import AudioError, install_model, load_catalog, private_root
from .process import Runner


def main():
    parser = argparse.ArgumentParser(description='VocalSheet Audio — laboratorio e collegamento locale')
    parser.add_argument('--root', type=Path, help='Directory dedicata di prova; mai DB o media di VocalSheet')
    sub = parser.add_subparsers(dest='command')
    sub.add_parser('info')
    sub.add_parser('serve', help='Collegamento browser e lavori MDX con approvazione locale')
    sub.add_parser('lab', help='Laboratorio separato su file locali (limite sperimentale dieci minuti)')
    install = sub.add_parser('install-model')
    install.add_argument('--model', required=True, choices=('mdx-karaoke', 'bs-roformer'))
    install.add_argument('--consent', action='store_true', help='Consenso esplicito al download del candidato')
    separate = sub.add_parser('separate')
    separate.add_argument('input', type=Path)
    separate.add_argument('output', type=Path)
    separate.add_argument('--model', required=True, choices=('mdx-karaoke', 'bs-roformer'))
    separate.add_argument('--report', type=Path)
    args = parser.parse_args()
    try:
        if args.command in (None, 'serve'):
            from .service_window import open_service_window
            return open_service_window(args.root)
        if args.command == 'lab':
            from .desktop import open_window
            return open_window(args.root or private_root())
        if args.command == 'info':
            catalog = load_catalog()
            print(json.dumps({'component': 'vocalsheet-audio-probe', 'version': VERSION,
                              'platform': platform.system(), 'architecture': platform.machine(),
                              'python': platform.python_version(), 'frozen': getattr(sys, 'frozen', False),
                              'device': 'CPU', 'protocol': 1, 'defaultCommand': 'serve', 'releaseReady': False,
                              'models': {key: {'label': value['label'], 'downloadBytes': sum(a['size'] for a in value['files']),
                                              'licenseStatus': value['licenseStatus']} for key, value in catalog['models'].items()}}, indent=2))
            return 0
        root = args.root or private_root()
        root.mkdir(parents=True, exist_ok=True)
        if args.command == 'install-model':
            install_model(root, args.model, consent=args.consent,
                          progress=lambda e: print(json.dumps(e), flush=True))
            print('Modello verificato e installato.')
        else:
            if args.report and (args.report.exists() or args.report.resolve() in (args.input.resolve(), args.output.resolve())):
                raise AudioError('REPORT', 'Scegli un nuovo file JSON per il report.')
            result = Runner(root).run(args.input, args.output, args.model,
                                      progress=lambda e: print(json.dumps(e, ensure_ascii=False), flush=True))
            if args.report:
                with args.report.open('x', encoding='utf-8') as report:
                    json.dump(result, report, indent=2, ensure_ascii=False)
            print('Base generata sul computer. Il brano VocalSheet non è stato modificato.')
        return 0
    except (AudioError, OSError) as error:
        print(f'{getattr(error, "code", "IO")}: {error}', file=sys.stderr)
        return 1
