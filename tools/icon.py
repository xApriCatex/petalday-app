"""App icon: one flower of the wreath quilt (The Met, 19818), each cloth layer traced as one solid shape; one leaf still uncoloured.
Run from anywhere:  python petalday/tools/icon.py <out folder>          writes the choices side by side, large and at phone sizes
                    python petalday/tools/icon.py <out folder> <number> writes that one as the app's images"""
import os, sys
import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
HERE = os.path.dirname(os.path.abspath(__file__))
PRINT = os.path.join(HERE, '..', '..', 'research', 'craft-apps', 'prints', '19818.jpg')
Z = 10       # enlargement of the photograph before tracing
R = 178      # half the crop, in the photograph's pixels
N = 2048
INK = dict(red=(196, 22, 52), pink=(238, 146, 146), brown=(78, 38, 36), gold=(233, 198, 128), green=(44, 104, 66), line=(38, 58, 52), paper=(250, 246, 236))


def trace(cx, cy):
    """Outlines of the five nested flower layers (outside first) and the four leaves, in photograph pixels from the centre."""
    a = cv2.cvtColor(cv2.imread(PRINT), cv2.COLOR_BGR2RGB)[cy - R:cy + R, cx - R:cx + R]
    a = cv2.resize(cv2.bilateralFilter(a, 7, 40, 4), None, fx=Z, fy=Z, interpolation=cv2.INTER_CUBIC)
    L = cv2.GaussianBlur(cv2.cvtColor(a.astype(np.float32) / 255, cv2.COLOR_RGB2LAB), (0, 0), 6)
    l, p, q = L[..., 0], L[..., 1], L[..., 2]
    yy, xx = np.mgrid[:a.shape[0], :a.shape[1]]
    d = np.hypot(xx - R * Z, yy - R * Z) / Z

    def solid(m, sig, seed=True):
        m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
        lb, n = ndi.label(m)
        if not n:
            sys.exit('a layer was not found')
        m = ndi.binary_fill_holes(lb == 1 + np.argmax(ndi.sum(m, lb, range(1, n + 1))))
        return cv2.GaussianBlur(m.astype(np.float32), (0, 0), sig) > .5

    flower = solid((p > 6) & (d < 92), 9)
    inner = solid(ndi.binary_erosion(flower, iterations=6 * Z) & (p < 41), 9)
    brown = solid(ndi.binary_erosion(inner, iterations=3 * Z) & (l < 46) & (p < 34), 8)
    core = solid(ndi.binary_erosion(brown, iterations=30) & (l > 47), 8)
    gold = solid(core & (q > p + 4), 9)
    g = (p < -8) & ~ndi.binary_dilation(flower, iterations=8) & (d < 172)
    g = cv2.morphologyEx(g.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15 * Z, 15 * Z))) > 0
    g0 = (p < -8) & (d < 172)
    lb, n = ndi.label(g)
    big = np.argsort(-ndi.sum(g, lb, range(1, n + 1)))[:4] + 1
    leaves = []
    for b in big:
        near = ndi.binary_dilation(lb == b, iterations=12 * Z, mask=g0)          # back out to the leaf's own points
        leaves.append(cv2.GaussianBlur(ndi.binary_fill_holes(near).astype(np.float32), (0, 0), 5) > .5)
    return [flower, inner, brown, core, gold], leaves


def outline(m):
    c = max(cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)
    return c[:, 0] / Z - R


def cut(m):
    """A leaf as scissors cut it: straight runs between its points."""
    c = max(cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)
    q = cv2.approxPolyDP(c, 2.6 * Z, True)[:, 0] / Z - R
    i = 0
    while i < len(q) and len(q) > 8:                      # a tip traced as two close corners is one point: where its sides meet
        a, b, c, d = (q[(i + j) % len(q)] for j in range(4))
        if np.hypot(*(c - b)) < 9:
            u, v = b - a, c - d
            x = u[0] * v[1] - u[1] * v[0]
            s = ((d[0] - b[0]) * v[1] - (d[1] - b[1]) * v[0]) / x if abs(x) > 1e-6 else 99
            m = b + s * u
            if s > 0 and np.hypot(*(m - (b + c) / 2)) < 16:
                q[(i + 1) % len(q)] = m
                q = np.delete(q, (i + 2) % len(q), 0)
                continue
        i += 1
    return q


def make(layers, leaves, ground, gap, size, blank):
    """Draws at four times the size. `gap` is the paper line round every shape, `blank` the leaf left uncoloured."""
    im = np.full((N, N, 3), ground, np.uint8)
    every = np.vstack([outline(x) for x in layers[:1]] + [cut(x) for x in leaves])
    mid = (every.min(0) + every.max(0)) / 2
    k = N * size / np.ptp(every, axis=0).max()
    to = lambda c: np.int32(np.round(((c - mid) * k + N / 2) * 16))
    pts = lambda m: to(outline(m))
    for i, m in enumerate(leaves):
        if i != blank:
            cv2.fillPoly(im, [to(cut(m))], INK['green'], cv2.LINE_AA, 4)
    if blank >= 0:                                        # the leaf without the part under the flower, so its outline closes
        a = cv2.fillPoly(np.zeros((N, N), np.uint8), [to(cut(leaves[blank]))], 255, cv2.LINE_8, 4)
        f = cv2.fillPoly(np.zeros((N, N), np.uint8), [pts(layers[0])], 255, cv2.LINE_8, 4)
        a[cv2.dilate(f, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * gap + 31, 2 * gap + 31))) > 0] = 0
        c = max(cv2.findContours(a, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)
        cv2.fillPoly(im, [c], INK['paper'])
        cv2.polylines(im, [c], True, INK['line'], 30, cv2.LINE_AA)
    w = pts(layers[0])
    cv2.polylines(im, [w], True, ground, gap * 2, cv2.LINE_AA, 4)
    for m, c in zip(layers, ('red', 'pink', 'brown', 'pink', 'paper')):
        cv2.fillPoly(im, [pts(m)], INK[c], cv2.LINE_AA, 4)
    return cv2.resize(im, (1024, 1024), interpolation=cv2.INTER_AREA)


if __name__ == '__main__':
    out = sys.argv[1]
    SPOTS = [(319, 328), (2045, 320)]
    CREAM, BLUE = (250, 246, 236), (47, 84, 99)
    T = [trace(*s) for s in SPOTS]

    def corner(leaves, sx, sy):
        c = [outline(x).mean(0) for x in leaves]
        return int(np.argmax([v[0] * sx + v[1] * sy for v in c]))
    JOBS = [(t, g, b) for t in (0, 1) for g, b in (((240, 206, 138), 1), ((236, 190, 104), 1), ((243, 214, 160), 1))]
    pics = []
    for t, g, b in JOBS:
        la, le = T[t]
        pics.append(Image.fromarray(make(la, le, g, 26, .84, corner(le, 1, 1) if b else -1)))
    if len(sys.argv) > 2:
        for n, z in (('icon', 1024), ('android-icon-foreground', 1024), ('splash-icon', 400), ('favicon', 64)):
            pics[int(sys.argv[2])].resize((z, z), Image.LANCZOS).save(os.path.join(HERE, '..', 'assets', 'images', n + '.png'))
        sys.exit()
    s = Image.new('RGB', (1980, 1560), '#c9ced6')
    for i, im in enumerate(pics):
        x, y = i % 3 * 660, i // 3 * 780
        im.save(os.path.join(out, f'q{i}.png'))
        s.paste(im.resize((650, 650), 3), (x, y))
        for z in (87, 60, 40, 29):
            s.paste(im.resize((z, z), 3), (x, y + 665))
            x += z + 14
    s.save(os.path.join(out, 'sheet.png'))
