"""Worker CPU isolato: configurazione privata del supervisore, nessuna API web."""

import importlib.resources
import json
import logging
import os
from pathlib import Path
import subprocess
import sys
import time

from .catalog import AudioError, digest, load_catalog, verified_model
from . import VERSION

MAX_INPUT = 100 * 1024 ** 2
MAX_SECONDS = 600
MAX_OUTPUT = 32 * 1024 ** 2
MAX_INTERMEDIATE = 512 * 1024 ** 2
MEMORY_LIMIT = 8 * 1024 ** 3
TIMEOUT = 1800
FFMPEG_NAME = 'ffmpeg-win-x86_64-v7.1.exe'
FFMPEG_HASH = '2ce797a0f88d7f067180338fb227f7b1928ea727bd9a4d7a1d022f7c52af71a3'


def ffmpeg_path():
    path = Path(str(importlib.resources.files('imageio_ffmpeg'))) / 'binaries' / FFMPEG_NAME
    if not path.is_file() or digest(path) != FFMPEG_HASH:
        raise AudioError('CODEC', 'Il convertitore privato manca o non supera la verifica. Reinstalla il componente.')
    return path


def event(work, phase, **data):
    payload = {'phase': phase, **data}
    temporary = work / 'status.tmp'
    temporary.write_text(json.dumps(payload, ensure_ascii=False), encoding='utf-8')
    os.replace(temporary, work / 'status.json')


def convert(executable, arguments):
    flags = subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0
    result = subprocess.run([str(executable), '-nostdin', '-hide_banner', '-loglevel', 'error', *arguments],
                            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            creationflags=flags, check=False)
    if result.returncode:
        raise AudioError('FORMAT', 'Conversione audio non riuscita: file non valido o processo interrotto.')


def deny_network(name, args):
    if name in ('socket.connect', 'socket.connect_ex', 'socket.getaddrinfo'):
        raise AudioError('OFFLINE', 'Il motore ha tentato un accesso di rete non consentito.')


def run(spec):
    started = time.monotonic()
    work = Path(spec['work'])
    model_id = spec['model']
    model = load_catalog()['models'][model_id]
    model_dir = Path(spec['modelDirectory'])
    event(work, 'prepare')
    if not verified_model(model_dir, model):
        raise AudioError('MODEL_HASH', 'Modello mancante, incompleto o corrotto.')
    source = work / ('input' + spec['extension'])
    if not 0 < source.stat().st_size <= MAX_INPUT or digest(source) != spec['sourceHash']:
        raise AudioError('INPUT_HASH', 'La copia della sorgente non è completa.')
    executable = ffmpeg_path()
    # Blocca anche i download impliciti di libreria/configurazione durante l'inferenza.
    sys.addaudithook(deny_network)
    decoded = work / 'decoded.wav'
    max_seconds = min(spec.get('maxSeconds', MAX_SECONDS), MAX_SECONDS)
    convert(executable, ['-xerror', '-err_detect', 'explode', '-protocol_whitelist', 'file,pipe', '-f', 'mp3' if spec['extension'] == '.mp3' else 'wav',
                         '-i', str(source), '-map', '0:a:0', '-t', str(max_seconds + 1), '-ac', '2', '-ar', '44100',
                         '-c:a', 'pcm_s16le', '-f', 'wav', '-n', str(decoded)])
    import soundfile as sf
    info = sf.info(decoded)
    if not 0 < info.duration <= max_seconds:
        raise AudioError('DURATION', f'La traccia supera il limite di {max_seconds // 60} minuti.')
    if info.channels != 2 or info.samplerate != 44100:
        raise AudioError('FORMAT', 'Preparazione audio non riuscita.')
    import torch
    from audio_separator.separator import Separator

    class OfflineCPUSeparator(Separator):
        def setup_accelerated_inferencing_device(self):
            self.torch_device = torch.device('cpu')
            self.torch_device_cpu = self.torch_device
            self.torch_device_mps = None
            self.onnx_execution_provider = ['CPUExecutionProvider']

        def download_model_files(self, filename):
            if filename != model['filename']:
                raise AudioError('MODEL', 'Modello non consentito.')
            return filename, model['architecture'], model['label'], str(model_dir / filename), model.get('config')

        def load_model_data_using_hash(self, path):
            if model_id != 'mdx-karaoke':
                raise AudioError('MODEL', 'Configurazione non riconosciuta.')
            return dict(model['parameters'])

        def download_file_if_not_exists(self, *args, **kwargs):
            raise AudioError('OFFLINE', 'Il download implicito del motore è disabilitato.')

    torch.set_num_threads(4)
    torch.set_num_interop_threads(1)
    # Nel candidato RoFormer la YAML chiama l'accompagnamento "other"; non
    # assumere il nome UVR "Instrumental" e scoprire l'errore dopo il calcolo.
    output_stem = 'other' if model_id == 'bs-roformer' else 'Instrumental'
    separator = OfflineCPUSeparator(model_file_dir=str(model_dir), output_dir=str(work), output_format='WAV',
                                    use_soundfile=True, output_single_stem=output_stem, log_level=logging.ERROR,
                                    mdxc_params={'segment_size': 256, 'override_model_segment_size': False,
                                                 'batch_size': 1, 'overlap': 2, 'pitch_shift': 0})
    load_started = time.monotonic()
    separator.load_model(model['filename'])
    if output_stem.lower() not in (separator.model_instance.primary_stem_name.lower(), separator.model_instance.secondary_stem_name.lower()):
        raise AudioError('MODEL_CONFIG', 'La configurazione non espone lo stem strumentale atteso.')
    load_seconds = time.monotonic() - load_started
    event(work, 'separate', device='CPU')
    inference_started = time.monotonic()
    outputs = separator.separate(str(decoded))
    inference_seconds = time.monotonic() - inference_started
    if len(outputs) != 1:
        raise AudioError('OUTPUT', 'Il separatore non ha prodotto una singola base.')
    stem = Path(outputs[0])
    if not stem.is_absolute():
        stem = work / stem
    if stem.resolve().parent != work.resolve() or not stem.is_file():
        raise AudioError('OUTPUT', 'Percorso del risultato non valido.')
    stem_info = sf.info(stem)
    if stem_info.channels != 2 or abs(stem_info.duration - info.duration) > 0.1:
        raise AudioError('OUTPUT', 'Durata o canali del risultato non validi.')
    event(work, 'convert')
    result = work / 'result.mp3'
    convert(executable, ['-protocol_whitelist', 'file,pipe', '-f', 'wav', '-i', str(stem), '-map', '0:a:0',
                         '-map_metadata', '-1', '-ac', '2', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '256k',
                         '-write_xing', '0', '-id3v2_version', '3', '-f', 'mp3', '-n', str(result)])
    if not 0 < result.stat().st_size <= MAX_OUTPUT:
        raise AudioError('OUTPUT', 'La base supera il limite di uscita del prototipo.')
    # Nessun confronto musicale automatico è una valutazione d'ascolto.
    event(work, 'ready', result={'size': result.stat().st_size, 'hash': digest(result), 'mime': 'audio/mpeg',
          'duration': stem_info.duration, 'channels': stem_info.channels, 'sampleRate': stem_info.samplerate},
          source={'size': source.stat().st_size, 'hash': spec['sourceHash'], 'duration': info.duration},
          derivation={'componentVersion': VERSION, 'engineVersion': '0.47.1', 'model': model_id,
                      'modelHash': model['files'][0]['sha256'], 'profile': 'cpu-fp32-mp3-256k-v1'},
          timing={'modelLoadSeconds': load_seconds, 'inferenceSeconds': inference_seconds,
                  'workerSeconds': time.monotonic() - started})


def main(spec_path):
    spec = json.loads(Path(spec_path).read_text(encoding='utf-8'))
    try:
        run(spec)
        return 0
    except Exception as error:
        code = error.code if isinstance(error, AudioError) else 'ENGINE'
        message = str(error) if isinstance(error, AudioError) else 'Il motore si è interrotto. Consulta il log locale del benchmark.'
        event(Path(spec['work']), 'error', code=code, message=message)
        import traceback
        traceback.print_exc()
        return 1
