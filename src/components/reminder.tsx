// The reminder on the Settings page: a switch, its time, and under them what iOS really has waiting.
import { getCalendars } from 'expo-localization';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Linking } from 'react-native';

import { attempt } from '@/components/attempt';
import { notify } from '@/components/confirm';
import { TimeField } from '@/components/time-field';
import { Button, Group, H2, Muted, SwitchRow } from '@/components/ui';
import { errorWords } from '@/lib/error-words';
import { proSettled, usePro } from '@/lib/pro';
import { USUAL_AT } from '@/lib/remind-plan';
import { REFUSED, remindState } from '@/lib/remind-words';
import { mayShow, sync, useReading } from '@/lib/reminders';
import { getData, setSetting, useData, useNotices } from '@/lib/store';

const LOOK_MS = 5000;
/** The date and time now, looked at again every few seconds: "today at 19:00" must not stay up after 19:00. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), LOOK_MS);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Saves the reminder with what the saved year says now, not what the page last drew; false when it couldn't be saved. */
const save = (change: { on?: boolean; at?: number }) =>
  attempt(() => setSetting('remind', { ...(getData().settings.remind ?? { on: false, at: USUAL_AT }), ...change }));

export function Reminder() {
  const d = useData();
  const { pro } = usePro();
  const { readFailed } = useNotices();
  const reading = useReading();
  const now = useNow();
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState(false);
  const [redo, setRedo] = useState(0); // a time that couldn't be saved: the picker starts again from the saved one
  const turn = useRef(0); // only the newest tap on the switch counts
  useEffect(() => () => { turn.current++; }, []);
  const remind = d.settings.remind;
  const on = !!remind?.on;

  const flip = async (to: boolean) => {
    const mine = ++turn.current;
    setRefused(false);
    setAsking(to);
    if (!to) { if (getData().settings.remind?.on) save({ on: false }); return; }
    try {
      const yes = await mayShow();
      if (mine !== turn.current) return;
      if (yes) save({ on: true });
      else { setRefused(true); AccessibilityInfo.announceForAccessibility(REFUSED); }
    } catch (e) {
      if (mine === turn.current) notify("Couldn't turn on the reminder", errorWords(e));
    }
    if (mine === turn.current) setAsking(false);
  };
  const press = {
    settings: { label: 'Open iPhone Settings', go: async () => { try { await Linking.openSettings(); } catch (e) { notify("Couldn't open Settings", errorWords(e)); } } },
    ask: { label: 'Allow reminders', go: async () => { try { await mayShow(); await sync(true); } catch (e) { notify("Couldn't ask your iPhone", errorWords(e)); } } },
    again: { label: 'Try again', go: () => sync(true) },
  };
  const { lines, button } = remindState({ d, pro, proKnown: proSettled(), unread: readFailed, refused, now, h24: getCalendars()[0]?.uses24hourClock ?? true, ...reading });
  return (
    <>
      <H2>Daily reminder</H2>
      <Group>
        <SwitchRow label="Remind me each day" value={on || asking} disabled={readFailed} onChange={v => { void flip(v); }} testID="remind-switch" />
        {on && !readFailed ? <TimeField key={redo} label="Time" at={remind!.at} onChange={at => { if (!save({ at })) setRedo(n => n + 1); }} /> : null}
      </Group>
      {asking && !on ? null : lines.map(words => <Muted key={words}>{words}</Muted>)}
      {button && !asking ? <Button label={press[button].label} kind="quiet" onPress={() => { void press[button].go(); }} /> : null}
    </>
  );
}
