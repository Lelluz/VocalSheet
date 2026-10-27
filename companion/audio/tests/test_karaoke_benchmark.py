import argparse
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import numpy as np

from tools import benchmark_karaoke as benchmark
from tools import benchmark_karaoke_controls as controls
from tools import karaoke_alignment as alignment
from tools import karaoke_catalog as catalog
from tools.prepare_karaoke_corpus import subtitles
from tools import prepare_karaoke_jamendo as jamendo
from tools import audit_karaoke as audit
from tools import prepare_karaoke_prefix as prefix
from tools import rescore_karaoke as rescore


class KaraokeBenchmarkTests(unittest.TestCase):
    def test_report_never_copies_private_words_or_paths_and_detects_changed_input(self):
        with tempfile.TemporaryDirectory() as temporary:
            work = Path(temporary)
            source, lyrics = work / 'nome-personale.wav', work / 'testo-personale.txt'
            source.write_bytes(b'fixture')
            lyrics.write_text('testo riservato', encoding='utf-8')
            manifest = work / 'manifest.json'
            manifest.write_text(json.dumps({'cases': [{'audio': str(source), 'lyrics': str(lyrics),
                                                       'language': 'it', 'evidence': 'fixture'}]}), encoding='utf-8')
            args = argparse.Namespace(output=work / 'report', manifest=manifest, models=work / 'models',
                                      python=Path(sys.executable), repeat=1, engines=['ctc'], attention='sdpa', timeout=1)

            def process(command, directory, **kwargs):
                spec = json.loads((directory / 'spec.json').read_text(encoding='utf-8'))
                Path(spec['output']).write_text(json.dumps({'results': [{'aligned': [
                    {'id': 0, 'line': 0, 'text': 'testo riservato', 'start': 0, 'end': 1}]}]}), encoding='utf-8')
                return {'state': 'complete', 'wallSeconds': .1}

            with patch.object(benchmark, 'measured_process', side_effect=process):
                result = benchmark.benchmark(args)
            public = json.dumps(result)
            for private in (str(work), source.name, lyrics.name, 'testo riservato'):
                self.assertNotIn(private, public)
            self.assertEqual(source.read_bytes(), b'fixture')
            self.assertEqual(result['state'], 'complete')
            args.output = work / 'changed-report'

            def changed(command, directory, **kwargs):
                source.write_bytes(b'changed-during-worker')
                return {'state': 'complete', 'wallSeconds': .1}

            with patch.object(benchmark, 'measured_process', side_effect=changed):
                result = benchmark.benchmark(args)
            self.assertEqual(result['state'], 'failed')
            self.assertEqual(result['results'][0]['measurement']['state'], 'input-changed')
            self.assertNotIn('repetitions', result['results'][0])

    def test_original_offsets_repetitions_unicode_and_headings_survive(self):
        text = "[RITORNELLO]\r\nCittà, l’amore!\n\nCittà 123 😊"
        words = alignment.words(text)
        self.assertEqual([w['text'] for w in words], ['Città', 'l’amore', 'Città', '123'])
        self.assertEqual([w['line'] for w in words], [1, 1, 3, 3])
        self.assertEqual(len(set(w['id'] for w in words)), 4)
        for word in words:
            self.assertEqual(text[word['charStart']:word['charEnd']], word['text'])
            self.assertIsNone(word['start'])

    def test_ctc_requires_blank_between_identical_characters(self):
        emissions = np.log(np.array([[.01, .99], [.99, .01], [.01, .99]]))
        self.assertEqual(alignment.ctc_path(emissions, [1, 1]), [(0, 1), (2, 3)])
        with self.assertRaises(ValueError):
            alignment.ctc_path(emissions[:2], [1, 1])

    def test_coverage_does_not_hide_bad_boundaries_or_missing_lines(self):
        words = [{'line': 0, 'start': 10, 'end': 11}, {'line': 1, 'start': None, 'end': None}]
        refs = [{'line': 0, 'start': 0, 'end': 1}, {'line': 1, 'start': 2, 'end': 3}]
        result = alignment.summary(words, refs)
        self.assertEqual(result['coverage'], .5)
        self.assertEqual(result['lineBoundaryErrors']['medianMs'], 10000)
        self.assertEqual(result['measuredLineCount'], 1)
        self.assertFalse(result['wordBoundaryAccuracyMeasured'])

    def test_srt_without_blank_separator_keeps_every_occurrence(self):
        source = '<pre>1\n00:00:01,250 --> 00:00:02,500\nCittà\n2\n00:00:03,000 --> 00:00:04,000\nCittà</pre>'
        result = subtitles(source)
        self.assertEqual(len(result), 2)
        self.assertEqual(result[0]['start'], 1.25)
        self.assertEqual(result[1]['text'], 'Città')

    def test_word_reference_uses_occurrence_id_and_counts_unaligned_words(self):
        words = [{'id': 1, 'line': 0, 'start': 1, 'end': 2},
                 {'id': 2, 'line': 1, 'start': None, 'end': None}]
        refs = [{'id': 1, 'start': 1.1, 'end': 2.1}, {'id': 2, 'start': 3, 'end': 4}]
        result = alignment.summary(words, [], refs)
        self.assertEqual(result['wordReferenceCount'], 2)
        self.assertEqual(result['measuredWordCount'], 1)
        self.assertAlmostEqual(result['wordBoundaryErrors']['p95Ms'], 100)

    def test_invalid_intervals_never_inflate_coverage_or_reference_accuracy(self):
        invalid = [(1, None), (2, 1), (0, float('nan')), (0, float('inf')), (False, 1)]
        output = [{'id': i, 'line': 0, 'start': a, 'end': b} for i, (a, b) in enumerate(invalid)]
        result = alignment.summary(output, [{'line': 0, 'start': 0, 'end': 10}],
                                   [{'id': i, 'start': i, 'end': i + 1} for i in range(len(output))])
        self.assertEqual(result['coverage'], 0)
        self.assertEqual(result['measuredLineCount'], 0)
        self.assertEqual(result['untimedReferenceWords'], len(output))
        self.assertIsNone(result['wordBoundaryErrors']['p95Ms'])

    def test_references_reject_wrong_occurrences_and_contradictory_negatives(self):
        output = [dict(alignment.words('qui qui')[0], start=1, end=2)]
        ref = {'id': 0, 'text': 'qui', 'start': 1, 'end': 2}
        for refs, absent in [([ref, ref], []), ([dict(ref, id=1)], []),
                             ([dict(ref, text='altro')], []), ([dict(ref, end=float('nan'))], []),
                             ([ref], [0]), ([], [9]), ([], [0, 0])]:
            with self.subTest(refs=refs, absent=absent), self.assertRaises(ValueError):
                alignment.summary(output, [], refs, absent)
        with self.assertRaises(ValueError):
            alignment.summary(output, [{'line': 0, 'start': 1, 'end': 0}])

    def test_missing_line_endpoints_are_not_replaced_with_inner_words(self):
        output = alignment.words('uno due tre')
        output[1].update(start=1, end=2)
        result = alignment.summary(output, [{'line': 0, 'start': 0, 'end': 3}])
        self.assertEqual(result['measuredLineCount'], 0)
        self.assertEqual(result['fullyTimedLineCount'], 0)
        self.assertEqual(result['partiallyTimedLineCount'], 1)
        output[0].update(start=0, end=.5)
        output[-1].update(start=2, end=3)
        output[1].update(start=None, end=None)
        result = alignment.summary(output, [{'line': 0, 'start': 0, 'end': 3}])
        self.assertEqual(result['measuredLineCount'], 1)
        self.assertEqual(result['fullyTimedLineCount'], 0)
        self.assertEqual(result['perLine'][0]['timedWords'], 2)

    def test_prefix_text_selection_uses_only_ctc_and_preserves_lyrics(self):
        text = 'Uno, due!\nTre quattro'
        guide = alignment.words(text)
        for i, word in enumerate(guide):
            word.update(start=i, end=i + .5)
        selected, count = prefix.select_prefix(text, guide, 2)
        self.assertEqual(selected, 'Uno, due')
        self.assertEqual(count, 2)
        guide[0]['text'] = 'diverso'
        with self.assertRaises(ValueError):
            prefix.select_prefix(text, guide, 2)

    def test_reference_gaps_are_unknown_with_sparse_references_and_do_not_retime_words(self):
        output = alignment.words('uno due')
        output[0].update(start=0, end=.5)
        output[1].update(start=4, end=4.5)
        snapshot = json.dumps(output)
        refs = [{'id': 0, 'start': 1, 'end': 1.5}, {'id': 1, 'start': 4, 'end': 4.5}]
        result = alignment.summary(output, [], refs)
        self.assertEqual(result['referenceGapCount'], 2)
        self.assertEqual(result['timedWordMidpointsInReferenceGaps'], 1)
        self.assertIsNone(alignment.summary(output, [], refs[:1])['referenceGapCount'])
        self.assertEqual(json.dumps(output), snapshot)

    def test_manual_references_and_mismatch_keep_original_occurrences(self):
        text = 'uno due tre quattro cinque\nuno due tre quattro cinque'
        tokens = [w['text'] for w in alignment.words(text)]
        rows = [{'word_start': i, 'word_end': i + .5} for i in range(len(tokens))]
        refs = jamendo.references(text, tokens, rows)
        changed, remapped, absent = jamendo.mismatch(text, refs)
        output = alignment.words(changed)
        self.assertEqual(len(absent), 10)  # quattro sostituzioni e sei parole aggiunte
        self.assertEqual(len(remapped), 6)
        for ref in remapped:
            self.assertEqual(output[ref['id']]['text'], ref['text'])
        result = alignment.summary(output, [], remapped, absent)
        self.assertEqual(result['timedAbsentWords'], 0)
        output[absent[0]].update(start=20, end=21)
        result = alignment.summary(output, [], remapped, absent)
        self.assertEqual(result['timedAbsentWords'], 1)
        with self.assertRaises(ValueError):
            jamendo.references(text, tokens[::-1], rows)

    def test_corpus_tampering_is_rejected_without_network(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            path = root / 'source'
            path.write_bytes(b'fixture')
            catalog = {'files': [{'path': 'source', 'size': 7, 'sha256': jamendo.sha256(path)}]}
            with patch.object(jamendo.urllib.request, 'build_opener', side_effect=AssertionError('network')):
                jamendo.verify_sources(root, catalog)
                path.write_bytes(b'changed')
                with self.assertRaises(ValueError):
                    jamendo.verify_sources(root, catalog)

    def test_manifest_changes_cannot_relabel_an_inference_and_references_stay_outside_worker(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            audio, lyrics, manifest = root / 'source.wav', root / 'text.txt', root / 'manifest.json'
            audio.write_bytes(b'fixture')
            lyrics.write_text('uno', encoding='utf-8')
            case = {'audio': str(audio), 'lyrics': str(lyrics), 'language': 'it', 'evidence': 'fixture',
                    'wordReferences': [{'id': 0, 'text': 'uno', 'start': 1, 'end': 2}],
                    'referenceProvenance': 'independent-review'}
            manifest.write_text(json.dumps({'cases': [case]}), encoding='utf-8')
            args = argparse.Namespace(output=root / 'out', manifest=manifest, models=root / 'models',
                                      python=Path(sys.executable), repeat=1, engines=['ctc'], attention='sdpa', timeout=1)

            def mutate(command, directory, **kwargs):
                spec = json.loads((directory / 'spec.json').read_text(encoding='utf-8'))
                for key in ('wordReferences', 'lineReferences', 'expectedAbsentWordIds', 'referenceProvenance'):
                    self.assertNotIn(key, spec)
                manifest.write_text('{}', encoding='utf-8')
                return {'state': 'complete', 'wallSeconds': .1}

            with patch.object(benchmark, 'measured_process', side_effect=mutate):
                result = benchmark.benchmark(args)
            self.assertEqual(result['results'][0]['measurement']['state'], 'manifest-changed')
            self.assertNotIn('repetitions', result['results'][0])

    def test_reference_only_regions_do_not_become_a_runtime_gate(self):
        output = alignment.words('uno due tre quattro cinque sei')
        refs = [{'id': i, 'start': i, 'end': i + .5} for i in range(6)]
        for word, ref in zip(output, refs):
            word.update(start=ref['start'], end=ref['end'])
        quality = alignment.summary(output, [{'line': 0, 'start': 0, 'end': 5.5}], refs)
        result = audit.audit(quality)
        self.assertEqual(result['referenceAudit'], 'utilizzabile-solo-secondo-riferimenti')
        self.assertFalse(result['operationallyAcceptable'])
        # Un confine fuori bersaglio interrompe la regione, non viene interpolato.
        output[2]['end'] += 1
        result = audit.audit(alignment.summary(output, [], refs))
        self.assertEqual(result['oracleRunsAtLeastFiveWords'], [])
        self.assertEqual(result['referenceAudit'], 'fallito')
        result = audit.audit(alignment.summary(output, [], refs[:-1], [5]))
        self.assertEqual(result['referenceAudit'], 'fallito-mismatch')
        self.assertEqual(audit.audit(alignment.summary(output, []))['referenceAudit'], 'non-valutabile')
        # Poche parole corrette non rendono parziale un risultato globalmente errato.
        output = alignment.words('qui ' * 100)
        refs = [{'id': i, 'start': i, 'end': i + .5} for i in range(100)]
        for i, word in enumerate(output):
            word.update(start=i + (0 if i < 5 else 20), end=i + .5 + (0 if i < 5 else 20))
        result = audit.audit(alignment.summary(output, [], refs))
        self.assertEqual(result['oracleRunsAtLeastFiveWords'][0]['words'], 5)
        self.assertEqual(result['referenceAudit'], 'fallito')

    def test_rescoring_keeps_measured_cost_and_rejects_changed_references(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            audio, lyrics, manifest = root / 'audio.wav', root / 'lyrics.txt', root / 'manifest.json'
            audio.write_bytes(b'fixture')
            lyrics.write_text('nome privato', encoding='utf-8')
            case = {'audio': str(audio), 'lyrics': str(lyrics),
                    'lineReferences': [{'line': 0, 'start': 0, 'end': 2}]}
            manifest.write_text(json.dumps({'cases': [case]}), encoding='utf-8')
            measured = root / 'measured'
            work = measured / 'case-001-ctc-it-1'
            work.mkdir(parents=True)
            output = alignment.words('nome privato')
            output[1].update(start=1, end=2)
            benchmark.save(work / 'result.json', {'results': [{'aligned': output}]})
            raw = {'state': 'complete', 'manifestHash': catalog.sha256(manifest), 'results': [
                {'case': 'case-001', 'model': 'ctc-it', 'processRepetition': 1,
                 'inputHash': catalog.sha256(audio), 'lyricsHash': catalog.sha256(lyrics),
                 'measurement': {'state': 'complete', 'wallSeconds': 123.4},
                 'repetitions': [{'inferenceSeconds': 120, 'quality': {}}]}]}
            benchmark.save(measured / 'benchmark.json', raw)
            result = rescore.rescore(manifest, measured, root / 'rescored.json')
            self.assertEqual(result['results'][0]['measurement']['wallSeconds'], 123.4)
            self.assertEqual(result['results'][0]['repetitions'][0]['quality']['measuredLineCount'], 0)
            self.assertFalse(result['rescoring']['inferenceRepeated'])
            for private in ('nome privato', str(root), str(audio)):
                self.assertNotIn(private, json.dumps(result))
            manifest.write_text('{}', encoding='utf-8')
            with self.assertRaises(ValueError):
                rescore.rescore(manifest, measured, root / 'changed.json')

    def test_signed_research_catalog_and_consent(self):
        data = catalog.catalog()
        self.assertEqual(set(data['models']), {'ctc-it', 'ctc-en', 'qwen'})
        self.assertEqual(data['models']['ctc-it']['declaredLicense'], 'cc-by-nc-4.0')
        with tempfile.TemporaryDirectory() as temporary:
            target = Path(temporary) / 'missing'
            with self.assertRaises(ValueError):
                catalog.install(target)
            self.assertFalse(target.exists())
            for name in ('catalog.json', 'catalog.sig'):
                (Path(temporary) / name).write_bytes((catalog.ASSETS / name).read_bytes())
            payload = Path(temporary) / 'catalog.json'
            payload.write_bytes(payload.read_bytes().replace(b'ctc-en', b'ctc-xx'))
            with patch.object(catalog, 'ASSETS', Path(temporary)), self.assertRaises(Exception):
                catalog.catalog()

    def test_download_redirects_reject_foreign_hosts_and_credentials(self):
        for url in ('https://huggingface.co.evil.test/a', 'http://huggingface.co/a',
                    'https://user@huggingface.co/a', 'https://huggingface.co:444/a'):
            with self.assertRaises(ValueError):
                catalog.validate_url(url)

    def test_controlled_dtw_preserves_identity_and_is_not_a_quality_gate(self):
        sequence = np.eye(12)
        path, cost = controls.constrained_dtw(sequence, sequence)
        self.assertEqual(path, [(i, i) for i in range(12)])
        self.assertEqual(cost, 0)

    @unittest.skipUnless(sys.platform == 'win32', 'Job Object Windows')
    def test_fast_final_output_cannot_escape_disk_and_log_measurement(self):
        with tempfile.TemporaryDirectory() as temporary:
            work = Path(temporary)
            script = work / 'output.py'
            script.write_text("import sys\nsys.stdout.write('x' * (1024 * 1024 + 1))\n", encoding='utf-8')
            result = benchmark.measured_process([sys.executable, '-I', str(script)], work, timeout=10)
            self.assertEqual(result['state'], 'budget')
            self.assertGreater(result['peakWorkBytes'], 1024 * 1024)

    @unittest.skipUnless(sys.platform == 'win32', 'Job Object Windows')
    def test_timeout_really_stops_worker_and_child(self):
        import psutil
        with tempfile.TemporaryDirectory() as temporary:
            work = Path(temporary)
            script = work / 'child.py'
            script.write_text("import subprocess,sys,time\nfrom pathlib import Path\n"
                              "p=subprocess.Popen([sys.executable,'-c','import time; time.sleep(60)'])\n"
                              "Path('pid').write_text(str(p.pid))\ntime.sleep(60)\n", encoding='utf-8')
            result = benchmark.measured_process([sys.executable, '-I', str(script)], work, timeout=1)
            self.assertEqual(result['state'], 'timeout')
            self.assertGreater(result['peakRSSBytes'], 0)
            self.assertFalse(psutil.pid_exists(int((work / 'pid').read_text())))

    @unittest.skipUnless(sys.platform == 'win32', 'Audit rete del worker Python')
    def test_worker_network_is_denied_without_attempting_a_connection(self):
        with tempfile.TemporaryDirectory() as temporary:
            work = Path(temporary)
            script = work / 'network.py'
            module = Path(alignment.__file__).resolve().parents[1]
            script.write_text(f"import sys,socket\nsys.path.insert(0,{str(module)!r})\n"
                              "from vocalsheet_audio.worker import deny_network\nsys.addaudithook(deny_network)\n"
                              "socket.getaddrinfo('example.invalid',443)\n", encoding='utf-8')
            result = benchmark.measured_process([sys.executable, '-I', str(script)], work, timeout=10)
            self.assertEqual(result['state'], 'failed')
            self.assertIn('non consentito', (work / 'process.log').read_text(encoding='utf-8'))


if __name__ == '__main__':
    unittest.main()
