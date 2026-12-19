"""App icon from the Trellis print itself: one rose in its own colours, everything round it still in ink.
Run from research/craft-apps/proto:  python ../../../petalday/tools/icon.py <out folder> [choice]
Without a choice it writes the candidates side by side, large and at home-screen size; with one it writes the app's images."""
import json, os, sys
import cv2
import numpy as np
from PIL import Image
sys.path.insert(0, os.getcwd())
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1]
src = cv2.imread('../met/print/trellis.jpg')[..., ::-1]
h, w = src.shape[:2]
src = src[int(.03 * h):int(.97 * h), int(.03 * w):int(.955 * w)]
K = src.shape[1] / 940
# centre x, y and half-width of the crop, in the picture's own units; radius of the coloured rose
SPOTS = [(648, 626, 96, 78), (303, 775, 118, 80), (310, 165, 112, 66), (655, 165, 112, 70)]


def make(x, y, r, rose):
    from b import net
    a = src[max(0, int((y - r) * K)):int((y + r) * K), max(0, int((x - r) * K)):int((x + r) * K)]
    a = cv2.resize(a, (1024, 1024), interpolation=cv2.INTER_LANCZOS4)
    line = np.clip(cv2.resize(net(cv2.resize(a, (512, 512), interpolation=cv2.INTER_AREA), 512), (1024, 1024), interpolation=cv2.INTER_CUBIC), 0, 1)[..., None] ** 1.5
    ink = np.float32([58, 66, 70])[::-1] * (1 - line) + np.float32([249, 246, 238]) * line
    # the rose: every red-to-orange pixel near the middle, closed into one shape
    hsv = cv2.cvtColor(cv2.medianBlur(a, 9), cv2.COLOR_RGB2HSV)
    red = ((hsv[..., 0] < 14) | (hsv[..., 0] > 170)) & (hsv[..., 1] > 85)
    yy, xx = np.mgrid[:1024, :1024]
    near = np.hypot(xx - 512, yy - 512) < rose / r * 512 * 1.12
    m = cv2.morphologyEx((red & near).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (71, 71)))
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    m = cv2.drawContours(np.zeros_like(m), [max(cs, key=cv2.contourArea)], -1, 1, -1)
    soft = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.6)[..., None]
    return (a * soft + ink * (1 - soft)).clip(0, 255).astype(np.uint8)


if len(sys.argv) > 2:
    im = Image.fromarray(make(*SPOTS[int(sys.argv[2])]))
    D = os.path.join(HERE, '..', 'assets', 'images')
    for n, z in (('icon', 1024), ('android-icon-foreground', 1024), ('splash-icon', 400), ('favicon', 64)):
        im.resize((z, z), Image.LANCZOS).save(os.path.join(D, n + '.png'))
else:
    s = Image.new('RGB', (4 * 410, 500), '#dfe3ea')
    for i, p in enumerate(SPOTS):
        im = Image.fromarray(make(*p))
        s.paste(im.resize((400, 400), Image.LANCZOS), (i * 410, 0))
        s.paste(im.resize((60, 60), Image.LANCZOS), (i * 410 + 10, 420))
    s.save(os.path.join(OUT, 'icons.png'))
print('source', src.shape, 'scale', round(K, 2))
