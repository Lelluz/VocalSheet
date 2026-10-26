"""Fixture originali per mappe/codec e video FFmpeg; nessuna prova lyrics."""

import argparse
from pathlib import Path
import shutil
import subprocess
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from vocalsheet_audio.worker import ffmpeg_path
from benchmark_karaoke import external_new, measured_process, save
from karaoke_catalog import sha256


def chroma(audio, rate=8000):
    import numpy as np
    from scipy.signal import stft
    frequencies, times, values = stft(audio, rate, nperseg=2048, noverlap=1248, boundary=None)
    selected = (frequencies >= 65) & (frequencies <= 2000)
    bins = np.round(69 + 12 * np.log2(frequencies[selected] / 440)).astype(int) % 12
    power = abs(values[selected]) ** 2
    features = np.array([power[bins == i].sum(axis=0) for i in range(12)])
    norm = np.linalg.norm(features, axis=0)
    features /= np.maximum(norm, 1e-9)
    return times, features.T


def constrained_dtw(a, b, band=.2):
    import numpy as np
    cost = np.clip(1 - a @ b.T, 0, 2)
    total = np.full((len(a) + 1, len(b) + 1), np.inf)
    total[0, 0] = 0
    back = np.zeros(cost.shape, dtype=np.uint8)
    for i in range(len(a)):
        for j in range(len(b)):
            if abs(i / len(a) - j / len(b)) > band:
                continue
            candidates = (total[i, j], total[i, j + 1] + .05, total[i + 1, j] + .05)
            back[i, j] = int(np.argmin(candidates))
            total[i + 1, j + 1] = min(candidates) + cost[i, j]
    i, j = len(a) - 1, len(b) - 1
    path = []
    while i >= 0 and j >= 0:
        path.append((i, j))
        direction = back[i, j]
        i -= direction != 2
        j -= direction != 1
    if i >= 0 or j >= 0 or not np.isfinite(total[-1, -1]):
        raise ValueError('Nessun percorso DTW nei vincoli.')
    return path[::-1], float(np.mean([cost[i, j] for i, j in path]))


def musical_signal(coordinates, rate=8000, seed=20261026):
    import numpy as np
    rng = np.random.default_rng(seed)
    notes = rng.integers(48, 78, 48)
    notes[32:40] = notes[16:24]  # Ritornello realmente identico nelle fixture.
    index = np.minimum((np.clip(coordinates, 0, 23.999) * 2).astype(int), 47)
    frequency = 440 * 2 ** ((notes[index] - 69) / 12)
    phase = 2 * np.pi * np.cumsum(frequency) / rate
    envelope = .3 + .7 * np.exp(-(coordinates % .5) * 9)
    audio = (.18 * np.sin(phase) + .07 * np.sin(phase * 1.5) + .05 * np.sin(phase * 2)) * envelope
    audio[(coordinates < 0) | (coordinates >= 24)] = 0
    return audio


def maps(directory):
    import numpy as np
    rate = 8000
    original_times = np.arange(24 * rate) / rate
    original = musical_signal(original_times)
    t, features = chroma(original)
    cases = [
        ('offset', 24.75, lambda x: x - .75, lambda x: x + .75, None),
        ('tail', 27, lambda x: x, lambda x: x, None),
        ('speed', 24 / 1.03, lambda x: x * 1.03, lambda x: x / 1.03, None),
        ('local-speed', 12 + 12 / 1.06, lambda x: np.where(x < 12, x, 12 + (x - 12) * 1.06),
         lambda x: np.where(x < 12, x, 12 + (x - 12) / 1.06), None),
        ('cut', 20, lambda x: np.where(x < 8, x, x + 4), lambda x: np.where(x < 8, x, x - 4), (8, 12)),
        ('ambiguous-chorus', 4, lambda x: x + 8, None, None),
        ('reversed-structure', 24, lambda x: 24 - x, None, None),
        ('unrelated', 24, lambda x: x, None, None),
    ]
    results = []
    for name, duration, inverse, forward, cut in cases:
        audio = musical_signal(inverse(np.arange(round(duration * rate)) / rate),
                               seed=20261027 if name == 'unrelated' else 20261026)
        started = time.monotonic()
        bt, bf = chroma(audio)
        path, cost = constrained_dtw(features, bf)
        predicted = np.array([np.median([bt[j] for i, j in path if i == index]) for index in range(len(t))])
        valid = np.isfinite(predicted)
        if cut:
            valid &= (t < cut[0]) | (t >= cut[1])
        errors = abs(predicted[valid] - forward(t[valid])) if forward else np.array([])
        baseline = abs(t[valid] * duration / 24 - forward(t[valid])) if forward else np.array([])
        ambiguity = None
        if name == 'ambiguous-chorus':
            candidates = [(float(np.mean(1 - np.sum(features[i:i + len(bf)] * bf, axis=1))), float(t[i]))
                          for i in range(len(features) - len(bf))]
            best = min(candidates)
            alternative = min(c for c in candidates if abs(c[1] - best[1]) >= 2)
            ambiguity = {'bestStartSeconds': best[1], 'alternativeStartSeconds': alternative[1],
                         'bestCost': best[0], 'alternativeCost': alternative[0],
                         'margin': alternative[0] - best[0]}
        results.append({'case': name, 'analysisSeconds': time.monotonic() - started, 'meanChromaCost': cost,
                        'lowCostSuggestion': cost <= .18, 'automaticallyCompatible': False,
                        'medianErrorMs': float(np.median(errors) * 1000) if len(errors) else None,
                        'p95ErrorMs': float(np.percentile(errors, 95) * 1000) if len(errors) else None,
                        'durationRatioP95ErrorMs': float(np.percentile(baseline, 95) * 1000) if len(baseline) else None,
                        'cutFramesIncorrectlyMapped': int(sum((t >= cut[0]) & (t < cut[1]) & np.isfinite(predicted))) if cut else 0,
                        'falseLowCostSuggestion': bool(cost <= .18 and (cut is not None or forward is None))})
        results[-1]['localAnchorAmbiguity'] = ambiguity
        results[-1]['dtwArrayBytes'] = int(len(features) * len(bf) * 17 + (len(features) + len(bf) + 1) * 8)
    return original, results


def ffmpeg(executable, arguments, cwd):
    subprocess.run([str(executable), '-nostdin', '-hide_banner', '-loglevel', 'error', *arguments],
                   cwd=cwd, stdin=subprocess.DEVNULL, check=True, creationflags=subprocess.CREATE_NO_WINDOW)


def codec_controls(directory, original):
    import numpy as np
    import soundfile as sf
    from scipy.signal import correlate, correlation_lags
    executable = ffmpeg_path()
    sf.write(directory / 'grid.wav', original, 8000, subtype='PCM_16')
    results = []
    for xing in (0, 1):
        ffmpeg(executable, ['-i', 'grid.wav', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '256k',
                            '-write_xing', str(xing), '-n', f'grid-{xing}.mp3'], directory)
        ffmpeg(executable, ['-i', f'grid-{xing}.mp3', '-ar', '8000', '-c:a', 'pcm_s16le',
                            '-n', f'decoded-{xing}.wav'], directory)
        decoded, rate = sf.read(directory / f'decoded-{xing}.wav')
        correlation = correlate(decoded, original, method='fft')
        lags = correlation_lags(len(decoded), len(original))
        lag = int(lags[abs(lags) < rate][np.argmax(correlation[abs(lags) < rate])])
        results.append({'writeXing': xing, 'decodedDurationSeconds': len(decoded) / rate,
                        'lagMs': lag / rate * 1000, 'sourceSeconds': len(original) / rate})
    return results


def mdx_controls(directory, original, runtime):
    import numpy as np
    import soundfile as sf
    from scipy.signal import correlate, correlation_lags
    from vocalsheet_audio.catalog import load_catalog, verified_model
    from vocalsheet_audio.process import Runner
    model = load_catalog()['models']['mdx-karaoke']
    cache = runtime / 'models' / 'mdx-karaoke'
    if not verified_model(cache, model):
        raise ValueError('Serve la cache MDX già verificata; nessun download implicito.')
    isolated = directory / 'mdx-runtime'
    target = isolated / 'models' / 'mdx-karaoke'
    target.mkdir(parents=True)
    for asset in model['files']:
        shutil.copyfile(cache / asset['name'], target / asset['name'])
    result = Runner(isolated).run(directory / 'grid.wav', directory / 'mdx.mp3', 'mdx-karaoke',
                                  max_seconds=60, timeout=180)
    ffmpeg(ffmpeg_path(), ['-i', 'mdx.mp3', '-ac', '1', '-ar', '8000', '-c:a', 'pcm_s16le',
                           '-n', 'mdx-decoded.wav'], directory)
    decoded, rate = sf.read(directory / 'mdx-decoded.wav')
    anchors = []
    for start in (2, 10, 18):
        a, b = decoded[start * rate:(start + 4) * rate], original[start * rate:(start + 4) * rate]
        cross = correlate(a, b, method='fft')
        lags = correlation_lags(len(a), len(b))
        valid = abs(lags) <= int(.3 * rate)
        index = int(np.argmax(cross[valid]))
        lag = int(lags[valid][index])
        anchors.append({'sourceSeconds': start, 'lagMs': lag / rate * 1000,
                        'correlation': float(cross[valid][index] / max(1e-12, np.linalg.norm(a) * np.linalg.norm(b)))})
    return {'evidence': 'real-mdx-on-synthetic-instrumental', 'anchors': anchors,
            'decodedDurationSeconds': len(decoded) / rate, 'worker': result}


ASS = '''[Script Info]
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 720
WrapStyle: 2
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Noto Sans,58,&H0000FFFF,&H00FFFFFF,&H00181818,&H00181818,0,0,0,0,100,100,0,0,1,2,0,5,60,60,50,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:02.00,0:00:06.00,Default,,0,0,0,,{\\kf100}Città, {\\kf100}perché {\\kf200}cantiamo?
Dialogue: 0,0:00:07.00,0:00:11.00,Default,,0,0,0,,{\\kf100}L'amore {\\kf100}(pausa) {\\kf200}ripartirà
'''


def video(directory, font):
    import numpy as np
    import soundfile as sf
    executable = ffmpeg_path()
    if not font.is_file() or sha256(font) != 'b85c38ecea8a7cfb39c24e395a4007474fa5a4fc864f6ee33309eb4948d232d5':
        raise ValueError('Serve il font Noto Sans locale con licenza documentata.')
    (directory / 'fonts').mkdir()
    shutil.copyfile(font, directory / 'fonts' / 'NotoSans-Regular.ttf')
    (directory / 'lyrics.ass').write_text(ASS, encoding='utf-8')
    rate = 44100
    t = np.arange(12 * rate) / rate
    envelope = ((t >= 2) & (t < 6)) | ((t >= 7) & (t < 11))
    sf.write(directory / 'tone.wav', .1 * np.sin(2 * np.pi * 440 * t) * envelope, rate, subtype='PCM_16')
    ffmpeg(executable, ['-i', 'tone.wav', '-af', 'rubberband=pitch=1.189207115:tempo=1',
                        '-c:a', 'pcm_s16le', '-n', 'pitch.wav'], directory)
    pitched, rate = sf.read(directory / 'pitch.wav')
    center = pitched[3 * rate:rate * 5]
    frequency = float(np.fft.rfftfreq(len(center), 1 / rate)[np.argmax(abs(np.fft.rfft(center)))])
    results = []
    for preset in ('ultrafast', 'veryfast'):
        work = directory / preset
        work.mkdir()
        args = [str(executable), '-nostdin', '-hide_banner', '-loglevel', 'info', '-f', 'lavfi',
                '-i', 'color=c=0x101827:s=1280x720:r=24:d=12', '-i', str(directory / 'pitch.wav'),
                '-vf', "ass=../lyrics.ass:fontsdir=../fonts", '-c:v', 'libx264', '-preset', preset,
                '-crf', '28', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-t', '12',
                '-movflags', '+faststart', '-n', 'video.mp4']
        measure = measured_process(args, work, timeout=120)
        result = work / 'video.mp4'
        results.append({'preset': preset, 'measurement': measure, 'bytes': result.stat().st_size if result.exists() else None,
                        'sha256': sha256(result) if result.exists() else None})
    # Frame prima/dopo l'inizio e l'istante finale della prima parola.
    for timestamp in (1.958333, 2.041667, 2.958333, 3.041667, 7.5):
        ffmpeg(executable, ['-ss', str(timestamp), '-i', 'veryfast/video.mp4', '-frames:v', '1',
                            '-n', f'frame-{timestamp}.png'], directory)
    ffmpeg(executable, ['-i', 'veryfast/video.mp4', '-vn', '-c:a', 'pcm_s16le', '-n', 'video-audio.wav'], directory)
    decoded, decoded_rate = sf.read(directory / 'video-audio.wav')
    activity = np.flatnonzero(abs(decoded) > .01)
    from PIL import Image
    frames = []
    for frame in sorted(directory.glob('frame-*.png')):
        pixels = np.array(Image.open(frame).convert('RGB'))
        visible = np.max(pixels, axis=2) > 100
        yellow = (pixels[:, :, 0] > 180) & (pixels[:, :, 1] > 180) & (pixels[:, :, 2] < 100)
        y, x = np.where(visible)
        frames.append({'seconds': float(frame.stem.removeprefix('frame-')), 'visiblePixels': int(visible.sum()),
                       'yellowPixels': int(yellow.sum()),
                       'bounds': [int(x.min()), int(y.min()), int(x.max()), int(y.max())] if len(x) else None})
    return {'profile': 'h264-yuv420p-720p24-crf28-aac128k', 'fontHash': sha256(font),
            'pitchSemitones': 3, 'pitchMeasuredHz': frequency, 'pitchExpectedHz': 440 * 2 ** (3 / 12),
            'pitchDurationSeconds': len(pitched) / rate, 'sourceDurationSeconds': 12,
            'aacDecodedDurationSeconds': len(decoded) / decoded_rate,
            'firstAudibleSeconds': float(activity[0] / decoded_rate) if len(activity) else None,
            'controlledFirstWordSeconds': 2, 'frames': frames, 'results': results}


def main(args):
    directory = external_new(args.output)
    started = time.monotonic()
    original, mapping = maps(directory)
    report = {'reportVersion': 1, 'evidence': 'synthetic-musical-controls-real-ffmpeg',
              'seed': 20261026, 'ffmpegHash': sha256(ffmpeg_path()), 'maps': mapping,
              'codec': codec_controls(directory, original), 'video': video(directory, args.font),
              'cleanWindowsTested': False, 'packageTested': False,
              'totalSeconds': time.monotonic() - started}
    if args.mdx_runtime:
        report['mdx'] = mdx_controls(directory, original, args.mdx_runtime)
        report['totalSeconds'] = time.monotonic() - started
    save(directory / 'controls.json', report)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--font', type=Path, required=True)
    parser.add_argument('--mdx-runtime', type=Path)
    main(parser.parse_args())
