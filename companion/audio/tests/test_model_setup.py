"""Preparazione asincrona: cache privata, consenso, annullamento e nessun download implicito."""

from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from vocalsheet_audio.catalog import AudioError
from vocalsheet_audio.model_setup import ModelSetup, model_message


class ModelSetupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.setup = ModelSetup(Path(self.temp.name))

    def tearDown(self):
        self.setup.close()
        self.temp.cleanup()

    def test_startup_check_never_downloads_and_recognizes_an_existing_verified_model(self):
        with patch('urllib.request.build_opener') as network, patch('vocalsheet_audio.model_setup.install_model') as install:
            self.setup.check()
            self.setup.thread.join(5)
            self.assertEqual(self.setup.snapshot()['status'], 'missing')
            install.assert_not_called()
            network.assert_not_called()
            with patch('vocalsheet_audio.model_setup.verified_model', return_value=True):
                self.setup.check()
                self.setup.thread.join(5)
                self.assertEqual(self.setup.snapshot()['status'], 'ready')
            install.assert_not_called()

    def test_download_progress_does_not_block_snapshots_and_cancellation_allows_retry(self):
        started = threading.Event()
        def download(root, model, **options):
            self.assertEqual(root, Path(self.temp.name))
            self.assertEqual(model, 'mdx-karaoke')
            self.assertTrue(options['consent'])
            options['progress']({'received': 25, 'total': 100})
            started.set()
            self.assertTrue(options['cancel'].wait(5))
            raise AudioError('CANCELLED', 'private diagnostic path')
        with patch('vocalsheet_audio.model_setup.install_model', side_effect=download):
            self.assertTrue(self.setup.install())
            self.assertTrue(started.wait(5))
            self.assertEqual(self.setup.snapshot(), {'status': 'downloading', 'received': 25, 'total': 100})
            self.assertFalse(self.setup.install(), 'Only one setup operation may run')
            self.assertFalse(self.setup.check())
            self.setup.close()
            self.assertEqual(self.setup.snapshot()['status'], 'cancelled')
        with patch('vocalsheet_audio.model_setup.install_model'), patch('vocalsheet_audio.model_setup.verified_model', return_value=True):
            self.setup.install()
            self.setup.thread.join(5)
            self.assertEqual(self.setup.snapshot()['status'], 'ready')

    def test_failed_or_unverified_installation_never_claims_readiness_or_exposes_paths(self):
        for error in (AudioError('MODEL_HASH', 'C:/private/model'), OSError('C:/private/cache')):
            with self.subTest(error=type(error).__name__), patch('vocalsheet_audio.model_setup.install_model', side_effect=error):
                self.setup.install()
                self.setup.thread.join(5)
                value = self.setup.snapshot()
                self.assertEqual(value['status'], 'error')
                self.assertNotIn('private', str(value) + model_message(value))
        with patch('vocalsheet_audio.model_setup.install_model'), patch('vocalsheet_audio.model_setup.verified_model', return_value=False):
            self.setup.install()
            self.setup.thread.join(5)
            self.assertEqual(self.setup.snapshot()['status'], 'missing')
