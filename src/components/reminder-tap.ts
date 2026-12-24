import { router, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';

import { staying } from '@/components/stay';
import { onTap } from '@/lib/notify';

/** Today needs no move, and nobody is pulled off the welcome. Nor off anything half done on another page (stay.ts). */
const STAY = new Set(['/', '/welcome']);

/** A tapped reminder leads to Today. In the root layout, so it is heard on every page. */
export function useReminderTap() {
  const path = usePathname();
  const here = useRef(path);
  useEffect(() => { here.current = path; }, [path]);
  useEffect(() => onTap(() => { if (!STAY.has(here.current) && !staying()) router.dismissTo('/'); }), []);
}
