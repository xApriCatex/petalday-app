// One piece being rubbed in: the line the finger has drawn so far, and how much of the piece it has covered.
import { Skia, type SkPath } from '@shopify/react-native-skia';

import { covered, ENOUGH } from './cover';

type Pt = [number, number];

export class Rubbing {
  private line = Skia.PathBuilder.Make();
  private hit = new Set<number>();
  private last: Pt | null = null;
  private over = false;
  private refused = false; // saving it failed: the rest of that stroke counts for nothing
  private samples: readonly Pt[];

  constructor(samples: readonly Pt[]) { this.samples = samples; }

  /** The finger is now at `p`. Null once the piece is done. `tick` is true now and then, for a small tap in the hand. */
  to(p: Pt, start: boolean, r: number): { path: SkPath; tick: boolean; enough: boolean } | null {
    if (start) this.refused = false;
    if (this.over || this.refused) return null;
    const first = start || !this.last;
    const from = first ? p : this.last!;
    this.last = p;
    if (first) this.line.moveTo(p[0], p[1]);
    this.line.lineTo(p[0] + (first ? 0.01 : 0), p[1]); // a tap leaves a dot
    const before = this.hit.size;
    covered(this.samples, from, p, r, this.hit);
    const now = this.hit.size;
    return { path: this.line.build(), tick: Math.floor(now / 5) > Math.floor(before / 5), enough: now >= this.samples.length * ENOUGH };
  }

  /** What is missing when the finger is lifted: 'gaps' (some of it is still pale), 'missed' (it was never touched), null once done. */
  short(): 'gaps' | 'missed' | null { return this.over ? null : this.hit.size ? 'gaps' : 'missed'; }

  /** Marks the piece as done; false if it already was. */
  end(): boolean {
    if (this.over) return false;
    this.over = true;
    return true;
  }

  /** It couldn't be saved: the next stroke may try again. The rest of this one may not, or every point of it would bring a message. */
  reopen() { this.over = false; this.refused = true; }
}
