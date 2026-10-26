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
