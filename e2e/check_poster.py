"""The picture file the open share sheet offers: one JPEG in the app's share folder, full size, not blank."""
import sys
from pathlib import Path

from PIL import Image

found = sorted(Path(sys.argv[1]).rglob('shares/*/petalday-*.jpg'))
if len(found) != 1:
    sys.exit(f'FAILED: {len(found)} picture files in the share folder, needed 1')
im = Image.open(found[0]).convert('RGB')
small = im.resize((200, 255))
colours = len(set(small.getdata()))
print(f'Picture file: {im.size[0]} x {im.size[1]}, {found[0].stat().st_size // 1024} KB, {colours} colours')
if im.size != (1767, 2256) or colours < 500:
    sys.exit('FAILED: the picture file is the wrong size or blank')
