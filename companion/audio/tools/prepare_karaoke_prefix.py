"""Diagnostica a prefisso fisso: testo scelto dal CTC, mai dai tempi di riferimento."""

import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from benchmark_karaoke import external_new, save
from karaoke_alignment import valid_interval, words
from karaoke_catalog import sha256


def select_prefix(text, aligned, cutoff):
    original = words(text)
    if len(original) != len(aligned) or any(a['text'] != b['text'] or a['id'] != b['id']
                                          for a, b in zip(original, aligned)):
        raise ValueError('Guida CTC non corrispondente al testo originale.')
    count = 0
    for word in aligned:
        if not valid_interval(word) or word['end'] > cutoff:
            break
        count += 1
    if not count:
        raise ValueError('Il CTC non individua un prefisso utilizzabile per la diagnostica.')
    return text[:original[count - 1]['charEnd']], count


def prepare(manifest_path, guide_directory, output, seconds=80):
    import soundfile as sf
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    guide_report = json.loads((guide_directory / 'benchmark.json').read_text(encoding='utf-8'))
    if guide_report.get('manifestHash') != sha256(manifest_path):
        raise ValueError('Manifest diverso da quello della guida.')
    output = external_new(output)
    cases, provenance = [], []
    for index in (0, 1):
        case = manifest['cases'][index]
        row = next(r for r in guide_report['results'] if r['case'] == f'case-{index + 1:03d}'
                   and r['model'] == 'ctc-' + case['language'] and r['processRepetition'] == 1)
        if row['measurement']['state'] != 'complete':
            raise ValueError('Guida CTC non completata.')
        audio, lyrics = Path(case['audio']), Path(case['lyrics'])
        if sha256(audio) != row['inputHash'] or sha256(lyrics) != row['lyricsHash']:
            raise ValueError('Input diverso dalla guida CTC.')
        guide_path = guide_directory / f'case-{index + 1:03d}-ctc-{case["language"]}-1' / 'result.json'
        aligned = json.loads(guide_path.read_text(encoding='utf-8'))['results'][0]['aligned']
        text, count = select_prefix(lyrics.read_text(encoding='utf-8'), aligned, seconds)
        signal, rate = sf.read(audio, dtype='float32')
        target = output / f'prefix-{index + 1}.wav'
        sf.write(target, signal[:round(seconds * rate)], rate, subtype='PCM_16')
        target_lyrics = output / f'prefix-{index + 1}.txt'
        target_lyrics.write_text(text, encoding='utf-8', newline='')
        # Selezione congelata prima di consultare i riferimenti, che restano solo nel manifest di audit.
        refs = [ref for ref in case.get('wordReferences', []) if ref['id'] < count]
        line_refs = []
        for line in sorted({w['line'] for w in words(text)}):
            ids = [w['id'] for w in words(text) if w['line'] == line]
            by_id = {ref['id']: ref for ref in refs}
            if all(i in by_id for i in ids):
                line_refs.append({'line': line, 'start': by_id[ids[0]]['start'], 'end': by_id[ids[-1]]['end']})
        cases.append(dict(case, audio=str(target.resolve()), lyrics=str(target_lyrics.resolve()),
                          wordReferences=refs, lineReferences=line_refs,
                          evidence='fixed-80s-prefix-ctc-text-selection-not-whole-song-pipeline'))
        provenance.append({'case': index + 1, 'guideHash': sha256(guide_path), 'selectedWords': count,
                           'guideProcessWallSeconds': row['measurement']['wallSeconds'],
                           'referenceWordsOutsideWindow': sum(ref['end'] > seconds for ref in refs),
                           'audioHash': sha256(target), 'lyricsHash': sha256(target_lyrics)})
    save(output / 'manifest.private.json', {'cases': cases})
    save(output / 'provenance.json', {'prefixSeconds': seconds, 'wholePipelineMeasured': False,
                                    'selectionUsesReferences': False, 'sources': provenance})


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('guide_directory', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    prepare(args.manifest, args.guide_directory, args.output)
