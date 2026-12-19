// The picture full screen: pinch and drag to look closer; tap an uncoloured piece to colour that one.
import { Canvas, Group, Path } from '@shopify/react-native-skia';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { pathsOf, Scene, useLayers } from '@/components/painting';
import { Button, Muted } from '@/components/ui';
import { useToday } from '@/lib/clock';
import { pieceAt } from '@/lib/hit';
import { PICTURES, PIECES } from '@/lib/pictures';
import { usePro } from '@/lib/pro';
import { blockedBy, useData } from '@/lib/store';
import { say } from '@/lib/words';
import { nextWords, progressOf } from '@/lib/year';
import { S, themed, useC } from '@/theme';

const MOST = 8;

/** Keeps a picture's drift from the centre small enough to keep it on the screen. */
function hold(v: number, size: number, room: number) {
  'worklet';
  const most = Math.max(0, (size - room) / 2);
  return Math.max(-most, Math.min(most, v));
}

export default function Look() {
  const st = useSt();
  const c = useC();
  const d = useData();
  const day = useToday();
  const { pro } = usePro();
  const pic = d.settings.active;
  const p = progressOf(d, pic, day);
  const layers = useLayers(pic, p.done);
  const { w, h } = layers.art;
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [picked, setPicked] = useState<number | null>(null);
  const why = blockedBy(pic, day, d, pro);

  const fit = Math.min(box.w / w, box.h / h) || 0.1;
  const zoom = useSharedValue(1);
  const x = useSharedValue(0); // how far the picture's middle has drifted from the screen's, in points
  const y = useSharedValue(0);
  const pinching = useSharedValue(false); // two fingers own the picture: a drag already under way lets go
  const from = useSharedValue({ zoom: 1, x: 0, y: 0, fx: 0, fy: 0 });
  const transform = useDerivedValue(() => {
    const k = fit * zoom.get();
    return [{ translateX: box.w / 2 + x.get() - (w * k) / 2 }, { translateY: box.h / 2 + y.get() - (h * k) / 2 }, { scale: k }];
  }, [fit, box.w, box.h, w, h]);

  const pinch = Gesture.Pinch()
    .onStart(e => { pinching.set(true); from.set({ zoom: zoom.get(), x: x.get(), y: y.get(), fx: e.focalX - box.w / 2, fy: e.focalY - box.h / 2 }); })
    .onUpdate(e => {
      const f = from.get();
      const z = Math.max(1, Math.min(MOST, f.zoom * e.scale));
      const k = z / f.zoom;
      zoom.set(z);
      x.set(hold(f.fx - (f.fx - f.x) * k, w * fit * z, box.w));
      y.set(hold(f.fy - (f.fy - f.y) * k, h * fit * z, box.h));
    })
    .onFinalize(() => { pinching.set(false); });
  const pan = Gesture.Pan().maxPointers(1)
    .onChange(e => {
      if (pinching.get()) return;
      x.set(hold(x.get() + e.changeX, w * fit * zoom.get(), box.w));
      y.set(hold(y.get() + e.changeY, h * fit * zoom.get(), box.h));
    });
  const choose = (tx: number, ty: number) => {
    const k = fit * zoom.get();
    const at: [number, number] = [(tx - box.w / 2 - x.get()) / k + w / 2, (ty - box.h / 2 - y.get()) / k + h / 2];
    setPicked(pieceAt(layers.art.pieces, pathsOf(pic), p.done, at, 22 / k));
  };
  const tap = Gesture.Tap().runOnJS(true).onEnd((e, ok) => { if (ok) choose(e.x, e.y); });
  const twice = Gesture.Tap().numberOfTaps(2).onEnd((_, ok) => {
    if (!ok) return;
    const z = zoom.get() > 1.2 ? 1 : 3;
    zoom.set(withTiming(z));
    if (z === 1) { x.set(withTiming(0)); y.set(withTiming(0)); }
  });

  return (
    <SafeAreaView style={st.page} edges={['left', 'right', 'bottom']}>
      <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(twice, tap))}>
        <View style={{ flex: 1, overflow: 'hidden' }} testID="look" onLayout={e => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
          accessible accessibilityRole="image" accessibilityLabel={say(`${PICTURES[pic].name}, ${p.count} of ${PIECES} pieces coloured`)}>
          {box.w ? (
            <Canvas style={{ flex: 1 }}>
              <Group transform={transform}>
                <Scene {...layers} />
                {picked !== null ? <Path path={pathsOf(pic)[picked]} color={layers.art.pieces[picked].k} opacity={0.35} /> : null}
                {picked !== null ? <Path path={pathsOf(pic)[picked]} color={c.accent} style="stroke" strokeWidth={4} /> : null}
              </Group>
            </Canvas>
          ) : null}
        </View>
      </GestureDetector>
      <View style={st.foot}>
        {picked !== null && why !== 'finished' && why !== 'tomorrow'
          ? <Button label="Colour this piece" onPress={() => router.replace(why === 'pro' ? '/pro' : { pathname: '/colour', params: { piece: String(picked) } })} />
          : <Muted style={{ textAlign: 'center' }}>{why === 'finished' ? 'Pinch to look closer.' : why === 'tomorrow' ? `Pinch to look closer. ${nextWords(p, day)}` : 'Pinch to look closer. Tap a piece to choose it.'}</Muted>}
      </View>
    </SafeAreaView>
  );
}

const useSt = themed(c => StyleSheet.create({
  page: { flex: 1, backgroundColor: c.bg },
  foot: { padding: S.m, minHeight: 82, justifyContent: 'center', maxWidth: 640, width: '100%', alignSelf: 'center' },
}));
