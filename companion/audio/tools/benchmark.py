"""Corpus sintetico originale e prova facoltativa su un file autorizzato.

Nessun audio personale o percorso entra nel report. I segnali sintetici misurano
stereo/allineamento e regressioni, non rappresentano la qualità sul canto reale.
"""

import argparse
import json
from pathlib import Path
import platform
import subprocess
import sys
import time

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root))
import numpy as np
import psutil
import soundfile as sf
from vocalsheet_audio.catalog import install_model, private_directory
from vocalsheet_audio.process import Runner
from vocalsheet_audio.worker import convert, ffmpeg_path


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


def benchmark(args):
    directory = args.output.resolve()
    if directory.exists() or directory.is_relative_to(root.parent.parent):
        raise ValueError('Scegli una nuova cartella di benchmark fuori dal repository.')
    directory.mkdir(parents=True)
    runtime = directory / 'runtime' if args.runtime is None else args.runtime
    cases = synthetic_cases(directory)
    if args.input:
        target = directory / 'authorized.wav'
        convert(ffmpeg_path(), ['-protocol_whitelist', 'file,pipe', '-ss', str(args.start), '-i', str(args.input.resolve()),
                                '-t', str(args.seconds), '-ac', '2', '-ar', '44100', '-c:a', 'pcm_s16le', '-n', str(target)])
        cases['authorized'] = (target, None, None)
    report = {'componentVersion': '0.1.0', 'engineVersion': '0.47.1', 'platform': platform.platform(),
              'processor': platform.processor(), 'logicalCPUs': psutil.cpu_count(), 'ramBytes': psutil.virtual_memory().total,
              'syntheticSeed': 20261022, 'syntheticSeconds': 8, 'musicalListeningReviewed': False,
              'cleanWindowsTested': False, 'results': []}
    for model in args.models:
        install_model(runtime, model, consent=args.consent)
        for name, (source, reference, vocals) in cases.items():
            output = directory / f'{model}-{name}.mp3'
            print(f'{model}: {name}', flush=True)
            started = time.monotonic()
            try:
                result = Runner(runtime).run(source, output, model,
                                              progress=lambda event: print(event['phase'], flush=True))
                if reference is not None:
                    decoded = directory / 'comparison.wav'
                    convert(ffmpeg_path(), ['-protocol_whitelist', 'file,pipe', '-f', 'mp3', '-i', str(output), '-ac', '2',
                                            '-ar', '44100', '-c:a', 'pcm_s16le', '-n', str(decoded)])
                    audio, rate = sf.read(decoded, always_2d=True)
                    decoded.unlink()
                    result['syntheticComparison'] = compare(audio, reference)
                report['results'].append({'case': name, 'model': model, **result})
            except Exception as error:
                report['results'].append({'case': name, 'model': model, 'error': getattr(error, 'code', 'ENGINE'),
                                          'wallSeconds': time.monotonic() - started})
            (directory / 'benchmark.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--runtime', type=Path, help='Cache verificata già installata, fuori dal repository')
    parser.add_argument('--input', type=Path, help='File reale con autorizzazione d’uso, non incluso nel report')
    parser.add_argument('--start', type=float, default=30)
    parser.add_argument('--seconds', type=float, default=20)
    parser.add_argument('--models', nargs='+', choices=('mdx-karaoke', 'bs-roformer'), default=['mdx-karaoke', 'bs-roformer'])
    parser.add_argument('--consent', action='store_true')
    args = parser.parse_args()
    if not 0 < args.seconds <= 60 or args.start < 0:
        parser.error('Usa un estratto fino a 60 secondi e inizio non negativo.')
    benchmark(args)
