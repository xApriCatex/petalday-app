// What the Settings page says about the reminder: always one state, as iOS has it, never what the app meant to set.
import { addDays, dayAndDate, timeOfDay, today } from './dates';
import type { Data } from './model';
import type { May } from './notify-common';
import { momentOf, planOf, type Slot } from './remind-plan';
import { blockedBy } from './store';

export const OFF = 'Off. Petalday sends nothing unless you turn this on.';
export const SKIPS = "Days with no piece waiting are skipped. If you don't open Petalday for two weeks, the reminders stop until you do.";
export const FINISHED = 'This picture is finished, so there is nothing to remind you of.';
export const USED = 'Your free pieces are used, so no reminder is set.';
export const REFUSED = "Your iPhone isn't letting Petalday show reminders.";
/** No piece comes in the next two weeks: the phone's date was once ahead, or has been set back. */
export const NONE_DUE = 'No piece is due in the next two weeks, so no reminder is set.';
export const NOT_SET = "Your iPhone didn't take the reminder just now.";
export const UNREAD = "Petalday couldn't open your year, so it can't show your reminder. Nothing about it was changed.";

/** 'settings' opens the iPhone's Settings, 'ask' brings iOS's own question, 'again' sets the reminders once more. */
export type RemindState = { lines: string[]; button?: 'settings' | 'ask' | 'again' };

export function remindState({ d, pro, proKnown, unread, refused, may, waiting, failed, now, h24 }: {
  d: Data; pro: boolean; proKnown: boolean; unread: boolean;
  /** iOS said no a moment ago, on this visit to the page. */
  refused: boolean;
  may: May | null; waiting: Slot[]; failed: boolean; now: Date;
  /** The phone's clock runs to 24. */
  h24: boolean;
}): RemindState {
  if (unread) return { lines: [UNREAD] };
  const { remind, active } = d.settings;
  if (!remind?.on) return refused && may === 'no' ? { lines: [REFUSED], button: 'settings' } : { lines: [OFF] };
  const day = today(now), why = blockedBy(active, day, d, pro);
  if (why === 'finished') return { lines: [FINISHED] };
  if (why !== null || !proKnown) {
    // The free pieces also run out with the last one coloured today, when only tomorrow would ask for Pro.
    if (planOf(d, true, now).length && !planOf(d, pro, now).length) return { lines: proKnown ? [USED] : [] };
  }
  if (may === 'no') return { lines: [REFUSED], button: 'settings' };
  if (may === 'ask') return { lines: [REFUSED], button: 'ask' };
  if (failed) return { lines: [NOT_SET], button: 'again' };
  if (!planOf(d, pro, now).length) return { lines: [NONE_DUE] };
  const next = waiting.filter(w => momentOf(w) > now.getTime()).sort((a, b) => momentOf(a) - momentOf(b))[0];
  if (!next) return { lines: [] }; // being set, or iOS has not answered yet
  const when = next.day === day ? 'today' : next.day === addDays(day, 1) ? 'tomorrow' : dayAndDate(next.day);
  return { lines: [`Next: ${when} at ${timeOfDay(next.at, h24)}.`, SKIPS] };
}
