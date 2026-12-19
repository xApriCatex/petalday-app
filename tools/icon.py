"""App icon from the Trellis print itself: one rose on paper, part still in the print's own dark lines, the rest coloured in.
Both the lines and the colour come from the same pixels, so they always meet.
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
# centre x, y and half-width of the crop, in the picture's own units; radius of the rose; how much is still uncoloured
SPOTS = [(648, 626, 78, 78, 0), (648, 626, 78, 78, .34), (648, 626, 78, 78, .46), (310, 165, 78, 66, .38)]
PAPER, INK = np.float32([249, 246, 238]), np.float32([47, 54, 46])


def make(x, y, r, rose, todo):
    a = src[max(0, int((y - r) * K)):int((y + r) * K), max(0, int((x - r) * K)):int((x + r) * K)]
    a = cv2.resize(a, (1024, 1024), interpolation=cv2.INTER_LANCZOS4)
    a = cv2.bilateralFilter(a, 15, 40, 9)  # paper grain off, edges kept
    hsv = cv2.cvtColor(cv2.medianBlur(a, 9), cv2.COLOR_RGB2HSV)
    red = ((hsv[..., 0] < 14) | (hsv[..., 0] > 170)) & (hsv[..., 1] > 85)
    yy, xx = np.mgrid[:1024, :1024]
    near = np.hypot(xx - 512, yy - 512) < rose / r * 512 * 1.12
    m = cv2.morphologyEx((red & near).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (71, 71)))
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cs, key=cv2.contourArea)
    m = cv2.drawContours(np.zeros_like(m), [c], -1, 1, -1)
    m = (cv2.GaussianBlur(m.astype(np.float32), (0, 0), 9) > .5).astype(np.uint8)
    # centred on the flower, whatever the crop was
    ys, xs = np.where(m); s = 1024 * .86 / max(np.ptp(xs), np.ptp(ys)); M = np.float32([[s, 0, 512 - s * (xs.min() + xs.max()) / 2], [0, s, 512 - s * (ys.min() + ys.max()) / 2]])
    a = cv2.warpAffine(a, M, (1024, 1024), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE); m = cv2.warpAffine(m.astype(np.float32), M, (1024, 1024)) > .5
    soft = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.5)[..., None]
    lab = cv2.cvtColor(cv2.GaussianBlur(a, (0, 0), 2), cv2.COLOR_RGB2LAB).astype(np.float32)
    dark = np.clip((148 - lab[..., 0]) / 22, 0, 1) * np.clip((158 - lab[..., 1]) / 10, 0, 1)  # the print's olive lines, not its reds
    e = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_GRADIENT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    edge = cv2.GaussianBlur(e.astype(np.float32), (0, 0), 1.5)
    line = np.maximum(dark * soft[..., 0], edge)[..., None]
    drawn = PAPER * (1 - line) + INK * line
    tinted = a * soft + PAPER * (1 - soft)
    tinted = tinted * (1 - edge[..., None]) + INK * edge[..., None]
    # what is still to do: the lower left, with the wavy edge a finger leaves
    along = (xx - yy) / 1448; wave = .022 * np.sin((xx + yy) / 62) + .012 * np.sin((xx + yy) / 23 + 1)
    done = np.clip((along + wave + .5 * .86 - todo * .86) * 90 + .5, 0, 1)[..., None] if todo else 1.
    return (tinted * done + drawn * (1 - done)).clip(0, 255).astype(np.uint8)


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
