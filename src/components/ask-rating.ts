import { currentDay } from '@/lib/clock';
import { askForRating } from '@/lib/rate';
import { allWell, getData, setSetting } from '@/lib/store';

/** Kept on the phone before the prompt is asked for; false when it couldn't be saved. */
const mark = (used: number) => {
  try { setSetting('rateAsked', used); return true; } catch { return false; }
};

/** The person is looking at the picture they have just coloured a piece of. `here` is false once that screen was left. */
export const ratingMoment = (here: () => boolean) => askForRating(getData, mark, () => here() && allWell(currentDay()));
