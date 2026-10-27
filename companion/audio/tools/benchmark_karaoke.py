"""Misure seriali di ricerca, con manifest privato e report senza lyrics/percorsi."""

import argparse
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from vocalsheet_audio.process import WindowsJob, child_environment
from karaoke_catalog import sha256
from karaoke_alignment import summary, words

CHECKOUT = Path(__file__).resolve().parents[3]


def external_new(path):
    path = Path(path).resolve()
    if path.exists() or path.is_relative_to(CHECKOUT):
        raise ValueError('Scegli una directory nuova fuori dal checkout.')
    path.mkdir(parents=True)
    return path


def save(path, value):
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False) + '\n', encoding='utf-8')
    os.replace(temporary, path)


def measured_process(command, work, *, timeout=900, memory=8 * 1024 ** 3):
    import psutil
    work = Path(work)
    env = child_environment(work)
    env.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1',
               HF_HOME=str(work / 'hf'), XDG_CACHE_HOME=str(work / 'cache'))
    started = time.monotonic()
    peak_rss = peak_disk = samples = 0
    status = 'running'
    job = WindowsJob()
    process = None
    try:
        with (work / 'process.log').open('xb') as log:
            process = subprocess.Popen(command, cwd=work, env=env, stdin=subprocess.DEVNULL,
                                       stdout=log, stderr=log, creationflags=subprocess.CREATE_NO_WINDOW)
            job.attach(process)
            parent = psutil.Process(process.pid)
            while process.poll() is None:
                rss = 0
                try:
                    for child in [parent, *parent.children(recursive=True)]:
                        try:
                            rss += child.memory_info().rss
                        except psutil.Error:
                            pass
                except psutil.Error:
                    pass
                peak_rss = max(peak_rss, rss)
                peak_disk = max(peak_disk, sum(p.stat().st_size for p in work.rglob('*') if p.is_file()))
                samples += 1
                if time.monotonic() - started > timeout:
                    status = 'timeout'
                    break
                if rss > memory or peak_disk > 512 * 1024 ** 2 or (work / 'process.log').stat().st_size > 1024 ** 2:
                    status = 'budget'
                    break
                time.sleep(.05)
            if status == 'running':
                status = 'complete' if process.returncode == 0 else 'failed'
    finally:
        job.close()
        if process is not None:
            if process.poll() is None:
                process.kill()
            process.wait(timeout=15)
        peak_disk = max(peak_disk, sum(p.stat().st_size for p in work.rglob('*') if p.is_file()))
    if peak_disk > 512 * 1024 ** 2 or (work / 'process.log').stat().st_size > 1024 ** 2:
        status = 'budget'
    return {'state': status, 'wallSeconds': time.monotonic() - started,
            'peakRSSBytes': peak_rss, 'peakWorkBytes': peak_disk, 'samples': samples,
            'samplingSeconds': .05, 'timeoutSeconds': timeout}


def benchmark(args):
    output = external_new(args.output)
    manifest = json.loads(args.manifest.read_text(encoding='utf-8'))
    manifest_hash = sha256(args.manifest)
    # Validare riferimenti e testo prima di qualsiasi inferenza; mai passarli al worker.
    for case in manifest['cases']:
        with Path(case['lyrics']).open(encoding='utf-8', newline='') as source:
            original = words(source.read())
        summary(original, case.get('lineReferences', []), case.get('wordReferences', []),
                case.get('expectedAbsentWordIds', []))
    report = {'reportVersion': 1, 'purpose': 'karaoke-research-only', 'state': 'running',
              'platform': platform.platform(), 'python': platform.python_version(),
              'execution': 'serial', 'coldSystemCacheTested': False, 'packageTested': False,
              'productionQualityGateCalibrated': False, 'results': []}
    report['manifestHash'] = manifest_hash
    save(output / 'benchmark.json', report)
    for case_index, case in enumerate(manifest['cases']):
        audio, lyrics = Path(case['audio']), Path(case['lyrics'])
        if any(p.resolve().is_relative_to(CHECKOUT) for p in (audio, lyrics, args.models)):
            raise ValueError('Input e modelli devono restare fuori dal checkout.')
        models = (['ctc-' + case['language']] if 'ctc' in args.engines else []) + (['qwen'] if 'qwen' in args.engines else [])
        for model in models:
            for repeat in range(args.repeat):
                work = output / f'case-{case_index + 1:03d}-{model}-{repeat + 1}'
                work.mkdir()
                audio_hash, lyrics_hash = sha256(audio), sha256(lyrics)
                spec = {'models': str(args.models.resolve()), 'model': model,
                        'audio': str(audio.resolve()), 'lyrics': str(lyrics.resolve()),
                        'language': case['language'], 'residentRepeats': 2 if repeat == 0 else 1,
                        'audioHash': audio_hash, 'lyricsHash': lyrics_hash,
                        'attention': args.attention,
                        'output': str(work / 'result.json')}
                save(work / 'spec.json', spec)
                measure = measured_process([str(args.python.resolve()), '-I', str(Path(__file__).with_name('karaoke_alignment.py')),
                                            str(work / 'spec.json')], work, timeout=args.timeout)
                result = {'case': f'case-{case_index + 1:03d}', 'language': case['language'],
                          'evidence': case['evidence'], 'model': model, 'processRepetition': repeat + 1,
                          'inputHash': audio_hash, 'lyricsHash': lyrics_hash, 'measurement': measure}
                if sha256(audio) != audio_hash or sha256(lyrics) != lyrics_hash:
                    measure['state'] = 'input-changed'
                if sha256(args.manifest) != manifest_hash:
                    measure['state'] = 'manifest-changed'
                if measure['state'] == 'complete':
                    private = json.loads((work / 'result.json').read_text(encoding='utf-8'))
                    result.update({k: v for k, v in private.items() if k != 'results'})
                    result['repetitions'] = [{k: v for k, v in r.items() if k != 'aligned'} |
                                             {'quality': summary(r['aligned'], case.get('lineReferences', []),
                                                                 case.get('wordReferences', []),
                                                                 case.get('expectedAbsentWordIds', []))}
                                             for r in private['results']]
                report['results'].append(result)
                save(output / 'benchmark.json', report)
                print(result['case'], model, repeat + 1, measure['state'], round(measure['wallSeconds'], 2), flush=True)
    report['state'] = 'complete' if all(r['measurement']['state'] == 'complete' for r in report['results']) else 'failed'
    save(output / 'benchmark.json', report)
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--manifest', required=True, type=Path)
    parser.add_argument('--models', required=True, type=Path)
    parser.add_argument('--python', required=True, type=Path)
    parser.add_argument('--repeat', type=int, choices=range(1, 4), default=2)
    parser.add_argument('--engines', nargs='+', choices=('ctc', 'qwen'), default=['ctc', 'qwen'])
    parser.add_argument('--attention', choices=('sdpa', 'eager'), default='sdpa')
    parser.add_argument('--timeout', type=int, choices=range(1, 1801), default=900)
    args = parser.parse_args()
    try:
        result = benchmark(args)
    except KeyboardInterrupt:
        path = args.output / 'benchmark.json'
        if path.is_file():
            report = json.loads(path.read_text(encoding='utf-8'))
            report['state'] = 'interrupted'
            save(path, report)
        raise SystemExit(130)
    raise SystemExit(0 if result['state'] == 'complete' else 1)
