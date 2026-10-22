import argparse
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from tools import benchmark as tool
from vocalsheet_audio.catalog import AudioError


class BenchmarkTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.directory = Path(self.temporary.name).resolve()
        self.source = self.directory / 'titolo-personale.wav'
        self.source.write_bytes(b'fixture-input')
        self.args = argparse.Namespace(output=self.directory / 'results', runtime=self.directory / 'runtime',
                                       input=[self.source], start=30, seconds=20, full=True,
                                       skip_synthetic=True, repeat=1, models=['mdx-karaoke'], consent=False)
        self.install = patch.object(tool, 'install_model')
        self.installer = self.install.start()
        self.addCleanup(self.install.stop)

    def read_report(self):
        return json.loads((self.args.output / 'benchmark.json').read_text(encoding='utf-8'))

    def test_full_inputs_are_unchanged_and_repeated_serially_with_anonymous_reports(self):
        second = self.directory / 'altro-nome-personale.mp3'
        second.write_bytes(b'fixture-second')
        self.args.input.append(second)
        self.args.repeat = 2
        self.args.models.append('bs-roformer')
        calls = []

        def run(source, output, model, **kwargs):
            current = self.read_report()
            self.assertEqual(len(current['results']), len(calls))
            self.assertEqual(current['state'], 'running')
            self.assertEqual(current['current']['model'], model)
            calls.append((source, model))
            output.write_bytes(b'fixture-result')
            return {'phase': 'ready', 'source': {'hash': hashlib.sha256(source.read_bytes()).hexdigest()},
                    'result': {'duration': 65}, 'measurement': {'wallSeconds': 1}}

        with patch.object(tool.Runner, 'run', side_effect=run), patch.object(tool, 'convert', side_effect=AssertionError('estrazione indesiderata')):
            report = tool.benchmark(self.args)
        self.assertEqual(calls, [(source, model) for model in self.args.models for source in (self.source, second) for _ in range(2)])
        self.assertEqual(report['state'], 'complete')
        self.assertEqual(report['plannedRuns'], 8)
        self.assertEqual(self.source.read_bytes(), b'fixture-input')
        self.assertEqual(second.read_bytes(), b'fixture-second')
        self.assertEqual(len(list(self.args.output.glob('*.mp3'))), 8)
        serialized = json.dumps(report)
        for private in (self.source.name, second.name, str(self.directory)):
            self.assertNotIn(private, serialized)
        self.assertFalse(report['cleanWindowsTested'])
        self.assertFalse(report['coldSystemCacheTested'])
        self.assertFalse(report['musicalListeningReviewed'])

    def test_failure_retains_measurements_continues_and_exits_unsuccessfully(self):
        self.args.repeat = 2
        error = AudioError('TIMEOUT', f'Informazione privata: {self.source}')
        error.measurement = {'wallSeconds': 1800, 'peakTreeRSSBytes': 1234}
        with patch.object(tool.Runner, 'run', side_effect=[error, {'phase': 'ready'}]):
            report = tool.benchmark(self.args)
        self.assertEqual(report['state'], 'failed')
        self.assertEqual(len(report['results']), 2)
        self.assertEqual(report['results'][0]['measurement'], error.measurement)
        self.assertEqual(report['results'][0]['error'], 'TIMEOUT')
        self.assertNotIn(self.source.name, json.dumps(report))
        with patch.object(tool, 'benchmark', return_value=report):
            self.assertEqual(tool.main([str(self.args.output)]), 1)

    def test_interruption_preserves_previous_results_and_does_not_start_more_workers(self):
        self.args.repeat = 3
        with patch.object(tool.Runner, 'run', side_effect=[{'phase': 'ready'}, KeyboardInterrupt()]) as run:
            report = tool.benchmark(self.args)
        self.assertEqual(run.call_count, 2)
        self.assertEqual(report['state'], 'interrupted')
        self.assertEqual(report['results'][0]['phase'], 'ready')
        self.assertEqual(report['results'][1]['error'], 'INTERRUPTED')
        self.assertEqual(self.read_report(), report)
        with patch.object(tool, 'benchmark', return_value=report):
            self.assertEqual(tool.main([str(self.args.output)]), 130)

    def test_model_consent_failure_leaves_an_honest_report(self):
        self.installer.side_effect = AudioError('CONSENT', 'Non incluso nel report')
        with patch.object(tool.Runner, 'run') as run:
            report = tool.benchmark(self.args)
        run.assert_not_called()
        self.assertEqual(report['state'], 'failed')
        self.assertEqual(report['error'], 'CONSENT')
        self.assertEqual(report['failure'], {'model': 'mdx-karaoke', 'phase': 'install'})
        self.assertEqual(self.read_report(), report)

    def test_existing_output_is_never_reused(self):
        self.args.output.mkdir()
        sentinel = self.args.output / 'benchmark.json'
        sentinel.write_text('preservare')
        with self.assertRaises(ValueError):
            tool.benchmark(self.args)
        self.assertEqual(sentinel.read_text(), 'preservare')
        self.installer.assert_not_called()

    def test_invalid_configuration_and_repository_paths_are_rejected_before_writes(self):
        invalid = [('input', []), ('input', [tool.root / 'README.md']),
                   ('repeat', 0), ('repeat', 6), ('start', float('nan')),
                   ('start', float('inf')), ('seconds', 61), ('seconds', 1),
                   ('runtime', tool.root / 'runtime'), ('output', tool.root / 'benchmarks' / 'new')]
        for name, value in invalid:
            with self.subTest(name=name, value=value):
                original = getattr(self.args, name)
                setattr(self.args, name, value)
                with self.assertRaises(ValueError):
                    tool.benchmark(self.args)
                setattr(self.args, name, original)
                self.assertFalse(self.args.output.exists())
        self.installer.assert_not_called()

    def test_default_excerpt_remains_limited_and_uses_private_numbered_copies(self):
        self.args.full = False
        conversions = []

        def convert(executable, arguments):
            conversions.append(arguments)
            Path(arguments[-1]).write_bytes(b'excerpt')

        with patch.object(tool, 'ffmpeg_path', return_value='private-ffmpeg'), patch.object(tool, 'convert', side_effect=convert), \
                patch.object(tool.Runner, 'run', return_value={'phase': 'ready'}) as run:
            report = tool.benchmark(self.args)
        self.assertEqual(report['state'], 'complete')
        self.assertEqual(conversions[0][conversions[0].index('-t') + 1], '20')
        self.assertEqual(run.call_args.args[0], self.args.output / 'authorized.wav')
        self.assertEqual(self.source.read_bytes(), b'fixture-input')


if __name__ == '__main__':
    unittest.main()
