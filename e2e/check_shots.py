"""Second line against blank screens: checks the robot run's screenshots (App Pipeline/PLAYBOOK-qa.md).

    python3 check_shots.py <folder with the .png screenshots> [--not-run <flow>]

Petalday's screens are text and one picture on a plain background, so what is measured is ink: the share of
pixels that differ clearly from the screen's own background colour. A screen that drew nothing (white, black or the
splash colour) has almost none; every real Petalday screen has text. Prints every value; fails when an expected
screenshot is missing or a screen is below the floor.
"""
import re
import sys
from collections import Counter
from pathlib import Path

from PIL import Image

# A blank or splash-only screen is below 0.005; the sparsest real screen has a title, a picture outline and buttons.
FLOOR = 0.01


def expected(not_run=()):
    """Every screenshot the flows take, read from the flows themselves so the two can't drift apart (43as), less those of a
    flow that run.sh left out and has said so."""
    return sorted(n for f in (Path(__file__).parent / 'flows').glob('*.yaml') if f.stem not in not_run
                  for n in re.findall(r'^- takeScreenshot: (\S+)$', f.read_text(encoding='utf-8'), re.M))


def ink(path):
    im = Image.open(path).convert('RGB')
    im.thumbnail((300, 650))
    px = list(im.getdata())
    bg = Counter(px).most_common(1)[0][0]
    far = sum(1 for p in px if abs(p[0] - bg[0]) + abs(p[1] - bg[1]) + abs(p[2] - bg[2]) > 60)
    return far / len(px)


def main():
    folder = Path(sys.argv[1])
    not_run = [f for f in sys.argv[3:] if f] if sys.argv[2:3] == ['--not-run'] else []
    names = expected(not_run)
    for f in not_run:
        print(f'NOT RUN, so nothing is expected of it: {f}')
    found = {p.stem: p for p in folder.rglob('*.png') if 'driver-died' not in str(p)}  # a robot-driver retry's first try is not this run's screen
    bad = [] if names else ['the flows take no screenshots']
    for name in names:
        if name not in found:
            print(f'{name:26} MISSING')
            bad.append(f'{name}: no screenshot')
            continue
        share = ink(found[name])
        verdict = 'ok' if share >= FLOOR else f'BELOW {FLOOR:.2f}'
        print(f'{name:26} {share:.3f} {verdict}')
        if share < FLOOR:
            bad.append(f'{name}: ink {share:.3f}, needs {FLOOR:.2f} (blank screen?)')
    if bad:
        print('FAILED: ' + '; '.join(bad))
        sys.exit(1)
    print('Every expected screen was drawn.')


if __name__ == '__main__':
    main()
