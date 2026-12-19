// Apple's own "enjoying Petalday?" rating prompt, asked only once the app has proved itself: on the seventh
// coloured piece, and again at the hundredth. Never on first launch, never after an error,
// never in Petalday's own words. iOS itself shows it at most 3 times a year and may show nothing.
import { AppState } from 'react-native';
import * as StoreReview from 'expo-store-review';

export const ASK_AT = [7, 100];

/** True when going from `before` to `after` pieces coloured crosses one of the milestones. */
export const crossesMilestone = (before: number, after: number) => ASK_AT.some(n => before < n && after >= n);

export async function maybeAskForRating(before: number, after: number): Promise<void> {
  if (!crossesMilestone(before, after)) return;
  try {
    if (!(await StoreReview.isAvailableAsync())) return;
    if (AppState.currentState !== 'active') return; // the person left while we asked; never prompt in the background
    await StoreReview.requestReview();
  } catch {
    // A rating prompt is never worth an error message.
  }
}
