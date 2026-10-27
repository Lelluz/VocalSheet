"""Corpus moderno fissato per la ricerca karaoke, senza inferenza o download impliciti."""

import argparse
import csv
import json
from pathlib import Path
import subprocess
import sys
import time
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from benchmark_karaoke import CHECKOUT, external_new, save
from karaoke_alignment import valid_interval, words
from karaoke_catalog import sha256
from vocalsheet_audio.worker import ffmpeg_path

SOURCES = Path(__file__).with_name('karaoke-assets') / 'jamendo-sources.json'


def verify_sources(directory, catalog):
    directory = Path(directory).resolve()
    if directory.is_relative_to(CHECKOUT):
        raise ValueError('Il corpus deve restare fuori dal checkout.')
    for entry in catalog['files']:
        path = directory / entry['path']
        if (path.is_symlink() or not path.resolve().is_relative_to(directory)
                or not path.is_file() or path.stat().st_size != entry['size']
                or sha256(path) != entry['sha256']):
            raise ValueError('Sorgente pubblica assente o alterata.')


def acquire(directory, catalog):
    directory = external_new(directory)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for entry in catalog['files']:
        path = directory / entry['path']
        path.parent.mkdir(parents=True, exist_ok=True)
        size = 0
        with opener.open(entry['url'], timeout=60) as source, path.open('xb') as output:
            while block := source.read(1024 * 1024):
                size += len(block)
                if size > entry['size']:
                    raise ValueError('Download oltre la dimensione fissata.')
                output.write(block)
        if size != entry['size'] or sha256(path) != entry['sha256']:
            raise ValueError('Download non conforme alla revisione fissata.')
    verify_sources(directory, catalog)


def references(text, tokens, rows):
    original = words(text)
    if [w['text'] for w in original] != tokens or len(rows) != len(tokens):
        raise ValueError('Testo e riferimenti non corrispondono per occorrenza.')
    refs = [{'id': w['id'], 'text': w['text'], 'start': float(row['word_start']),
             'end': float(row['word_end']), 'uncertaintySeconds': None}
            for w, row in zip(original, rows)]
    if any(not valid_interval(ref) for ref in refs):
        raise ValueError('Confini di riferimento non validi.')
    return refs


def mismatch(text, refs):
    """Sostituzioni e riga assente predeterminate, mai corrette usando il modello."""
    original = words(text)
    # Quattro occorrenze distinte; mantenere il numero di token nelle sostituzioni.
    selected = {len(original) * n // 5 for n in range(1, 5)}
    lines = text.splitlines()
    insertion_line = len(lines) // 2
    rendered, mapping, absent = [], [], []
    for line_index, content in enumerate(lines):
        if line_index == insertion_line:
            extra = 'this verse was never sung tonight'
            rendered.append(extra)
            absent.extend(range(len(mapping), len(mapping) + len(words(extra))))
            mapping.extend([None] * len(words(extra)))
        current = [w for w in original if w['line'] == line_index]
        offset = sum(len(line) + 1 for line in lines[:line_index])
        # Operare da destra per conservare gli offset del testo sorgente.
        for word in reversed(current):
            if word['id'] in selected:
                a, b = word['charStart'] - offset, word['charEnd'] - offset
                content = content[:a] + 'zebra' + content[b:]
        rendered.append(content)
        for word in current:
            if word['id'] in selected:
                absent.append(len(mapping))
                mapping.append(None)
            else:
                mapping.append(word['id'])
    changed = '\n'.join(rendered)
    changed_words = words(changed)
    if len(changed_words) != len(mapping):
        raise ValueError('Mismatch non riconciliabile.')
    remapped = [dict(refs[old], id=new) for new, old in enumerate(mapping) if old is not None]
    return changed, remapped, absent


def prepare(sources, output, catalog_path=SOURCES):
    import soundfile as sf
    catalog = json.loads(catalog_path.read_text(encoding='utf-8'))
    verify_sources(sources, catalog)
    output = external_new(output)
    cases, provenance = [], []
    for index, track in enumerate(catalog['tracks']):
        name = track['name']
        metadata = {row['name']: row for row in map(json.loads,
                    (sources / track.get('metadataFile', 'en-metadata.jsonl')).read_text(encoding='utf-8').splitlines())}
        text = (sources / 'lyrics' / (name + '.txt')).read_text(encoding='utf-8')
        refs = []
        if track.get('hasWordReferences', True):
            tokens = (sources / 'lyrics' / (name + '.words.txt')).read_text(encoding='utf-8').splitlines()
            with (sources / 'annotations/words' / (name + '.csv')).open(encoding='utf-8', newline='') as source:
                refs = references(text, tokens, list(csv.DictReader(source)))
        target = output / f'track-{index + 1}.wav'
        started = time.monotonic()
        subprocess.run([str(ffmpeg_path()), '-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe',
                        '-i', str((sources / (name + '.mp3')).resolve()), '-ac', '1', '-ar', '16000',
                        '-map_metadata', '-1', '-n', str(target)], check=True, timeout=60)
        decode = time.monotonic() - started
        lyrics = output / f'track-{index + 1}.txt'
        lyrics.write_text(text, encoding='utf-8', newline='')
        # Gli intervalli di riga non sono input di segmentazione.
        line_refs = []
        for line in sorted({w['line'] for w in words(text)}) if refs else []:
            ids = [w['id'] for w in words(text) if w['line'] == line]
            line_refs.append({'line': line, 'start': refs[ids[0]]['start'], 'end': refs[ids[-1]]['end']})
        case = {'audio': str(target.resolve()), 'lyrics': str(lyrics.resolve()), 'language': track['language'],
                'evidence': ('real-modern-song-independent-published-manual-references' if refs
                             else 'real-modern-song-without-timing-references'),
                'wordReferences': refs, 'lineReferences': line_refs,
                'referenceProvenance': catalog['referenceProvenance']}
        cases.append(case)
        row = metadata[name]
        provenance.append({'track': index + 1, 'sourceURL': row['url'], 'artist': row['artist'],
                           'title': row['title'], 'genre': row['genre'], 'declaredLicense': row['license_type'],
                           'sourceHash': sha256(sources / (name + '.mp3')), 'audioHash': sha256(target),
                           'lyricsHash': sha256(lyrics), 'durationSeconds': sf.info(target).duration,
                           'decodeSeconds': decode, 'words': len(words(text)), 'referenceWords': len(refs),
                           'lines': len(line_refs),
                           'referenceUncertaintySeconds': None, 'newHumanListeningReview': False,
                           'polyphonicMetadata': row['polyphonic'], 'lyricOverlapMetadata': row['lyric_overlap']})
        # Foglio per una revisione indipendente: niente precompilazione con i tempi del modello.
        with (output / f'track-{index + 1}-review.private.csv').open('w', encoding='utf-8', newline='') as review:
            writer = csv.writer(review)
            writer.writerow(['id', 'line', 'text', 'start', 'end', 'uncertaintySeconds', 'reviewer', 'method'])
            for word in words(text):
                writer.writerow([word['id'], word['line'], word['text'], '', '', '', '', ''])
    # Mismatch dei primi due casi con riferimenti, dopo tutti i casi corretti.
    for index in [i for i, case in enumerate(cases) if case['wordReferences']][:2]:
        case = cases[index]
        text = Path(case['lyrics']).read_text(encoding='utf-8')
        changed, refs, absent = mismatch(text, case['wordReferences'])
        lyrics = output / f'track-{index + 1}-mismatch.txt'
        lyrics.write_text(changed, encoding='utf-8', newline='')
        cases.append(dict(case, lyrics=str(lyrics.resolve()), wordReferences=refs, lineReferences=[],
                          expectedAbsentWordIds=absent,
                          evidence='real-modern-song-controlled-text-substitutions-and-added-verse'))
    manifest = {'version': 1, 'cases': cases}
    save(output / 'manifest.private.json', manifest)
    save(output / 'provenance.json', {'repository': catalog['repository'], 'revision': catalog['revision'],
                                    'sourceCatalogHash': sha256(catalog_path),
                                    'manifestHash': sha256(output / 'manifest.private.json'),
                                    'ffmpegHash': sha256(ffmpeg_path()), 'tracks': provenance})
    return manifest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sources', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--download-sources', action='store_true')
    parser.add_argument('--corpus', choices=('english', 'italian'), default='english')
    args = parser.parse_args()
    catalog_path = SOURCES if args.corpus == 'english' else SOURCES.with_name('italian-sources.json')
    if args.download_sources:
        acquire(args.sources, json.loads(catalog_path.read_text(encoding='utf-8')))
    prepare(args.sources, args.output, catalog_path)
