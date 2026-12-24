"""Was the finished picture really shown after the first piece?

    python3 check_glimpse.py <folder of photographs>
    python3 check_glimpse.py --selftest

run.sh photographs the phone for some seconds from the moment the first piece is saved. One of the photographs must show the
whole picture in its own colours: every piece is compared at its own sample points with the app's two drawings of it, plain and
coloured, as check_poster.py does. On the robot's iPhone the picture is as wide as the screen; how far down it sits is found.
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

ART = Path(__file__).parent.parent / 'assets/art'
WIDE = 330  # the photographs are compared at this width
NEEDED = 0.9  # of the pieces: the picture fades in and out, and more than half of its colour counts

art = json.loads((ART / 'trellis.json').read_text(encoding='utf-8'))
size = (WIDE, round(art['h'] * WIDE / art['w']))
full = Image.open(ART / 'trellis.webp').convert('RGB').resize(size)
ink = Image.open(ART / 'trellis-ink.webp').convert('RGBA').resize(size)
plain = Image.new('RGB', size, '#f9f6ee')
plain.paste(ink, (0, 0), ink)
spots = [sorted({(min(size[0] - 1, round(x * WIDE / art['w'])), min(size[1] - 1, round(y * WIDE / art['w']))) for x, y in p['s']}) for p in art['pieces']]


def gap(a, b, at):
    return sum(abs(p - q) for xy in at for p, q in zip(a.getpixel(xy), b.getpixel(xy))) / len(at) / 3


# A piece whose print is itself almost paper-coloured can't be told apart, and is not judged.
CLEAR = [at for at in spots if gap(plain, full, at) >= 12]


def coloured(photo):
    """The share of the pieces that show their own colour, where the photograph is most like the finished picture."""
    im = photo.convert('RGB')
    im = im.resize((WIDE, round(im.size[1] * WIDE / im.size[0])))
    off = lambda y: sum(ImageStat.Stat(ImageChops.difference(im.crop((0, y, WIDE, y + size[1])), full)).sum)
    down = min(range(im.size[1] - size[1] + 1), key=off)
    here = im.crop((0, down, WIDE, down + size[1]))
    return sum(gap(here, full, at) < gap(here, plain, at) for at in CLEAR) / len(CLEAR)


def selftest():
    def screen(picture):
        s = Image.new('RGB', (WIDE, 717), '#dde5e2')
        if picture:
            s.paste(picture, (0, 137))
        return s
    one = plain.copy()  # the first piece alone, as it stands after the glimpse
    for x, y in spots[0]:
        one.putpixel((x, y), full.getpixel((x, y)))
    half = plain.copy()
    half.paste(full.crop((0, 0, WIDE, size[1] // 2)), (0, 0))
    cases = [('finished', full, True), ('fading in', Image.blend(plain, full, 0.65), True), ('barely begun', Image.blend(plain, full, 0.3), False),
             ('one piece', one, False), ('half of it', half, False), ('nothing', None, False)]
    wrong = [f'{name} {share:.2f}' for name, picture, want in cases if ((share := coloured(screen(picture))) >= NEEDED) != want]
    print(f'check_glimpse selftest: {len(CLEAR)} of {len(spots)} pieces judged, ' + (f'WRONG: {wrong}' if wrong else f'{len(cases)} samples judged right'))
    return 1 if wrong else 0


def main():
    if sys.argv[1:] == ['--selftest']:
        return selftest()
    seen = []
    for f in sorted(Path(sys.argv[1]).glob('*.jpg')):
        try:
            seen.append((f.name, coloured(Image.open(f))))
        except OSError as e:
            print(f'{f.name} could not be read: {e}')  # one cut short when the camera was stopped
    print('In colour after the first piece: ' + (' '.join(f'{n[:-4]}:{s:.0%}' for n, s in seen) or 'no photographs'))
    if not any(s >= NEEDED for _, s in seen):
        print(f'FAILED: none of {len(seen)} photographs shows the finished picture after the first piece')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
