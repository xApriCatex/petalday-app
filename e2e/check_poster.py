"""The picture file the open share sheet offers: one JPEG in the app's share folder, full size, with the pen outline drawn
and the year's first piece, and only that, in colour. Every piece is compared at its own sample points with the app's two
drawings of it, plain and coloured. Usage: check_poster.py <app container>"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

ART = Path(__file__).parent.parent / 'assets/art'
art = json.loads((ART / 'trellis.json').read_text(encoding='utf-8'))
found = sorted(Path(sys.argv[1]).rglob('shares/*/petalday-*.jpg'))
if len(found) != 1:
    sys.exit(f'FAILED: {len(found)} picture files in the share folder, needed 1')
im = Image.open(found[0]).convert('RGB')
full = Image.open(ART / 'trellis.webp').convert('RGB')
if im.size != full.size:
    sys.exit(f'FAILED: the picture file is {im.size}, needed {full.size}')
ink = Image.open(ART / 'trellis-ink.webp').convert('RGBA').resize(full.size)
plain = Image.new('RGB', full.size, '#f9f6ee')
plain.paste(ink, (0, 0), ink)
k = im.size[0] / art['w']


def gap(a, b, piece):
    at = [(round(x * k), round(y * k)) for x, y in piece['s']]
    return sum(abs(p - q) for xy in at for p, q in zip(a.getpixel(xy), b.getpixel(xy))) / len(at) / 3


# A piece whose print is itself almost paper-coloured can't be told apart, and is counted, not judged.
clear = [i for i, p in enumerate(art['pieces']) if gap(plain, full, p) >= 12]
done = [i for i in clear if gap(im, full, art['pieces'][i]) < gap(im, plain, art['pieces'][i])]
off = sum(ImageStat.Stat(ImageChops.difference(im, plain)).mean) / 3
print(f'Picture file: {im.size[0]} x {im.size[1]}, {found[0].stat().st_size // 1024} KB, {len(clear)} of 365 pieces judged, coloured: {done[:10]}, {off:.1f} away from the plain drawing')
if done != [0]:
    sys.exit(f'FAILED: the picture file is wrong: {len(done)} pieces are coloured, needed only the first')
if off > 8:
    sys.exit("FAILED: the picture file is wrong: the outline drawing is not the app's own")
