// Today: the picture so far, and the piece that is waiting.
import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { attempt } from '@/components/attempt';
import { notify } from '@/components/confirm';
import { Hung, type Layers, MOUNT, poster, useLayers } from '@/components/painting';
import { Body, Button, Muted, Screen, Title, useTap } from '@/components/ui';
import { useToday } from '@/lib/clock';
import { longDate } from '@/lib/dates';
import { FREE_PIECES } from '@/lib/model';
import { type PicId, PICTURES, PIECES } from '@/lib/pictures';
import { usePro } from '@/lib/pro';
import { shareBytes } from '@/lib/share';
import { futureDaysToToday, useData, yearUnreadable } from '@/lib/store';
import { say } from '@/lib/words';
import { freeLeft, nextWords, progressOf } from '@/lib/year';
import { errorWords } from '@/lib/error-words';

export default function Today() {
  const d = useData();
  const day = useToday();
  const { pro } = usePro();
  const win = useWindowDimensions();
  const pic = d.settings.active;
  const p = progressOf(d, pic, day);
  const layers = useLayers(pic, p.done);
  const look = useTap(() => router.push('/look'));
  if (!d.settings.onboarded && !yearUnreadable()) return <Redirect href="/welcome" />;

  const info = PICTURES[pic];
  const tall = (win.height * 0.56 * info.w) / info.h; // a tall picture leaves room for the button
  const width = Math.round(Math.min(win.width - 32 - 2 * MOUNT, 600, tall));
  const left = freeLeft(d);

  const head = p.finished ? 'Finished' : p.waiting === 0 ? 'Done for today' : p.count === 0 ? 'Your first piece'
    : p.waiting === 1 ? "Today's piece is waiting" : `${p.waiting} pieces are waiting`;
  const under = p.finished ? `${PIECES} pieces, ${longDate(p.started!)} to ${longDate(p.finishedOn!)}.`
    : p.waiting === 0 ? `${p.count} of ${PIECES} coloured. ${nextWords(p, day)}`
    : p.count === 0 ? 'Colouring it starts your year. A day you miss waits for you.' : `${p.count} of ${PIECES} coloured.`;

  return (
    <Screen>
      <Title>{head}</Title>
      <Body>{under}</Body>
      <Pressable onPress={look} accessibilityRole="button" accessibilityLabel={say(`${info.name}, ${p.count} of ${PIECES} pieces coloured`)}
        accessibilityHint="Opens it full screen, to look closer or choose a piece">
        <Hung layers={layers} width={width} label={info.name} />
      </Pressable>
      {p.waiting ? <Button label={p.count ? 'Colour a piece' : 'Colour the first piece'} big onPress={() => router.push(pro || left ? '/colour' : '/pro')} /> : null}
      {p.ahead ? (
        <>
          <Muted>Some of this picture&apos;s days were saved while the phone&apos;s date was ahead. If the date is right now, they can be moved back, the last one to today.</Muted>
          <Button label="Move them back" kind="quiet" onPress={() => { attempt(() => futureDaysToToday(pic, day)); }} />
        </>
      ) : null}
      {!pro && !p.finished ? <Muted>{left ? `${left} of your ${FREE_PIECES} free pieces left.` : 'Your free pieces are used. Petalday Pro opens the rest of the year.'}</Muted> : null}
      <View style={{ gap: 10 }}>
        {p.count ? <SharePicture pic={pic} layers={layers} finished={p.finished} /> : null}
        <Button label="Your year" kind="quiet" onPress={() => router.push('/year')} />
        <Button label="Choose a picture" kind="quiet" onPress={() => router.push('/pictures')} />
        <Button label="Settings" kind="quiet" onPress={() => router.push('/settings')} />
      </View>
    </Screen>
  );
}

function SharePicture({ pic, layers, finished }: { pic: PicId; layers: Layers; finished: boolean }) {
  const [busy, setBusy] = useState(false);
  const job = useRef(0); // only the newest share may free the button
  const share = async () => {
    const mine = ++job.current;
    const free = () => { if (mine === job.current) setBusy(false); };
    setBusy(true);
    try { await shareBytes(await poster(layers), `petalday-${pic}.jpg`, 'image/jpeg', 'public.jpeg', free); }
    catch (e) { notify("Couldn't share the picture", errorWords(e)); }
    free();
  };
  return <Button label={busy ? 'Making the picture…' : finished ? 'Save or print the poster' : 'Share it so far'} kind={finished ? 'primary' : 'quiet'} disabled={busy} onPress={() => { void share(); }} />;
}
