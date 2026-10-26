"""Deriva casi riproducibili da due sorgenti pubbliche già acquisite fuori dal repo.

Con --download-sources acquisisce soltanto gli URL pubblici fissati qui sotto.
Altrimenti servono it.ogg/en.ogg e it-subtitle.html/en-subtitle.html.
Il manifesto privato conserva testo e riferimenti; il report pubblico solo hash.
"""

import argparse
import html
import hashlib
from pathlib import Path
import re
import subprocess
import sys
import time
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from vocalsheet_audio.worker import ffmpeg_path
from karaoke_catalog import sha256
from benchmark_karaoke import external_new, save

AUDIO_HASHES = {'it': 'c2b9281b78354701d2c5d2f83c844e0b24ed777ec85a71a4d74030d9e121a377',
                'en': '26322d595d596470474543b069a53ee23c6ecea0ca18d6093903a00155bdf82b'}
SUBTITLE_HASHES = {'it': 'd966cedf4acc491f6a007d76564dc84045ebfa1c8a10792ae1f96c65f95b891d',
                   'en': '28c5541ad0049632855562bec7e651fe766c4f047431103b43cf4aa0c98840c3'}
NAMES = {'it': 'La_Donna_E_Mobile_Rigoletto.ogg', 'en': 'Daisy_Bell_sung_by_Edward_M._Favor.ogg'}


def subtitle_content(document):
    return html.unescape(re.search(r'<pre[^>]*>(.*?)</pre>', document, re.S).group(1))


def acquire(sources):
    sources = external_new(sources)
    for language, name in NAMES.items():
        # Shard MediaWiki ricavato dal nome pubblico, non da dati del profilo.
        name_hash = hashlib.md5(name.encode()).hexdigest()
        shard = f'{name_hash[0]}/{name_hash[:2]}'
        urls = {f'{language}.ogg': f'https://upload.wikimedia.org/wikipedia/commons/{shard}/{name}',
                f'{language}-subtitle.html': f'https://commons.wikimedia.org/wiki/TimedText:{name}.{language}.srt',
                f'{language}-source.html': f'https://commons.wikimedia.org/wiki/File:{name}'}
        for filename, url in urls.items():
            request = urllib.request.Request(url, headers={'User-Agent': 'VocalSheetResearch/1.0 (local benchmark)'})
            with urllib.request.urlopen(request, timeout=60) as response:
                content = response.read(4 * 1024 ** 2 + 1)
            if len(content) > 4 * 1024 ** 2:
                raise ValueError('Sorgente pubblica oltre il limite di acquisizione.')
            (sources / filename).write_bytes(content)


def subtitles(document):
    content = subtitle_content(document)
    pattern = r'(\d+)\s*\n(\d\d:\d\d:\d\d,\d{3}) --> (\d\d:\d\d:\d\d,\d{3})\n(.*?)(?=\n+\d+\s*\n\d\d:|\Z)'

    def seconds(value):
        h, m, s = value.replace(',', '.').split(':')
        return 3600 * int(h) + 60 * int(m) + float(s)

    return [{'start': seconds(a), 'end': seconds(b), 'text': t.strip()}
            for _, a, b, t in re.findall(pattern, content, re.S)]


def prepare_chorus(sources, output):
    import soundfile as sf
    source = sources / 'audio.ogg'
    if sha256(source) != 'cc5ee31139375e7f858a517ac1aaefcaad10ee3c46ff314f6b816e9bf7569f39':
        raise ValueError('Registrazione del coro differente da quella documentata.')
    document = (sources / 'subtitle.html').read_text(encoding='utf-8')
    if hashlib.sha256(subtitle_content(document).encode()).hexdigest() != '8aad4a0fa15ec50552d8fdee4ccfd923b6837f657a6073cad154f2fba217286d':
        raise ValueError('Sottotitoli del coro cambiati.')
    entries = subtitles(document)
    target, lyrics = output / 'chorus.wav', output / 'chorus.txt'
    started = time.monotonic()
    subprocess.run([str(ffmpeg_path()), '-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe',
                    '-i', str(source.resolve()), '-ac', '1', '-ar', '16000', '-map_metadata', '-1',
                    '-n', str(target)], check=True)
    decode_seconds = time.monotonic() - started
    # Curatela del corpus PRIMA del modello: i nomi dei personaggi non sono cantati.
    text = '\n'.join(re.sub(r'\b(?:Alfredo|Violetta|Coro|Tutti):\s*', '', e['text']).replace('\n', ' ')
                     for e in entries)
    lyrics.write_text(text, encoding='utf-8', newline='')
    case = {'audio': str(target.resolve()), 'lyrics': str(lyrics.resolve()), 'language': 'it',
            'evidence': 'real-operatic-soloists-and-chorus',
            'lineReferences': [{'line': i, 'start': e['start'], 'end': e['end']} for i, e in enumerate(entries)]}
    provenance = {'sourceHash': sha256(source), 'derivedAudioHash': sha256(target),
                  'subtitleHTMLHash': sha256(sources / 'subtitle.html'), 'durationSeconds': sf.info(target).duration,
                  'decodeSeconds': decode_seconds, 'lines': len(entries),
                  'curation': 'remove-speaker-labels-and-flatten-subtitle-lines-before-alignment'}
    return case, provenance


def prepare_probes(sources, output):
    import soundfile as sf
    cases = []
    for language, start, end in (('it', 11, 32.5), ('en', 36, 65)):
        audio, rate = sf.read(output / f'{language}-decoded.wav', dtype='float32')
        target, lyrics = output / f'{language}-oracle.wav', output / f'{language}-oracle.txt'
        sf.write(target, audio[round(start * rate):round(end * rate)], rate, subtype='PCM_16')
        entries = subtitles((sources / f'{language}-subtitle.html').read_text(encoding='utf-8'))
        entries = [e for e in entries if e['start'] >= start and e['end'] <= end]
        lyrics.write_text('\n'.join(e['text'] for e in entries), encoding='utf-8', newline='')
        cases.append({'audio': str(target.resolve()), 'lyrics': str(lyrics.resolve()), 'language': language,
                      'evidence': 'oracle-window-diagnostic-not-whole-song-pipeline',
                      'lineReferences': [{'line': i, 'start': e['start'] - start, 'end': e['end'] - start}
                                         for i, e in enumerate(entries)]})
    return cases


def prepare(sources, output, chorus_sources=None, oracle_probes=False):
    import numpy as np
    import soundfile as sf
    output = external_new(output)
    codec = ffmpeg_path()
    cases = []
    provenance = []
    for language in ('it', 'en'):
        source = sources / f'{language}.ogg'
        if sha256(source) != AUDIO_HASHES[language]:
            raise ValueError('La registrazione non corrisponde alla sorgente documentata.')
        decoded = output / f'{language}-decoded.wav'
        started = time.monotonic()
        subprocess.run([str(codec), '-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe',
                        '-i', str(source.resolve()), '-ac', '1', '-ar', '16000', '-map_metadata', '-1',
                        '-n', str(decoded)], check=True)
        decode_seconds = time.monotonic() - started
        audio, rate = sf.read(decoded, dtype='float32')
        subtitle_file = sources / f'{language}-subtitle.html'
        document = subtitle_file.read_text(encoding='utf-8')
        if hashlib.sha256(subtitle_content(document).encode()).hexdigest() != SUBTITLE_HASHES[language]:
            raise ValueError('Sottotitoli cambiati: verificare la nuova revisione prima del benchmark.')
        entries = subtitles(document)
        if language == 'en':
            # Montaggio controllato di canto reale: intro, ritornello, intermezzo,
            # identico ritornello e coda. Nessun tempo viene passato al modello.
            chorus = audio[36 * rate:65 * rate]
            audio = np.concatenate((audio[:7 * rate], chorus, audio[65 * rate:73 * rate], chorus,
                                    np.zeros(3 * rate, dtype='float32')))
            selected = [e for e in entries if e['start'] >= 36]
            entries = [dict(e, start=e['start'] - 29 + shift, end=e['end'] - 29 + shift)
                       for shift in (0, 37) for e in selected]
        text = '\n'.join(e['text'] for e in entries)
        target = output / f'{language}.wav'
        sf.write(target, audio, rate, subtype='PCM_16')
        lyrics = output / f'{language}.txt'
        lyrics.write_text(text, encoding='utf-8', newline='')
        references = [{'line': i, 'start': e['start'], 'end': e['end']}
                      for i, e in enumerate(entries)]
        evidence = 'real-historical-recording' if language == 'it' else 'controlled-edit-of-real-historical-singing'
        cases.append({'audio': str(target.resolve()), 'lyrics': str(lyrics.resolve()), 'language': language,
                      'evidence': evidence, 'lineReferences': references})
        bad = output / f'{language}-mismatch.txt'
        lines = text.splitlines()
        inserted = len(lines) // 2
        lines.insert(inserted, 'Questa frase non viene cantata' if language == 'it' else 'These words are never sung')
        bad.write_text('\n'.join(lines), encoding='utf-8', newline='')
        cases.append({'audio': str(target.resolve()), 'lyrics': str(bad.resolve()), 'language': language,
                      'evidence': evidence + '-wrong-text',
                      'lineReferences': [dict(r, line=r['line'] + (r['line'] >= inserted)) for r in references]})
        provenance.append({'language': language, 'sourceHash': sha256(source), 'sourceBytes': source.stat().st_size,
                           'subtitleHTMLHash': sha256(subtitle_file), 'derivedAudioHash': sha256(target),
                           'durationSeconds': len(audio) / rate, 'reference': 'public-subtitles-not-word-ground-truth',
                           'decodeSeconds': decode_seconds,
                           'lines': len(entries), 'evidence': evidence})
    if chorus_sources:
        case, source = prepare_chorus(chorus_sources, output)
        cases.append(case)
        provenance.append(source)
    if oracle_probes:
        cases.extend(prepare_probes(sources, output))
    save(output / 'manifest.private.json', {'cases': cases})
    save(output / 'provenance.json', {'sources': provenance, 'ffmpegHash': sha256(codec)})


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sources', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--download-sources', action='store_true')
    parser.add_argument('--chorus-sources', type=Path)
    parser.add_argument('--oracle-probes', action='store_true')
    args = parser.parse_args()
    if args.download_sources:
        acquire(args.sources)
    prepare(args.sources, args.output, args.chorus_sources, args.oracle_probes)
