// Apple's own "enjoying Petalday?" rating prompt, asked only once the app has done its job: a piece has just been
// coloured and the person is looking at it in the picture. The first time after the second piece ever, normally on the
// second day: the first comes about a minute into the first visit, and Apple's guidance is to ask people who have shown
// they use the app (until 1.0.1 it was a picture's third, on the third day at the earliest). Again at the hundredth.
// Never on opening the app, never while something is wrong, never in Petalday's own words. iOS itself shows it at most
// 3 times a year and may show nothing.
// A moment is used or lost, never kept for later: leaving the app, going anywhere but the picture, a failure or time gone
// by drops it, and the next piece coloured earns a new one. Kept, it would come up hours later over something else.
import { AppState } from 'react-native';
import * as StoreReview from 'expo-store-review';

import type { Data } from './model';

/** Asked when this many pieces are coloured in all. */
export const ASK_AT = [2, 100];
/** Up to 1.0.1 nothing was stored about asking, and the prompt came when one picture reached these. */
const OLD_ASK_AT = [3, 100];
const passed = (at: readonly number[], n: number) => at.filter(t => n >= t).length;

/** How many requests the older version has used up, from what is saved. Written down with the next piece, before the
 *  count moves on. */
export function asksUsed(d: Data): number {
  if (d.settings.rateAsked !== undefined) return d.settings.rateAsked;
  const each = new Map<string, number>();
  for (const k of Object.keys(d.pieces)) { const pic = k.split(':')[0]; each.set(pic, (each.get(pic) ?? 0) + 1); }
  return passed(OLD_ASK_AT, Math.max(0, ...each.values()));
}

/** How long after the piece the picture is still about it. */
export const FRESH_MS = 2 * 60_000;
/** The screen settles this long before the prompt. */
export const SETTLE_MS = 1500;

/** A piece coloured in this run of the app and nothing asked since. In memory only: opening the app never asks. */
let earned: { steady: number; wall: number } | null = null;
let watch: { remove: () => void } | null = null;
// By both clocks, whichever says more: the steady one may stand still while the phone sleeps, the other can be set back.
const fresh = (e: NonNullable<typeof earned>) => Math.max(performance.now() - e.steady, Date.now() - e.wall) < FRESH_MS;

/** Pieces the phone refused to save at first, for as long as the app runs: whenever one is coloured after all, on whichever
 *  screen, it is not a clean success. */
const refused = new Set<string>();
export function noteRefused(piece: string): void { refused.add(piece); }

/** Call when a piece was coloured and saved. */
export function noteColoured(piece: string): void {
  if (refused.has(piece)) { dropRating(); return; }
  earned = { steady: performance.now(), wall: Date.now() };
  watch ??= AppState.addEventListener('change', s => { if (s !== 'active') dropRating(); });
}

/** Call when the person goes elsewhere or something went wrong: nothing is asked until another piece is coloured. */
export function dropRating(): void {
  earned = null;
  watch?.remove();
  watch = null;
}

/** How many requests will be used up by asking now; 0 when none is due. */
function due(d: Data): number {
  if (earned && !fresh(earned)) dropRating();
  const n = passed(ASK_AT, Object.keys(d.pieces).length);
  return earned && n > asksUsed(d) ? n : 0;
}

/** Call when the person is looking at the picture. Lets the screen settle, then checks everything again on fresh data.
 *  `allWell` is false once this screen was left or something needs attention. `mark` stores how many requests are used up
 *  and returns false if the phone refused it: then nothing is asked, and nothing is remembered as asked. */
export async function askForRating(get: () => Data, mark: (used: number) => boolean, allWell: () => boolean): Promise<void> {
  if (!due(get())) return;
  try {
    if (!(await StoreReview.isAvailableAsync())) return;
    await new Promise(r => setTimeout(r, SETTLE_MS));
    const n = due(get());
    if (!n || !allWell() || AppState.currentState !== 'active') return; // rule 41r: read again right before asking
    const before = asksUsed(get());
    dropRating(); // one request for one moment, whatever becomes of it
    if (!mark(n)) return;
    // Refused at the last moment (iOS has no window in front just then): nothing was shown, so it is not remembered as asked.
    try { await StoreReview.requestReview(); } catch { mark(before); }
  } catch {
    // A rating prompt is never worth an error message.
  }
}
