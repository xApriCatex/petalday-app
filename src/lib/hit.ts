// Which uncoloured piece a tap means: the one under the finger, or the nearest one within reach.
import type { Piece } from './pictures';

type Shape = { contains(x: number, y: number): boolean };

export function pieceAt(pieces: readonly Piece[], shapes: readonly Shape[], done: ReadonlySet<number>, [x, y]: readonly [number, number], reach: number): number | null {
  let best: number | null = null;
  let far = reach * reach;
  for (let i = 0; i < pieces.length; i++) {
    const [l, t, r, b] = pieces[i].b;
    if (done.has(i) || x < l - reach || x > r + reach || y < t - reach || y > b + reach) continue;
    if (shapes[i].contains(x, y)) return i;
    for (const [sx, sy] of pieces[i].s) {
      const d = (sx - x) ** 2 + (sy - y) ** 2;
      if (d <= far) { far = d; best = i; }
    }
  }
  return best;
}
