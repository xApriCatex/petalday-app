// The day's rule: one piece for each day since the picture was started. Days missed are never lost; they wait.
import { addDays, daysBetween, longDate } from './dates';
import { type Data, FREE_PIECES, parseKey } from './model';
import { type PicId, PIECES } from './pictures';

export type Progress = {
  done: ReadonlySet<number>;
  count: number;
  started: string | null;
  /** Pieces that can be coloured now. */
  waiting: number;
  /** The day the next piece comes, when nothing is waiting and the picture isn't finished. */
  next: string | null;
  /** Days are saved that this phone hasn't reached (its date was once ahead). A day's grace for changing time zones. */
  ahead: boolean;
  finished: boolean;
  /** The day the last piece was coloured, once finished. */
  finishedOn: string | null;
};

export function progressOf(d: Data, pic: PicId, todayIso: string): Progress {
  const done = new Set<number>();
  let last = '';
  for (const [k, day] of Object.entries(d.pieces)) {
    const p = parseKey(k);
    if (p?.pic !== pic) continue;
    done.add(p.i);
    if (day > last) last = day;
  }
  const started = d.started[pic] ?? null;
  const count = done.size;
  // A phone clock set back gives fewer days than pieces: nothing waits, and nothing is taken away.
  const days = started ? daysBetween(started, todayIso) + 1 : 1;
  const waiting = Math.max(0, Math.min(PIECES, days) - count);
  const finished = count >= PIECES;
  const next = started && !waiting && !finished ? addDays(started, count) : null;
  const ahead = (last > (started ?? '') ? last : started ?? '') > addDays(todayIso, 1);
  return { done, count, started, waiting, next, ahead, finished, finishedOn: finished ? last : null };
}

/** When the next piece comes, said truly: it is not always tomorrow (a phone whose date was once ahead). */
export function nextWords(p: Pick<Progress, 'next'>, todayIso: string): string {
  if (!p.next) return '';
  return p.next <= addDays(todayIso, 1) ? 'The next piece comes tomorrow.' : `The next piece comes on ${longDate(p.next)}.`;
}

/** The next piece in the suggested order. */
export function suggested(done: ReadonlySet<number>): number | null {
  for (let i = 0; i < PIECES; i++) if (!done.has(i)) return i;
  return null;
}

/** The piece that comes tomorrow, to be outlined in the picture: the next in the suggested order. Null when a piece is waiting
 *  now, when tomorrow brings none, or when it would need Pro (that is not a promise to make in the picture). */
export function tomorrowsPiece(d: Data, p: Progress, todayIso: string, pro: boolean): number | null {
  if (p.waiting || !p.next || p.next > addDays(todayIso, 1) || !(pro || freeLeft(d) > 0)) return null;
  return suggested(p.done);
}

/** Said where that piece is outlined. */
export const OUTLINED = 'The next piece comes tomorrow: the outlined one.';

/** The day a picture is finished by someone who keeps up. */
export const finishDay = (started: string) => addDays(started, PIECES - 1);

/** Pieces ever coloured, as far as this phone or its backup knows: a restore never makes it smaller. */
export const usedPieces = (d: Data) => Math.max(d.settings.used ?? 0, Object.keys(d.pieces).length);
export const freeLeft = (d: Data) => Math.max(0, FREE_PIECES - usedPieces(d));
