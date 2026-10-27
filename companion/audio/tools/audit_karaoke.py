"""Audit offline con riferimenti indipendenti; NON è un gate operativo del worker."""

import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from benchmark_karaoke import save


def audit(quality):
    """Le regioni corrette qui sono trovate dall'oracolo, non dal modello."""
    references = quality['wordReferenceCount']
    word_errors = quality['wordBoundaryErrors']
    line_errors = quality['lineBoundaryErrors']
    accurate = {w['id'] for w in quality.get('perWord', [])
                if max(w['startErrorMs'], w['endErrorMs']) <= 400}
    # Solo sequenze consecutive di occorrenze: una parola senza riferimento/tempo interrompe la regione.
    runs = []
    for index in sorted(accurate):
        if runs and runs[-1][-1] + 1 == index:
            runs[-1].append(index)
        else:
            runs.append([index])
    runs = [r for r in runs if len(r) >= 5]
    region_words = sum(len(r) for r in runs)
    region_fraction = region_words / references if references else None
    measured_fraction = quality['measuredWordCount'] / max(1, references)
    numerical_target = bool(references and quality['coverage'] >= .9 and measured_fraction >= .9
                            and word_errors['p95Ms'] is not None and word_errors['p95Ms'] <= 400
                            and word_errors['medianMs'] <= 150
                            and quality['lineReferenceCount']
                            and quality['measuredLineCount'] / quality['lineReferenceCount'] >= .9
                            and line_errors['p95Ms'] is not None and line_errors['p95Ms'] <= 500)
    if quality.get('timedAbsentWords', 0):
        classification = 'fallito-mismatch'
    elif not references:
        classification = 'non-valutabile'
    elif numerical_target:
        classification = 'utilizzabile-solo-secondo-riferimenti'
    elif region_fraction is not None and region_fraction >= .5:
        classification = 'parziale-solo-secondo-riferimenti'
    else:
        classification = 'fallito'
    return {'referenceAudit': classification, 'numericalTargetMet': numerical_target,
            'referenceWordsWithoutTime': references - quality['measuredWordCount'],
            'lineReferenceCount': quality['lineReferenceCount'],
            'measuredLineCount': quality['measuredLineCount'],
            'fullyTimedLineCount': quality['fullyTimedLineCount'],
            'wordsWithin400msBothBoundaries': len(accurate),
            'fractionOfAllReferencesWithin400msBothBoundaries': len(accurate) / references if references else None,
            'fractionOfAllReferencesInOracleRuns': region_fraction,
            'oracleRunsAtLeastFiveWords': [{'firstId': r[0], 'lastId': r[-1], 'words': len(r)} for r in runs],
            'timedAbsentWords': quality.get('timedAbsentWords', 0),
            'operationallyAcceptable': False,
            'reason': 'Reference-only audit; no independent runtime detector or listening uncertainty calibrated.'}


def report(benchmark):
    return {'purpose': 'reference-only-audit-not-runtime-gate', 'productionQualityGateCalibrated': False,
            'criteria': {'wordMedianMs': 150, 'wordP95Ms': 400, 'lineP95Ms': 500,
                         'minimumCoverage': .9, 'exploratoryOracleRunWords': 5,
                         'exploratoryMinimumOracleRegionFraction': .5,
                         'minimumMeasurableLineFraction': .9, 'lineFractionGuardPreregistered': False},
            'results': [{'case': r['case'], 'model': r['model'], 'processRepetition': r['processRepetition'],
                         'measurementState': r['measurement']['state'],
                         'audits': [audit(rep['quality']) for rep in r.get('repetitions', [])]}
                        for r in benchmark['results']]}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('benchmark', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if args.output.exists() or args.output.resolve().is_relative_to(Path(__file__).resolve().parents[3]):
        raise ValueError('Scegli un nuovo report esterno al checkout.')
    save(args.output, report(json.loads(args.benchmark.read_text(encoding='utf-8'))))
