// Today: the picture so far, and the piece that is waiting.
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { ratingMoment } from '@/components/ask-rating';
import { attempt } from '@/components/attempt';
import { notify } from '@/components/confirm';
import { Hung, type Layers, MOUNT, poster, useLayers } from '@/components/painting';
import { Body, Button, Muted, Screen, Title, useBigText, useTap } from '@/components/ui';
import { useToday } from '@/lib/clock';
import { longDate } from '@/lib/dates';
import { FREE_PIECES } from '@/lib/model';
import { USUAL_AT } from '@/lib/remind-plan';
import { type PicId, PICTURES, PIECES } from '@/lib/pictures';
import { usePro } from '@/lib/pro';
import { dropRating } from '@/lib/rate';
import { shareBytes } from '@/lib/share';
import { futureDaysToToday, setSetting, useData, yearUnreadable } from '@/lib/store';
import { say } from '@/lib/words';
import { CIRCLED, freeLeft, nextWords, progressOf, tomorrowsPiece } from '@/lib/year';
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
  const bigText = useBigText();
  // Back here from colouring a piece: a rating is asked for if one is due. Going anywhere else drops it.
  useFocusEffect(useCallback(() => {
    let here = true;
    void ratingMoment(() => here);
    return () => { here = false; dropRating(); };
  }, []));
  if (!d.settings.onboarded && !yearUnreadable()) return <Redirect href="/welcome" />;

  const info = PICTURES[pic];
  const tall = (win.height * 0.56 * info.w) / info.h; // a tall picture leaves room for the button
  const width = Math.round(Math.min(win.width - 32 - 2 * MOUNT, 600, tall));
  const left = freeLeft(d);
  const tomorrow = tomorrowsPiece(d, p, day, pro);

  const head = p.finished ? 'Finished' : p.waiting === 0 ? 'Done for today' : p.count === 0 ? 'Your first piece'
    : p.waiting === 1 ? "Today's piece is waiting" : `${p.waiting} pieces are waiting`;
  const under = p.finished ? `${PIECES} pieces, ${longDate(p.started!)} to ${longDate(p.finishedOn!)}.`
    : p.waiting === 0 ? `${p.count} of ${PIECES} coloured. ${tomorrow === null ? nextWords(p, day) : CIRCLED}`
    : p.count === 0 ? 'Colouring it starts your year. A day you miss waits for you.' : `${p.count} of ${PIECES} coloured.`;

  const act = p.waiting ? <Button label={p.count ? 'Colour a piece' : 'Colour the first piece'} big onPress={() => router.push(pro || left ? '/colour' : '/pro')} />
    // Done for the day: the reminder is offered here, quietly, until it has been looked at once. Not where none could be set.
    : !d.settings.remind && !p.finished && !p.ahead && (pro || left) ? <Button label="Set a daily reminder" kind="quiet" hint="Opens Settings, where you can turn it on" onPress={() => {
      if (attempt(() => setSetting('remind', { on: false, at: USUAL_AT }))) router.push('/settings');
    }} /> : null;

  return (
    <Screen>
      <Title>{head}</Title>
      <Body>{under}</Body>
      {bigText ? act : null /* at large text the picture would push it off the screen */}
      <Pressable onPress={look} accessibilityRole="button" accessibilityLabel={say(`${info.name}, ${p.count} of ${PIECES} pieces coloured`)}
        accessibilityHint="Opens it full screen, to look closer or choose a piece">
        <Hung layers={layers} width={width} label={info.name} mark={tomorrow} />
      </Pressable>
      {bigText ? null : act}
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
    dropRating();
    const mine = ++job.current;
    const free = () => { if (mine === job.current) setBusy(false); };
    setBusy(true);
    try { await shareBytes(await poster(layers), `petalday-${pic}.jpg`, 'image/jpeg', 'public.jpeg', free); }
    catch (e) { notify("Couldn't share the picture", errorWords(e)); }
    free();
  };
  return <Button label={busy ? 'Making the picture…' : finished ? 'Save or print the poster' : 'Share it so far'} kind={finished ? 'primary' : 'quiet'} disabled={busy} onPress={() => { void share(); }} />;
}
