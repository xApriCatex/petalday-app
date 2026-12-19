"""App icon from the Trellis print itself: one rose in its own five flat inks, with a drawn edge.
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
# centre x, y, half-width of the crop and radius of the rose, in the picture's own units; ground; ink left round it
SPOTS = [(648, 626, 78, 78, (249, 246, 238)), (648, 626, 78, 78, (47, 84, 99)), (648, 626, 78, 78, (190, 203, 168)), (281, 232, 72, 66, (249, 246, 238))]


def make(x, y, r, rose, paper):
    a = src[max(0, int((y - r) * K)):int((y + r) * K), max(0, int((x - r) * K)):int((x + r) * K)]
    a = cv2.resize(a, (2048, 2048), interpolation=cv2.INTER_CUBIC)
    hsv = cv2.cvtColor(cv2.medianBlur(a, 9), cv2.COLOR_RGB2HSV)
    red = ((hsv[..., 0] < 14) | (hsv[..., 0] > 170)) & (hsv[..., 1] > 85)
    yy, xx = np.mgrid[:2048, :2048]
    near = np.hypot(xx - 1024, yy - 1024) < rose / r * 1024 * 1.1
    m = cv2.morphologyEx((red & near).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (141, 141)))
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    m = cv2.drawContours(np.zeros_like(m), [max(cs, key=cv2.contourArea)], -1, 1, -1)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (91, 91)))
    m = (cv2.GaussianBlur(m.astype(np.float32), (0, 0), 12) > .5).astype(np.uint8)
    # The wallpaper was printed from pear-wood blocks, one flat ink each: every pixel goes back to the ink it came from.
    lab = cv2.cvtColor(a.astype(np.float32) / 255, cv2.COLOR_RGB2LAB)
    q = lab[m > 0]
    cv2.setRNGSeed(3)
    _, _, inks = cv2.kmeans(q[::9].copy(), 5, None, (3, 60, .1), 5, cv2.KMEANS_PP_CENTERS)
    votes = np.stack([cv2.GaussianBlur((np.linalg.norm(lab - c, axis=2) == np.linalg.norm(lab[..., None, :] - inks, axis=3).min(2)).astype(np.float32), (0, 0), 13) for c in inks])
    flat = votes.argmax(0)
    # flecks too small to read on a phone's home screen go to the ink around them
    for c in range(5):
        n, lb, st, _ = cv2.connectedComponentsWithStats((flat == c).astype(np.uint8))
        for j in range(1, n):
            if st[j, 4] < 5200:
                w = lb == j
                near_ = cv2.dilate(w.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool) & ~w
                flat[w] = np.bincount(flat[near_]).argmax()
    inks[:, 1:] *= 1.16  # a century and a half of fading, part undone
    rgb = cv2.cvtColor(inks[None].astype(np.float32), cv2.COLOR_LAB2RGB)[0].clip(0, 1) * 255
    dark = rgb[inks[:, 0].argmin()] * .62
    rgb[inks[:, 0].argmin()] = dark
    out = rgb[flat]
    e = cv2.morphologyEx(m, cv2.MORPH_GRADIENT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))) > 0
    out[m == 0] = paper
    ring = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (95, 95))) > 0
    out[ring & (m == 0)] = (249, 246, 238)  # a cut-paper edge, so the dark line shows on the blue
    out[e] = dark
    ys, xs = np.where(ring)
    s = 2048 * .86 / max(np.ptp(xs), np.ptp(ys))
    M = np.float32([[s, 0, 1024 - s * (xs.min() + xs.max()) / 2], [0, s, 1024 - s * (ys.min() + ys.max()) / 2]])
    out = cv2.warpAffine(out.astype(np.float32), M, (2048, 2048), flags=cv2.INTER_LINEAR, borderValue=tuple(map(float, paper)))
    return cv2.resize(out, (1024, 1024), interpolation=cv2.INTER_AREA).clip(0, 255).astype(np.uint8)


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
