"""The picture file the open share sheet offers: one JPEG in the app's share folder, full size, with the pen outline drawn
and the year's first piece, and only that, in colour. Usage: check_poster.py <app container>"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageStat

art = json.loads((Path(__file__).parent.parent / 'assets/art/trellis.json').read_text(encoding='utf-8'))
found = sorted(Path(sys.argv[1]).rglob('shares/*/petalday-*.jpg'))
if len(found) != 1:
    sys.exit(f'FAILED: {len(found)} picture files in the share folder, needed 1')
im = Image.open(found[0]).convert('RGB')
bad = []
if im.size != (1767, 2256):
    bad.append(f'size {im.size}')
k = im.size[0] / art['w']


def tint(piece):
    """How strongly coloured the picture is at a piece's own sample points (paper and ink are nearly grey)."""
    return sum(max(p) - min(p) for p in (im.getpixel((round(x * k), round(y * k))) for x, y in piece['s'])) / len(piece['s'])


ink = ImageStat.Stat(im.convert('L')).stddev[0]
first, others = tint(art['pieces'][0]), sorted(tint(p) for p in art['pieces'][1:])[182]
print(f'Picture file: {im.size[0]} x {im.size[1]}, {found[0].stat().st_size // 1024} KB, outline contrast {ink:.0f}, colour {first:.0f} in the first piece, {others:.0f} elsewhere')
if ink < 12:
    bad.append('no outline')
if first < others + 15:
    bad.append('the first piece is not coloured')
if bad:
    sys.exit('FAILED: the picture file is wrong: ' + ', '.join(bad))
