"""Ricalcola solo le metriche da output privati conservati; non ripete l'inferenza."""

import argparse
import json
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from benchmark_karaoke import CHECKOUT, save
from karaoke_alignment import summary
from karaoke_catalog import sha256


def rescore(manifest_path, directory, destination):
    if destination.exists() or destination.resolve().is_relative_to(CHECKOUT):
        raise ValueError('Scegli un nuovo report esterno al checkout.')
    report_path = directory / 'benchmark.json'
    report = json.loads(report_path.read_text(encoding='utf-8'))
    if report['state'] not in ('complete', 'failed'):
        raise ValueError('Attendere la conclusione della matrice misurata.')
    if report.get('manifestHash') != sha256(manifest_path):
        raise ValueError('Manifest diverso da quello misurato.')
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    hashes = []
    for row in report['results']:
        if not re.fullmatch(r'case-\d{3}', row['case']) or row['model'] not in ('ctc-it', 'ctc-en', 'qwen'):
            raise ValueError('Identificatore di prova non valido.')
        case_number = int(row['case'][5:])
        if not 1 <= case_number <= len(manifest['cases']):
            raise ValueError('Caso senza sorgente nel manifest.')
        case = manifest['cases'][case_number - 1]
        if sha256(case['audio']) != row['inputHash'] or sha256(case['lyrics']) != row['lyricsHash']:
            raise ValueError('Input diverso da quello misurato.')
        if row['measurement']['state'] != 'complete':
            continue
        result_path = directory / f'{row["case"]}-{row["model"]}-{int(row["processRepetition"])}' / 'result.json'
        private = json.loads(result_path.read_text(encoding='utf-8'))
        # Tempi e risorse restano quelli del benchmark originale, compresi i fallimenti.
        if len(private['results']) != len(row['repetitions']):
            raise ValueError('Ripetizioni non corrispondenti.')
        for rep, result in zip(row['repetitions'], private['results']):
            rep['quality'] = summary(result['aligned'], case.get('lineReferences', []),
                                     case.get('wordReferences', []), case.get('expectedAbsentWordIds', []))
        hashes.append({'case': row['case'], 'model': row['model'], 'processRepetition': row['processRepetition'],
                       'sha256': sha256(result_path)})
    report['rescoring'] = {'summaryVersion': 2, 'inferenceRepeated': False,
                           'sourceBenchmarkHash': sha256(report_path), 'privateResultHashes': hashes}
    save(destination, report)
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('directory', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    rescore(args.manifest, args.directory, args.destination)
