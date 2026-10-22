"""Entry point esplicito per Python isolato e bundle PyInstaller."""

from pathlib import Path
import sys
import time

if not getattr(sys, 'frozen', False):
    sys.path.insert(0, str(Path(__file__).resolve().parent))

if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--worker':
        if sys.stdout is None or sys.stderr is None:
            sys.stdout = sys.stderr = (Path(sys.argv[2]).parent / 'engine.log').open('a', encoding='utf-8')
        gate = Path(sys.argv[2]).parent / 'go'
        deadline = time.monotonic() + 15
        while not gate.is_file():
            if time.monotonic() >= deadline:
                sys.exit(2)
            time.sleep(0.05)
        from vocalsheet_audio.worker import main
        sys.exit(main(sys.argv[2]))
    from vocalsheet_audio.cli import main
    sys.exit(main())
