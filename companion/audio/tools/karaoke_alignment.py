"""Prototipo offline audio+testo integrale; non è un worker del prodotto.

Il supervisore avvia questo file con -I, ambiente privato e Job Object esistenti.
Nessun tempo di riferimento entra nell'allineatore.
"""

import argparse
import json
import math
from pathlib import Path
import re
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from karaoke_catalog import catalog, sha256, verify
from vocalsheet_audio.worker import deny_network


def words(text):
    result = []
    offset = 0
    for line, content in enumerate(text.splitlines(keepends=True)):
        if not re.fullmatch(r'\s*\[[^\]]+\]\s*', content):
            for match in re.finditer(r"[^\W_]+(?:['’][^\W_]+)*", content, re.UNICODE):
                result.append({'id': len(result), 'line': line, 'charStart': offset + match.start(),
                               'charEnd': offset + match.end(), 'text': match.group(),
                               'start': None, 'end': None})
        offset += len(content)
    return result


def ctc_path(emission, tokens, blank=0):
    """Viterbi CTC globale, blank espliciti e ripetizioni; RAM O(T*N) uint8."""
    import numpy as np
    if not tokens or len(emission) < len(tokens):
        raise ValueError('Testo vuoto o troppo lungo per i frame disponibili.')
    labels = np.full(2 * len(tokens) + 1, blank, dtype=np.int64)
    labels[1::2] = tokens
    skip = np.zeros(len(labels), dtype=bool)
    skip[2:] = (labels[2:] != blank) & (labels[2:] != labels[:-2])
    previous = np.full(len(labels), -np.inf)
    previous[0] = emission[0, blank]
    previous[1] = emission[0, tokens[0]]
    history = np.zeros((len(emission), len(labels)), dtype=np.uint8)
    for frame in range(1, len(emission)):
        advance = np.r_[-np.inf, previous[:-1]]
        jump = np.where(skip, np.r_[-np.inf, -np.inf, previous[:-2]], -np.inf)
        choices = np.stack((previous, advance, jump))
        history[frame] = choices.argmax(axis=0)
        previous = choices.max(axis=0) + emission[frame, labels]
    state = len(labels) - (1 if previous[-1] >= previous[-2] else 2)
    if not math.isfinite(float(previous[state])):
        raise ValueError('Nessun percorso CTC completo.')
    spans = [[] for _ in tokens]
    for frame in range(len(emission) - 1, -1, -1):
        if state % 2:
            spans[state // 2].append(frame)
        state -= int(history[frame, state])
    return [(min(s), max(s) + 1) if s else None for s in spans]


class CTC:
    def __init__(self, directory):
        import torch
        from transformers import AutoModelForCTC, AutoProcessor
        self.torch = torch
        self.processor = AutoProcessor.from_pretrained(str(directory), local_files_only=True, trust_remote_code=False)
        self.model = AutoModelForCTC.from_pretrained(str(directory), local_files_only=True,
                                                   trust_remote_code=False).to('cpu').eval()
        self.vocab = self.processor.tokenizer.get_vocab()

    def align(self, audio, text, language):
        original = words(text)
        characters, owners = [], []
        for word in original:
            normalized = word['text'].upper() if 'A' in self.vocab else word['text'].lower()
            normalized = normalized.replace('’', "'")
            # Punteggiatura esclusa soltanto nella copia per il modello.
            normalized = ''.join(c for c in normalized if c.isalnum())
            if not normalized or any(c not in self.vocab for c in normalized):
                continue
            if characters:
                characters.append('|')
                owners.append(None)
            characters.extend(normalized)
            owners.extend([word['id']] * len(normalized))
        started = time.monotonic()
        inputs = self.processor(audio, sampling_rate=16000, return_tensors='pt')
        with self.torch.inference_mode():
            logits = self.model(**inputs).logits[0].float().log_softmax(-1).numpy()
        inference = time.monotonic() - started
        started = time.monotonic()
        spans = ctc_path(logits, [self.vocab[c] for c in characters], self.processor.tokenizer.pad_token_id)
        step = len(audio) / 16000 / len(logits)
        for index, span in zip(owners, spans):
            if index is None or span is None:
                continue
            word = original[index]
            start, end = span[0] * step, span[1] * step
            word['start'] = start if word['start'] is None else min(word['start'], start)
            word['end'] = end if word['end'] is None else max(word['end'], end)
        return original, inference, time.monotonic() - started


class Qwen:
    def __init__(self, directory, attention='sdpa'):
        import torch
        from qwen_asr import Qwen3ForcedAligner
        self.model = Qwen3ForcedAligner.from_pretrained(str(directory), dtype=torch.float32,
                                                       device_map='cpu', local_files_only=True,
                                                       attn_implementation=attention)
        def check_logits(module, inputs, output):
            if not torch.isfinite(output.logits).all().item():
                raise ValueError('Qwen ha prodotto logits non finiti; nessun tempo utilizzabile.')
            self.diagnostics = {'logitsMin': output.logits.min().item(),
                                'logitsMax': output.logits.max().item(),
                                'distinctArgmaxClasses': int(output.logits.argmax(-1).unique().numel())}
        self.model.model.thinker.register_forward_hook(check_logits)

    def align(self, audio, text, language):
        original = words(text)
        started = time.monotonic()
        result = self.model.align(audio=(audio, 16000), text=' '.join(w['text'] for w in original),
                                  language='Italian' if language == 'it' else 'English')[0]
        inference = time.monotonic() - started
        started = time.monotonic()
        if len(result) != len(original):
            raise ValueError('Tokenizzazione Qwen non riconciliabile: conservare le lacune.')
        for word, item in zip(original, result):
            normalize = lambda s: ''.join(c.lower() for c in s if c.isalnum())
            if normalize(word['text']) != normalize(item.text):
                raise ValueError('Qwen ha restituito un testo differente.')
            word.update(modelStart=item.start_time, modelEnd=item.end_time)
            if 0 <= item.start_time < item.end_time <= len(audio) / 16000:
                word.update(start=item.start_time, end=item.end_time)
        return original, inference, time.monotonic() - started


def boundary_statistics(errors):
    import numpy as np
    return ({key: float(np.percentile(errors, p) * 1000) if errors else None
             for key, p in [('medianMs', 50), ('p90Ms', 90), ('p95Ms', 95), ('maxMs', 100)]} |
            {'within200ms': float(np.mean(np.array(errors) <= .2)) if errors else None,
             'within400ms': float(np.mean(np.array(errors) <= .4)) if errors else None})


def summary(aligned, references, word_references=()):
    errors = []
    line_errors = []
    for ref in references:
        current = [w for w in aligned if w['line'] == ref['line'] and w['start'] is not None]
        if current:
            pair = [abs(current[0]['start'] - ref['start']), abs(current[-1]['end'] - ref['end'])]
            errors.extend(pair)
            line_errors.append({'line': ref['line'], 'startErrorMs': round(pair[0] * 1000),
                                'endErrorMs': round(pair[1] * 1000)})
    word_errors = []
    by_id = {w.get('id'): w for w in aligned}
    if len(by_id) != len(aligned) and word_references:
        raise ValueError('ID di parola duplicati: riferimenti ambigui.')
    measured_words = 0
    for ref in word_references:
        word = by_id.get(ref['id'])
        if word and word['start'] is not None:
            word_errors.extend((abs(word['start'] - ref['start']), abs(word['end'] - ref['end'])))
            measured_words += 1
    return {'words': len(aligned), 'timedWords': sum(w['start'] is not None for w in aligned),
            'coverage': sum(w['start'] is not None for w in aligned) / max(1, len(aligned)),
            'lineReferenceCount': len(references), 'measuredLineCount': len(line_errors),
            'lineBoundaryErrors': boundary_statistics(errors), 'perLine': line_errors,
            'wordBoundaryAccuracyMeasured': bool(word_errors), 'wordReferenceCount': len(word_references),
            'measuredWordCount': measured_words, 'wordBoundaryErrors': boundary_statistics(word_errors)}


def main(spec_path):
    started = time.monotonic()
    spec = json.loads(Path(spec_path).read_text(encoding='utf-8'))
    model_spec = catalog()['models'][spec['model']]
    directory = Path(spec['models']) / spec['model']
    verify(directory, model_spec)
    for name in ('audio', 'lyrics'):
        if spec.get(name + 'Hash') and sha256(spec[name]) != spec[name + 'Hash']:
            raise ValueError('Input cambiato rispetto allo snapshot del benchmark.')
    verified = time.monotonic()
    sys.addaudithook(deny_network)
    import soundfile as sf
    import torch
    torch.set_num_threads(4)
    torch.set_num_interop_threads(1)
    prepare = time.monotonic()
    audio, rate = sf.read(spec['audio'], dtype='float32')
    if rate != 16000 or audio.ndim != 1 or not 0 < len(audio) <= 600 * 16000:
        raise ValueError('Il prototipo richiede WAV mono 16k entro 600 secondi, senza troncamento.')
    with Path(spec['lyrics']).open(encoding='utf-8', newline='') as source:
        text = source.read()
    preparation = time.monotonic() - prepare
    load = time.monotonic()
    model = Qwen(directory, spec.get('attention', 'sdpa')) if spec['model'] == 'qwen' else CTC(directory)
    load = time.monotonic() - load
    results = []
    for repeat in range(spec.get('residentRepeats', 1)):
        aligned, inference, post = model.align(audio, text, spec['language'])
        # I testi e i percorsi rimangono soltanto nell'output privato.
        results.append({'residentRepetition': repeat + 1, 'inferenceSeconds': inference,
                        'postSeconds': post, 'aligned': aligned,
                        'modelDiagnostics': getattr(model, 'diagnostics', None)})
    output = {'loadSeconds': load, 'prepareSeconds': preparation,
              'verificationSeconds': verified - started, 'importSeconds': prepare - verified,
              'workerSeconds': time.monotonic() - started, 'results': results}
    Path(spec['output']).write_text(json.dumps(output, ensure_ascii=False, allow_nan=False), encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('spec', type=Path)
    main(parser.parse_args().spec)
