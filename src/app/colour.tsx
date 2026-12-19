// Colouring one piece: the picture moves in on it, a finger rubs the colour in, and the picture moves back out.
import { Canvas, Group, Image, Mask, Path, Skia } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, type LayoutChangeEvent, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Easing, useDerivedValue, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { attempt } from '@/components/attempt';
import { pathsOf, Scene, useLayers } from '@/components/painting';
import { Body, Button, Muted } from '@/components/ui';
import { currentDay, recheckDay, useToday } from '@/lib/clock';
import { parseKey } from '@/lib/model';
import { artOf, type PicId, PIECES } from '@/lib/pictures';
import { usePro } from '@/lib/pro';
import { maybeAskForRating } from '@/lib/rate';
import { Rubbing } from '@/lib/rubbing';
import { blockedBy, colourPiece, useData } from '@/lib/store';
import { say } from '@/lib/words';
import { nextWords, progressOf, suggested } from '@/lib/year';
import { S, themed } from '@/theme';

const BRUSH = 24; // half the brush's width, in points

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
  return <OnePiece key={`${pic}:${chosen}`} pic={pic} i={chosen} done={p.done} waiting={p.waiting} next={nextWords(p, day)} needsPro={why === 'pro'} onNext={() => setChosen(suggested(p.done))} />;
}

function OnePiece({ pic, i, done, waiting, next, needsPro, onNext }: {
  pic: PicId; i: number; done: ReadonlySet<number>; waiting: number; next: string; needsPro: boolean; onNext: () => void;
}) {
  const st = useSt();
  const art = artOf(pic);
  const piece = art.pieces[i];
  const path = pathsOf(pic)[i];
  // This piece stays out of the coloured layer while it is on screen, so its last gaps close gently, not at once.
  const others = useMemo(() => new Set([...done].filter(x => x !== i)), [done, i]);
  const layers = useLayers(pic, others);
  const drawn = !!layers.color && !!layers.ink;
  const [arrived, setArrived] = useState(false); // the picture has finished moving in
  const [box, setBox] = useState({ w: 0, h: 0 });
  const finished = done.has(i);

  // Where the picture sits when whole, and when moved in on this piece.
  const fit = Math.min(box.w / art.w, box.h / art.h) || 0.1;
  const [l, t, r, b] = piece.b;
  const near = Math.max(fit, Math.min((box.w * 0.66) / (r - l), (box.h * 0.62) / (b - t), fit * 9));
  const out = { k: fit, x: (box.w - art.w * fit) / 2, y: (box.h - art.h * fit) / 2 };
  const inn = { k: near, x: box.w / 2 - ((l + r) / 2) * near, y: box.h / 2 - ((t + b) / 2) * near };

  const move = useSharedValue(0); // 0 whole picture, 1 moved in
  const fill = useSharedValue(0); // the last gaps closing once enough is rubbed
  const rubbed = useSharedValue(Skia.Path.Make());
  const transform = useDerivedValue(() => {
    const m = move.get();
    const k = out.k * Math.pow(inn.k / out.k, m);
    const at = inn.k === out.k ? m : (k - out.k) / (inn.k - out.k);
    return [{ translateX: out.x + (inn.x - out.x) * at }, { translateY: out.y + (inn.y - out.y) * at }, { scale: k }];
  }, [out.k, out.x, out.y, inn.k, inn.x, inn.y]);

  const ready = box.w > 0;
  useEffect(() => {
    if (!ready || !drawn) return;
    const there = () => setArrived(true);
    move.set(withDelay(250, withTiming(1, { duration: 800, easing: Easing.inOut(Easing.cubic) }, ended => { 'worklet'; if (ended) scheduleOnRN(there); })));
  }, [ready, drawn, move]);

  // The rubbed line is kept as plain points and rebuilt; the drawing library's paths can't be added to.
  const [rubbing] = useState(() => new Rubbing(piece.s));

  const finish = () => {
    if (!rubbing.end()) return;
    const before = done.size;
    recheckDay(); // the date as it is now, not as it was when the screen opened
    if (!attempt(() => colourPiece(pic, i, currentDay()), "Couldn't colour it")) { rubbing.reopen(); return; }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    AccessibilityInfo.announceForAccessibility(say(`Coloured. ${before + 1} of ${PIECES}.`));
    fill.set(withTiming(1, { duration: 450 }));
    move.set(withDelay(650, withTiming(0, { duration: 1000, easing: Easing.inOut(Easing.cubic) })));
    void maybeAskForRating(before, before + 1);
  };

  const rub = (x: number, y: number, start: boolean) => {
    const r = rubbing.to([(x - inn.x) / inn.k, (y - inn.y) / inn.k], start, BRUSH / inn.k);
    if (!r) return;
    rubbed.set(r.path);
    if (r.tick) void Haptics.selectionAsync().catch(() => {});
    if (r.enough) finish();
  };

  const pan = Gesture.Pan().runOnJS(true).minDistance(0).maxPointers(1).enabled(!finished && arrived)
    .onBegin(e => rub(e.x, e.y, true)).onUpdate(e => rub(e.x, e.y, false));

  const all = { x: 0, y: 0, width: art.w, height: art.h };
  return (
    <SafeAreaView style={st.page} edges={['left', 'right', 'bottom']}>
      <GestureDetector gesture={pan}>
        <View style={st.stage} testID="stage" onLayout={(e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
          accessible accessibilityLabel={say(finished ? 'The picture with your new piece' : 'The piece to colour. Use the Fill it in button below.')}>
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
                {finished && done.size >= PIECES && layers.color ? <Image image={layers.color} {...all} fit="fill" opacity={fill} /> : null}
              </Group>
            </Canvas>
          ) : null}
        </View>
      </GestureDetector>
      <View style={st.foot}>
        {finished ? (
          <>
            <Body style={st.mid}>{done.size >= PIECES ? 'That was the last piece. Your picture is finished.' : `Piece ${done.size} of ${PIECES}.${waiting ? '' : ` ${next}`}`}</Body>
            {waiting ? <Button label="Colour another" onPress={needsPro ? () => router.replace('/pro') : onNext} hint={`${waiting} waiting`} /> : null}
            <Button label="See the picture" kind={waiting ? 'quiet' : 'primary'} onPress={() => router.dismissTo('/')} />
          </>
        ) : (
          <>
            <Muted style={st.mid}>{drawn ? 'Rub the shape with your finger to colour it.' : 'Opening the picture…'}</Muted>
            <Button label="Fill it in" kind="quiet" disabled={!drawn} onPress={finish} hint="Colours the piece without rubbing" />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const useSt = themed(c => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.bg },
  stage: { flex: 1, overflow: 'hidden' },
  foot: { padding: S.m, gap: 10, minHeight: 130, maxWidth: 640, width: '100%', alignSelf: 'center' },
  mid: { textAlign: 'center' },
}));
