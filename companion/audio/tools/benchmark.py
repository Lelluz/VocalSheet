"""Corpus sintetico originale e prova facoltativa su un file autorizzato.

Nessun audio personale o percorso entra nel report. I segnali sintetici misurano
stereo/allineamento e regressioni, non rappresentano la qualità sul canto reale.
"""

import argparse
import json
import math
import os
from pathlib import Path
import platform
import sys
import time

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root))
import numpy as np
import psutil
import soundfile as sf
from vocalsheet_audio import VERSION
from vocalsheet_audio.catalog import AudioError, install_model, private_directory
from vocalsheet_audio.process import Runner
from vocalsheet_audio.worker import MAX_INPUT, MAX_SECONDS, TIMEOUT, convert, ffmpeg_path


def synthetic_cases(directory, seconds=8):
    rate = 44100
    t = np.arange(rate * seconds) / rate
    rng = np.random.default_rng(20261022)
    accompaniment = np.zeros((len(t), 2))
    for index, hz in enumerate((110, 164.81, 220, 277.18, 329.63)):
        note = np.sin(2 * np.pi * hz * t) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.7 * t + index)) * 0.035
        accompaniment += np.column_stack((note, np.roll(note, 13 * index)))
    percussion = rng.normal(0, 0.04, len(t)) * np.exp(-(t % 0.5) * 35)
    accompaniment += np.column_stack((percussion, np.roll(percussion, 29)))

    def vowel(frequency):
        phase = 2 * np.pi * (frequency * t + 0.7 * np.sin(2 * np.pi * 5 * t))
        signal = np.zeros(len(t))
        for harmonic in range(1, 45):
            hz = frequency * harmonic
            formant = sum(np.exp(-0.5 * ((hz - center) / width) ** 2) for center, width in ((700, 130), (1200, 180), (2600, 250)))
            signal += np.sin(phase * harmonic) * formant / harmonic
        signal *= 0.4 * np.minimum(1, t * 10) * np.minimum(1, (seconds - t) * 10) * (0.55 + 0.45 * np.sin(2 * np.pi * 1.4 * t))
        return signal

    voice = vowel(196)
    reverb = voice.copy()
    for delay, gain in ((0.12, 0.4), (0.27, 0.25), (0.39, 0.15)):
        offset = int(delay * rate)
        reverb[offset:] += voice[:-offset] * gain
    choir = voice + vowel(246.94) * 0.6 + vowel(293.66) * 0.5
    cases = {'reverb': (accompaniment, np.column_stack((reverb, np.roll(reverb, 41)))),
             'choir': (accompaniment, np.column_stack((choir, np.roll(choir, 67)))),
             'dense': (accompaniment * 1.8, np.column_stack((voice, voice))),
             'instrumental': (accompaniment, np.zeros_like(accompaniment))}
    result = {}
    for name, (instrumental, vocals) in cases.items():
        scale = 0.8 / max(1, np.max(np.abs(instrumental + vocals)))
        instrumental, vocals = instrumental * scale, vocals * scale
        target = directory / f'{name}.wav'
        sf.write(target, instrumental + vocals, rate, subtype='PCM_16')
        result[name] = (target, instrumental, vocals)
    return result


def compare(result, reference):
    from scipy.signal import correlate, correlation_lags
    # Limita il confronto all'audio sintetico noto. Cerca ritardi piccoli da codec.
    a = result.mean(axis=1)[::16]
    b = reference.mean(axis=1)[::16]
    correlation = correlate(a, b, mode='full', method='fft')
    lags = correlation_lags(len(a), len(b), mode='full')
    valid = np.abs(lags) <= 128
    lag = int(lags[valid][np.argmax(correlation[valid])]) * 16
    if lag >= 0:
        result = result[lag:]
    else:
        reference = reference[-lag:]
    length = min(len(result), len(reference))
    result, reference = result[:length], reference[:length]
    gain = np.sum(result * reference) / max(np.sum(reference ** 2), 1e-12)
    target = gain * reference
    score = 10 * np.log10(max(np.sum(target ** 2), 1e-12) / max(np.sum((result - target) ** 2), 1e-12))
    return {'alignmentSamples': lag, 'instrumentalSISDRDb': float(score), 'stereoChannels': int(result.shape[1])}


def save_report(directory, report):
    temporary = directory / 'benchmark.tmp'
    temporary.write_text(json.dumps(report, indent=2, allow_nan=False), encoding='utf-8')
    os.replace(temporary, directory / 'benchmark.json')


def prepare(args):
    directory = args.output.absolute()
    if directory.exists() or directory.resolve().is_relative_to(root.parent.parent):
        raise ValueError('Scegli una nuova cartella di benchmark fuori dal repository.')
    runtime = directory / 'runtime' if args.runtime is None else args.runtime.absolute()
    if runtime.resolve().is_relative_to(root.parent.parent):
        raise ValueError('La cache deve risiedere fuori dal repository.')
    if not 1 <= args.repeat <= 5 or not 0 < args.seconds <= 60 or not math.isfinite(args.start) or args.start < 0:
        raise ValueError('Usa 1–5 ripetizioni, un estratto fino a 60 secondi e inizio non negativo.')
    if args.full and (args.start != 30 or args.seconds != 20):
        raise ValueError('--full non accetta --start o --seconds diversi dai valori predefiniti.')
    if (args.full or args.skip_synthetic) and not args.input:
        raise ValueError('--full e --skip-synthetic richiedono almeno un --input autorizzato.')
    if len(args.input) > 20:
        raise ValueError('Usa al massimo 20 input per benchmark.')
    sources = [path.resolve() for path in args.input]
    for source in sources:
        if source.is_relative_to(root.parent.parent) or source.suffix.lower() not in ('.mp3', '.wav') or not source.is_file():
            raise ValueError('Gli input autorizzati devono essere MP3/WAV esterni al repository.')
        if not 0 < source.stat().st_size <= MAX_INPUT:
            raise ValueError('Ogni input deve essere entro 100 MiB e non vuoto.')
    private_directory(directory)
    return directory, runtime, sources


def benchmark(args):
    directory, runtime, sources = prepare(args)
    report = {'reportVersion': 2, 'componentVersion': VERSION, 'engineVersion': '0.47.1', 'platform': platform.platform(),
              'processor': platform.processor(), 'logicalCPUs': psutil.cpu_count(), 'ramBytes': psutil.virtual_memory().total,
              'syntheticSeed': None if args.skip_synthetic else 20261022,
              'syntheticSeconds': None if args.skip_synthetic else 8, 'musicalListeningReviewed': False,
              'cleanWindowsTested': False, 'coldSystemCacheTested': False, 'execution': 'serial',
              'repetitions': args.repeat, 'authorizedInputMode': 'full' if args.full else 'excerpt',
              'limits': {'inputBytes': MAX_INPUT, 'inputSeconds': MAX_SECONDS, 'timeoutSeconds': TIMEOUT},
              'state': 'preparing', 'results': []}
    save_report(directory, report)
    try:
        cases = {} if args.skip_synthetic else synthetic_cases(directory)
        for index, source in enumerate(sources, 1):
            name = 'authorized' if len(sources) == 1 else f'authorized-{index:03d}'
            if not args.full:
                target = directory / f'{name}.wav'
                convert(ffmpeg_path(), ['-protocol_whitelist', 'file,pipe', '-ss', str(args.start), '-i', str(source),
                                        '-t', str(args.seconds), '-ac', '2', '-ar', '44100', '-c:a', 'pcm_s16le', '-n', str(target)])
                source = target
            cases[name] = (source, None, None)
        report['plannedRuns'] = len(cases) * len(args.models) * args.repeat
        report['state'] = 'running'
        save_report(directory, report)
        runner = Runner(runtime)
        for model in args.models:
            report['current'] = {'model': model, 'phase': 'install'}
            save_report(directory, report)
            install_model(runtime, model, consent=args.consent)
            for name, (source, reference, vocals) in cases.items():
                for repetition in range(1, args.repeat + 1):
                    suffix = '' if args.repeat == 1 else f'-{repetition:02d}'
                    output = directory / f'{model}-{name}{suffix}.mp3'
                    record = {'case': name, 'model': model, 'repetition': repetition}
                    report['current'] = {**record, 'phase': 'worker'}
                    save_report(directory, report)
                    print(f'{model}: {name}, prova {repetition}/{args.repeat}', flush=True)
                    started = time.monotonic()
                    try:
                        # Su Ctrl+C il finally del supervisore termina il Job Object
                        # prima di registrare il report interrotto.
                        result = runner.run(source, output, model,
                                            progress=lambda event: print(event['phase'], flush=True))
                        record.update(result)
                        if reference is not None:
                            decoded = directory / 'comparison.wav'
                            try:
                                convert(ffmpeg_path(), ['-protocol_whitelist', 'file,pipe', '-f', 'mp3', '-i', str(output), '-ac', '2',
                                                        '-ar', '44100', '-c:a', 'pcm_s16le', '-n', str(decoded)])
                                audio, rate = sf.read(decoded, always_2d=True)
                                record['syntheticComparison'] = compare(audio, reference)
                            finally:
                                decoded.unlink(missing_ok=True)
                    except (Exception, KeyboardInterrupt) as error:
                        record['error'] = 'INTERRUPTED' if isinstance(error, KeyboardInterrupt) else getattr(error, 'code', 'ENGINE')
                        record['wallSeconds'] = time.monotonic() - started
                        if hasattr(error, 'measurement'):
                            record['measurement'] = error.measurement
                        if isinstance(error, KeyboardInterrupt):
                            raise
                    finally:
                        report['results'].append(record)
                        save_report(directory, report)
        report['state'] = 'complete' if all('error' not in result for result in report['results']) else 'failed'
    except KeyboardInterrupt:
        report['state'] = 'interrupted'
    except Exception as error:
        report['state'] = 'failed'
        report['error'] = getattr(error, 'code', 'ENGINE')
        if 'current' in report:
            report['failure'] = report['current']
    report.pop('current', None)
    save_report(directory, report)
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--runtime', type=Path, help='Cache verificata già installata, fuori dal repository')
    parser.add_argument('--input', type=Path, action='append', default=[], help='MP3/WAV autorizzato, ripetibile; nomi e percorsi esclusi dal report')
    parser.add_argument('--start', type=float, default=30)
    parser.add_argument('--seconds', type=float, default=20)
    parser.add_argument('--full', action='store_true', help='Elabora gli input interi senza estrazione, entro i limiti del worker')
    parser.add_argument('--skip-synthetic', action='store_true', help='Misura soltanto gli input autorizzati')
    parser.add_argument('--repeat', type=int, default=1, help='1–5 processi nuovi per ciascuna coppia modello/caso')
    parser.add_argument('--models', nargs='+', choices=('mdx-karaoke', 'bs-roformer'), default=['mdx-karaoke', 'bs-roformer'])
    parser.add_argument('--consent', action='store_true')
    args = parser.parse_args(argv)
    if len(args.models) != len(set(args.models)):
        parser.error('Non ripetere lo stesso modello: usa --repeat.')
    try:
        report = benchmark(args)
    except ValueError as error:
        print(str(error), file=sys.stderr)
        return 2
    except (OSError, AudioError):
        # Non stampare str(error): gli errori OS possono contenere il nome del file.
        print('Configurazione non valida: verifica cartelle esterne nuove, input MP3/WAV e limiti degli argomenti.', file=sys.stderr)
        return 2
    print(f'Benchmark: {report["state"]}. Report: benchmark.json', flush=True)
    return 0 if report['state'] == 'complete' else 130 if report['state'] == 'interrupted' else 1


if __name__ == '__main__':
    sys.exit(main())
