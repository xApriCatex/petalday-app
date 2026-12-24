// JavaScript works out the time zone once, when it starts, and goes on with it for as long as the app stays open: Hermes keeps it
// until it is told to look again (resetTimezoneCache), and on an iPhone React Native never tells it. After a flight with
// Petalday still open, "today" and the reminder's days would be those of the place left behind. So on return to the app in
// another time zone, its JavaScript starts afresh, as if the app had been closed and opened. Everything is saved by then.
import { reloadAppAsync } from 'expo';
import { AppState } from 'react-native';

import { staying } from '@/components/stay';
import { zone } from '@/lib/zone';

/** iOS tells an app that was asleep about the new time zone only after it is awake, so it is looked at twice. */
export const AGAIN_MS = 1500;
const started = zone();
let going = false;

function look() {
  const now = zone();
  // Not under a piece being coloured or a question on the screen: then the next return does it.
  if (going || !started || !now || now === started || staying()) return;
  going = true;
  reloadAppAsync('time zone').catch(() => { going = false; console.warn('zone', 'not started afresh'); });
}

/** At launch, from the root layout. */
export function watchZone() {
  AppState.addEventListener('change', s => { if (s === 'active') { look(); setTimeout(look, AGAIN_MS); } });
}
