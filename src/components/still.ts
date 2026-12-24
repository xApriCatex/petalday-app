import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { limited } from '@/lib/limited';

const ASK_MS = 1000;

/** Rule 43y: whether pictures should stand still, because VoiceOver or Reduce Motion is on. Null until the phone has answered.
 *  The two are asked separately, and one that fails or never answers counts as on: nothing then moves by itself. */
export function useStill(): boolean | null {
  const [still, setStill] = useState<boolean | null>(null);
  useEffect(() => {
    let here = true;
    const ask = (q: () => Promise<boolean>) => limited(async () => q(), true, ASK_MS);
    void Promise.all([
      ask(() => AccessibilityInfo.isReduceMotionEnabled()),
      // The browser preview says a screen reader is always on.
      Platform.OS === 'web' ? false : ask(() => AccessibilityInfo.isScreenReaderEnabled()),
    ]).then(([motion, reader]) => { if (here) setStill(motion || reader); });
    return () => { here = false; };
  }, []);
  return still;
}
