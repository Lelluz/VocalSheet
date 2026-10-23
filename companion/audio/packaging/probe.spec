# Bundle cartella: il motore è incluso, i pesi sono installati separatamente.
from pathlib import Path
from importlib import metadata
import os
from PyInstaller.utils.hooks import collect_all, collect_submodules, copy_metadata

root = Path(SPECPATH).parent
datas = [(str(root / 'vocalsheet_audio' / 'assets'), 'vocalsheet_audio/assets')]
binaries = []
if os.environ.get('VOCALSHEET_MSVC_REDIST_DIR'):
    redist = Path(os.environ['VOCALSHEET_MSVC_REDIST_DIR'])
    for relative in ('x64/Microsoft.VC143.CRT/msvcp140.dll', 'x64/Microsoft.VC143.CRT/msvcp140_1.dll',
                     'x64/Microsoft.VC143.CRT/msvcp140_atomic_wait.dll', 'x64/Microsoft.VC143.OpenMP/vcomp140.dll'):
        binaries.append((str(redist / relative), '.'))
hidden = []
for package in ('audio_separator', 'imageio_ffmpeg', 'rotary_embedding_torch'):
    data, binary, imports = collect_all(package)
    datas += data
    binaries += binary
    hidden += imports
for package in ('audio-separator', 'imageio-ffmpeg', 'soundfile', 'onnxruntime'):
    datas += copy_metadata(package)
hidden += collect_submodules('librosa')
hidden += ['tkinter', 'audioread', 'aifc', 'sunau', 'chunk']
# Torchvision 0.29 usa nomi *_stable; l'hook corrente cerca ancora _C.
vision = Path(metadata.distribution('torchvision').locate_file('torchvision'))
binaries += [(str(path), 'torchvision') for path in vision.glob('*.pyd')]
a = Analysis([str(root / 'entry.py')], pathex=[str(root)], datas=datas, binaries=binaries,
             hiddenimports=hidden, excludes=['pytest', 'IPython', 'matplotlib', 'torchaudio', 'tensorboard'])
pyz = PYZ(a.pure)
desktop = EXE(pyz, a.scripts, [], exclude_binaries=True, name='VocalSheet Audio', console=False, upx=False)
console = EXE(pyz, a.scripts, [], exclude_binaries=True, name='VocalSheet Audio Probe', console=True, upx=False)
bundle = COLLECT(desktop, console, a.binaries, a.datas, name='VocalSheetAudioProbe', upx=False)
