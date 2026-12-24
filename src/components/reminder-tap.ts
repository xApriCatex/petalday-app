import { router, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';

import { onTap } from '@/lib/notify';

/** Pages nobody is pulled off: a piece being coloured, and the welcome. Today itself needs no move. */
const STAY = new Set(['/', '/colour', '/welcome']);

/** A tapped reminder leads to Today. In the root layout, so it is heard on every page. */
export function useReminderTap() {
  const path = usePathname();
  const here = useRef(path);
  useEffect(() => { here.current = path; }, [path]);
  useEffect(() => onTap(() => { if (!STAY.has(here.current)) router.dismissTo('/'); }), []);
}
