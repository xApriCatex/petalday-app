// Colouring one piece: the picture moves in on it, a finger rubs the colour in, and the picture moves back out.
import { Canvas, Group, Image, Mask, Path, Skia } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, type LayoutChangeEvent, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Easing, useDerivedValue, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { ratingMoment } from '@/components/ask-rating';
import { attempt } from '@/components/attempt';
import { pathsOf, Ring, Scene, useLayers } from '@/components/painting';
import { stay } from '@/components/stay';
import { useStill } from '@/components/still';
import { Body, Button, Muted } from '@/components/ui';
import { currentDay, recheckDay, useToday } from '@/lib/clock';
import { longDate } from '@/lib/dates';
import { keyOf, parseKey } from '@/lib/model';
import { artOf, type PicId, PIECES } from '@/lib/pictures';
import { usePro } from '@/lib/pro';
import { dropRating, noteColoured, noteRefused } from '@/lib/rate';
import { Rubbing } from '@/lib/rubbing';
import { blockedBy, colourPiece, useData } from '@/lib/store';
import { say } from '@/lib/words';
import { CIRCLED, finishDay, nextWords, progressOf, suggested, tomorrowsPiece } from '@/lib/year';
import { S, themed } from '@/theme';

const BRUSH = 24; // half the brush's width, in points
const RUB = { start: 'Rub the shape with your finger to colour it.', gaps: 'Keep rubbing, right up to the edges.', missed: 'Rub inside the outlined shape.',
  unsaved: "Not saved yet. No need to rub again, just tap Try again." };

export default function Colour() {
  const d = useData();
  const day = useToday();
  const { pro } = usePro();
  const pic = d.settings.active;
  const { piece } = useLocalSearchParams<{ piece?: string }>();
  const asked = piece === undefined ? null : parseKey(`${pic}:${piece}`)?.i ?? -1; // -1: a link to a piece that doesn't exist
  const p = progressOf(d, pic, day);
  const [chosen, setChosen] = useState<number | null>(() => (asked === -1 ? null : asked !== null && !p.done.has(asked) ? asked : suggested(p.done)));
  const why = blockedBy(pic, day, d, pro);
  const justDone = chosen !== null && p.done.has(chosen);

  // Nothing to colour (the link was old, or the free pieces ran out): say so or show Pro, never an empty page.
  useEffect(() => { if (why === 'pro' && !justDone && asked !== -1) router.replace('/pro'); }, [why, justDone, asked]);
  if (chosen === null || (why && !justDone)) {
    return (
      <SafeAreaView style={{ flex: 1 }} edges={['left', 'right', 'bottom']}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: S.l, gap: S.m, justifyContent: 'center' }}>
          <Body>{asked === -1 ? 'There is no such piece in this picture.' : p.finished ? 'Every piece of this picture is coloured.' : `Today's piece is already coloured. ${nextWords(p, day)}`}</Body>
          <Button label="Back to the picture" onPress={() => router.dismissTo('/')} />
        </ScrollView>
      </SafeAreaView>
    );
  }
  return <OnePiece key={`${pic}:${chosen}`} pic={pic} i={chosen} done={p.done} waiting={p.waiting} next={nextWords(p, day)} tomorrow={tomorrowsPiece(d, p, day, pro)} finishes={p.started && finishDay(p.started)} needsPro={why === 'pro'} onNext={() => setChosen(suggested(p.done))} />;
}

function OnePiece({ pic, i, done, waiting, next, tomorrow, finishes, needsPro, onNext }: {
  pic: PicId; i: number; done: ReadonlySet<number>; waiting: number; next: string; tomorrow: number | null; finishes: string | null;
  needsPro: boolean; onNext: () => void;
}) {
  const st = useSt();
  const art = artOf(pic);
  const piece = art.pieces[i];
  const path = pathsOf(pic)[i];
  // This piece stays out of the coloured layer while it is on screen, so its last gaps close gently, not at once.
  const others = useMemo(() => new Set([...done].filter(x => x !== i)), [done, i]);
  const layers = useLayers(pic, others);
  const drawn = !!layers.color && !!layers.ink;
  const still = useStill();
  // What follows the piece: 'glimpse' (a picture's first piece only: the finished picture shows for a moment), then 'rest'.
  const [after, setAfter] = useState<'glimpse' | 'moving' | 'rest' | null>(null);
  // The finger was lifted before the piece was covered ('gaps', 'missed'), or the phone refused to save it ('unsaved', until it is).
  const [short, setShort] = useState<'gaps' | 'missed' | 'unsaved' | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const finished = done.has(i);
  useEffect(() => (finished ? undefined : stay()), [finished]); // coloured, and left like that until the next day: a reminder leads to Today

  // Where the picture sits when whole, and when moved in on this piece.
  const fit = Math.min(box.w / art.w, box.h / art.h) || 0.1;
  const [l, t, r, b] = piece.b;
  const near = Math.max(fit, Math.min((box.w * 0.66) / (r - l), (box.h * 0.62) / (b - t), fit * 9));
  const out = { k: fit, x: (box.w - art.w * fit) / 2, y: (box.h - art.h * fit) / 2 };
  const inn = { k: near, x: box.w / 2 - ((l + r) / 2) * near, y: box.h / 2 - ((t + b) / 2) * near };

  const move = useSharedValue(0); // 0 whole picture, 1 moved in
  const fill = useSharedValue(0); // the last gaps closing once enough is rubbed
  const bloom = useSharedValue(0); // the finished picture, seen for a moment
  const rubbed = useSharedValue(Skia.Path.Make());
  const transform = useDerivedValue(() => {
    const m = move.get();
    const k = out.k * Math.pow(inn.k / out.k, m);
    const at = inn.k === out.k ? m : (k - out.k) / (inn.k - out.k);
    return [{ translateX: out.x + (inn.x - out.x) * at }, { translateY: out.y + (inn.y - out.y) * at }, { scale: k }];
  }, [out.k, out.x, out.y, inn.k, inn.x, inn.y]);

  const ready = box.w > 0;
  const open = ready && drawn; // a stroke counts from now on, and only now do the words ask for one
  useEffect(() => {
    if (!open || still === null || after) return;
    if (still) { move.set(1); return; } // VoiceOver or Reduce Motion: it opens where it would have ended
    move.set(withDelay(250, withTiming(1, { duration: 800, easing: Easing.inOut(Easing.cubic) })));
  }, [open, still, after, move]);

  // The piece is in the picture and nothing moves any more: the moment to ask for a rating, if one is due.
  useEffect(() => {
    if (after !== 'rest') return;
    let here = true;
    void ratingMoment(() => here);
    return () => { here = false; };
  }, [after]);

  // The rubbed line is kept as plain points and rebuilt; the drawing library's paths can't be added to.
  const [rubbing] = useState(() => new Rubbing(piece.s));

  const finish = () => {
    if (!rubbing.end()) return;
    const before = done.size;
    recheckDay(); // the date as it is now, not as it was when the screen opened
    if (!attempt(() => colourPiece(pic, i, currentDay()), "Couldn't colour it")) {
      rubbing.reopen();
      setShort('unsaved');
      noteRefused(keyOf(pic, i));
      return;
    }
    noteColoured(keyOf(pic, i));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    AccessibilityInfo.announceForAccessibility(say(`Coloured. ${before + 1} of ${PIECES}.`));
    if (still !== false) { fill.set(1); move.set(0); setAfter('rest'); return; }
    const rest = () => setAfter('rest');
    fill.set(withTiming(1, { duration: 450 }));
    if (before) {
      setAfter('moving');
      move.set(withDelay(650, withTiming(0, { duration: 1000, easing: Easing.inOut(Easing.cubic) }, () => { 'worklet'; scheduleOnRN(rest); })));
      return;
    }
    setAfter('glimpse');
    move.set(withDelay(650, withTiming(0, { duration: 1000, easing: Easing.inOut(Easing.cubic) })));
    bloom.set(withDelay(1750, withSequence(withTiming(1, { duration: 900 }), withDelay(1600, withTiming(0, { duration: 900 }, () => { 'worklet'; scheduleOnRN(rest); })))));
  };

  const rub = (x: number, y: number, start: boolean) => {
    const r = rubbing.to([(x - inn.x) / inn.k, (y - inn.y) / inn.k], start, BRUSH / inn.k);
    if (!r) return;
    if (start) move.set(1); // a finger put down while the picture is still moving in ends that at once: this stroke counts
    rubbed.set(r.path);
    if (r.tick) void Haptics.selectionAsync().catch(() => {});
    if (r.enough) finish();
  };

  const pan = Gesture.Pan().runOnJS(true).minDistance(0).maxPointers(1).enabled(!finished && open)
    .onBegin(e => rub(e.x, e.y, true)).onUpdate(e => rub(e.x, e.y, false)).onFinalize(() => setShort(s => (s === 'unsaved' ? s : rubbing.short())));
  const fillLabel = short === 'unsaved' ? 'Try again' : 'Fill it in';

  const all = { x: 0, y: 0, width: art.w, height: art.h };
  return (
    <SafeAreaView style={st.page} edges={['left', 'right', 'bottom']}>
      <GestureDetector gesture={pan}>
        <View style={st.stage} testID="stage" onLayout={(e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
          accessible accessibilityLabel={say(finished ? 'The picture with your new piece' : `The piece to colour. Use the ${fillLabel} button below.`)}>
          {ready ? (
            <Canvas style={{ flex: 1 }}>
              <Group transform={transform}>
                <Scene {...layers} />
                {!finished ? <Path path={path} color={piece.k} opacity={0.16} /> : null}
                {!finished ? <Path path={path} color="#16211f" style="stroke" strokeWidth={2.2 / near} /> : null}
                {layers.color ? (
                  <Group clip={path}>
                    <Mask mask={<Path path={rubbed} color="white" style="stroke" strokeWidth={(BRUSH * 2) / near} strokeCap="round" strokeJoin="round" />}>
                      <Image image={layers.color} {...all} fit="fill" />
                    </Mask>
                    <Image image={layers.color} {...all} fit="fill" opacity={fill} />
                  </Group>
                ) : null}
                {layers.color && after === 'glimpse' ? <Image image={layers.color} {...all} fit="fill" opacity={bloom} /> : null}
                {after === 'rest' && tomorrow !== null ? <Ring id={pic} i={tomorrow} k={out.k} /> : null}
                {finished && done.size >= PIECES && layers.color ? <Image image={layers.color} {...all} fit="fill" opacity={fill} /> : null}
              </Group>
            </Canvas>
          ) : null}
        </View>
      </GestureDetector>
      <View style={st.foot}>
        {finished ? (
          <>
            <Body style={st.mid}>{done.size >= PIECES ? 'That was the last piece. Your picture is finished.'
              : after === 'glimpse' && finishes ? `One piece a day, and by ${longDate(finishes)} it looks like this.`
              : `Piece ${done.size} of ${PIECES}.${waiting ? '' : ` ${tomorrow === null ? next : CIRCLED}`}`}</Body>
            {waiting ? <Button label="Colour another" onPress={() => { dropRating(); if (needsPro) router.replace('/pro'); else onNext(); }} hint={`${waiting} waiting`} /> : null}
            <Button label="See the picture" kind={waiting ? 'quiet' : 'primary'} onPress={() => router.dismissTo('/')} />
          </>
        ) : (
          <>
            <Muted style={st.mid}>{open ? RUB[short ?? 'start'] : 'Opening the picture…'}</Muted>
            <Button label={fillLabel} kind={short === 'unsaved' ? 'primary' : 'quiet'} disabled={!drawn} onPress={finish} hint="Colours the piece without rubbing" />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const useSt = themed(c => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.bg },
  stage: { flex: 1, overflow: 'hidden' },
  // Two lines of words and a button: the picture must not shift when the words get shorter.
  foot: { padding: S.m, gap: 10, minHeight: 142, maxWidth: 640, width: '100%', alignSelf: 'center' },
  mid: { textAlign: 'center' },
}));
