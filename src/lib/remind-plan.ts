// The daily reminder, worked out: on which of the next days there will be a piece to colour. Nothing here talks to iOS.
// Not one repeating notice: that would go on about days already done, a finished picture and free pieces used up. Two weeks of
// single ones also means that somebody who stops opening Petalday hears nothing more after that.
import { addDays, today } from './dates';
import type { Data } from './model';
import { PICTURES } from './pictures';
import { blockedBy } from './store';
import { say } from './words';
import { zone } from './zone';

export const DAYS_AHEAD = 14;
/** The time offered first: 19:00. */
export const USUAL_AT = 19 * 60;

/** A day and a time of day as this phone's own clock shows them, wherever it is. */
export type Slot = { id: string; day: string; at: number };
export type Reminder = Slot & { title: string; body: string };

/** When that day and time come on this phone, in the time zone it is in now. */
export const momentOf = ({ day, at }: Pick<Slot, 'day' | 'at'>) =>
  new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), Math.floor(at / 60), at % 60).getTime();

/** The reminders that should be waiting in iOS, judged at one moment. */
export function planOf(d: Data, pro: boolean, now: Date): Reminder[] {
  const { remind, active } = d.settings;
  if (!remind?.on) return [];
  const first = today(now), at = remind.at, here = zone(), out: Reminder[] = [];
  let waits = false; // a piece that waits on one day still waits on the next, so the year is read only until the first such day
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const day = addDays(first, i);
    if (momentOf({ day, at }) <= now.getTime()) continue;
    const why = waits ? null : blockedBy(active, day, d, pro);
    if (why === 'finished' || why === 'pro') return []; // no day to come changes that
    if (why) continue;
    waits = true;
    // A time inside the hour the clock skips in spring does not exist that day: the time the clock shows instead.
    const real = new Date(momentOf({ day, at })), then = real.getHours() * 60 + real.getMinutes();
    // The name holds all that can change, so one that is already set right is recognised and left alone. The time zone too: iOS may
    // hold a reminder to the zone it was made in, so after a journey all are made again when the app is next opened.
    out.push({ id: `piece-${day}-${then}-${active}-${here}`, day, at: then, title: say("Today's piece is ready"),
      body: say(`One small piece of ${PICTURES[active].name}, whenever you have a minute.`) });
  }
  return out;
}
