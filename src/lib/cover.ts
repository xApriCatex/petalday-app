// How much of a piece a finger has rubbed: the sample points inside the piece that the brush has passed over.
export const ENOUGH = 0.85;

type Pt = readonly [number, number];

/** Adds to `hit` every sample within `r` of the stroke from a to b; returns how many were new. */
export function covered(samples: readonly Pt[], a: Pt, b: Pt, r: number, hit: Set<number>): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  let fresh = 0;
  samples.forEach(([x, y], i) => {
    if (hit.has(i)) return;
    const t = len ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len)) : 0;
    const ex = x - (a[0] + t * dx);
    const ey = y - (a[1] + t * dy);
    if (ex * ex + ey * ey <= r * r) { hit.add(i); fresh++; }
  });
  return fresh;
}
