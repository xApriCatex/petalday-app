"""Was the finished picture really shown after the first piece?

    python3 check_glimpse.py <folder with film.mp4>
    python3 check_glimpse.py --selftest

run.sh films the phone while the first piece is coloured. One of the stills of that film (four a second) must show the whole
picture in its own colours: every piece is compared at its own sample points with the app's two drawings of it, plain and
coloured, as check_poster.py does. On the robot's iPhone the picture is as wide as the screen; how far down it sits is found.
The best still is kept as finished-picture.png.
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

ART = Path(__file__).parent.parent / 'assets/art'
WIDE = 330  # the stills are compared at this width
EACH = 4  # stills a second; more than half of the colour is there for 2.5 s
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


def coloured(im):
    """The share of the pieces that show their own colour, where the still is most like the finished picture."""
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


def ffmpeg():
    """The one on the machine, or the one the workflow installs."""
    if shutil.which('ffmpeg'):
        return 'ffmpeg'
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


SMALL = 33
hint = full.resize((SMALL, round(size[1] * SMALL / WIDE)))


def unlike(im):
    """A quick, rough look: how far the still is from having the finished picture anywhere down the screen."""
    s = im.resize((SMALL, round(im.size[1] * SMALL / WIDE)))
    return min(sum(ImageStat.Stat(ImageChops.difference(s.crop((0, y, SMALL, y + hint.size[1])), hint)).sum) for y in range(s.size[1] - hint.size[1] + 1))


def stills(film):
    """The film's stills in order, WIDE across. An iPhone's screen is 2868 by 1320 here; another size only stretches the search."""
    tall = 717
    r = subprocess.run([ffmpeg(), '-v', 'error', '-i', str(film), '-vf', f'fps={EACH},scale={WIDE}:{tall}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                       capture_output=True)
    if r.stderr:
        print('ffmpeg:', r.stderr.decode('utf-8', 'replace')[:400])
    one = WIDE * tall * 3
    return [Image.frombytes('RGB', (WIDE, tall), r.stdout[i:i + one]) for i in range(0, len(r.stdout) - one + 1, one)]


def main():
    if sys.argv[1:] == ['--selftest']:
        return selftest()
    folder = Path(sys.argv[1])
    said = (folder / 'film.txt').read_text(errors='replace').split('\n') if (folder / 'film.txt').exists() else []
    film = folder / 'film.mp4'
    if not film.exists():
        print(f'FAILED: there is no film of the first piece. The recorder said: {said}')
        return 1
    all_of_them = stills(film)
    # The likest few are judged piece by piece.
    best = sorted((coloured(all_of_them[n]), -n) for n in sorted(range(len(all_of_them)), key=lambda n: unlike(all_of_them[n]))[:4])
    if best:
        all_of_them[-best[-1][1]].save(folder / 'finished-picture.png')
    print(f'Film of the first piece: {len(all_of_them) / EACH:.0f} s; the finished picture, share of its pieces in colour in the best stills: '
          + (', '.join(f'{s:.0%} at {-n / EACH:.1f} s' for s, n in reversed(best)) or 'no stills'))
    if not best or best[-1][0] < NEEDED:
        print(f'FAILED: the film does not show the finished picture after the first piece. The recorder said: {said}')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
