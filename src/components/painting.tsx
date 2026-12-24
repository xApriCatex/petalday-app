// The picture as it stands: warm paper, the pen outline, and the museum's own colour wherever a piece has been done.
import { Canvas, Circle, drawAsImage, FillType, Group, Image, ImageFormat, Path, Rect, type SkImage, type SkPath, Skia, useImage } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { type Art, artOf, type PicId, PICTURES, PIECES } from '@/lib/pictures';
import { AppError } from '@/lib/error-words';

export const PAPER = '#f9f6ee';

const pathCache = new Map<PicId, SkPath[]>();
/** The 365 outlines, made once per picture. */
export function pathsOf(id: PicId): SkPath[] {
  let p = pathCache.get(id);
  if (!p) {
    p = artOf(id).pieces.map(x => Skia.Path.MakeFromSVGString(x.d) ?? Skia.Path.Make());
    pathCache.set(id, p);
  }
  return p;
}

function joined(paths: readonly SkPath[], keep: (i: number) => boolean): SkPath {
  const b = Skia.PathBuilder.Make().setFillType(FillType.Winding);
  paths.forEach((p, i) => { if (keep(i)) b.addPath(p); });
  return b.build();
}

export type Layers = { id: PicId; art: Art; done: SkPath; rest: SkPath; share: number; color: SkImage | null; ink: SkImage | null };

export function useLayers(id: PicId, done: ReadonlySet<number>): Layers {
  const color = useImage(PICTURES[id].color);
  const ink = useImage(PICTURES[id].ink);
  return useMemo(() => {
    const paths = pathsOf(id);
    return { id, art: artOf(id), done: joined(paths, i => done.has(i)), rest: joined(paths, i => !done.has(i)), share: done.size / PIECES, color, ink };
  }, [id, done, color, ink]);
}

/** Drawn in the picture's own units; the caller scales it. No hooks, so the poster can draw it off screen. */
export function Scene({ art, done, rest, share, color, ink }: Layers) {
  const all = { x: 0, y: 0, width: art.w, height: art.h };
  if (share >= 1 && color) return <Image image={color} {...all} fit="fill" />;
  return (
    <Group clip={Skia.XYWHRect(0, 0, art.w, art.h)}>
      <Rect {...all} color={PAPER} />
      {/* The plain ground is nobody's piece: it warms up evenly as the year goes by. */}
      <Rect {...all} color={art.ground} opacity={share} />
      <Path path={rest} color={PAPER} />
      {ink ? <Image image={ink} {...all} fit="fill" /> : null}
      {color ? <Group clip={done}><Image image={color} {...all} fit="fill" /></Group> : null}
    </Group>
  );
}

// The paper is light in dark mode too, so the ring keeps its light-mode red, on white so that it is found among red flowers.
const MARK = '#8f2f22';
const RING = 15; // the smallest ring, in points from its middle
/** One piece ringed in the picture. `k` is how many points one of the picture's units takes on the screen. Never in the poster. */
export function Ring({ id, i, k }: { id: PicId; i: number; k: number }) {
  const [l, t, r, b] = artOf(id).pieces[i].b;
  const at = { cx: (l + r) / 2, cy: (t + b) / 2, r: Math.max(RING / k, Math.hypot(r - l, b - t) / 2 + 3 / k) };
  return (
    <Group>
      <Circle {...at} color="#ffffff" style="stroke" strokeWidth={7 / k} />
      <Circle {...at} color={MARK} style="stroke" strokeWidth={3 / k} />
    </Group>
  );
}

/** The whole picture, fitted to a width, on its mount. */
export function Painting({ id, done, width, label }: { id: PicId; done: ReadonlySet<number>; width: number; label: string }) {
  return <Hung layers={useLayers(id, done)} width={width} label={label} />;
}

/** The same, for a screen that already holds the picture's layers. `mark` is a piece to circle. */
export function Hung({ layers, width, label, mark = null }: { layers: Layers; width: number; label: string; mark?: number | null }) {
  const height = Math.round((width * layers.art.h) / layers.art.w);
  const k = width / layers.art.w;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={[st.mount, { width: width + 2 * MOUNT }]}>
      <Canvas style={{ width, height }}>
        <Group transform={[{ scale: k }]}><Scene {...layers} />{mark !== null ? <Ring id={layers.id} i={mark} k={k} /> : null}</Group>
      </Canvas>
    </View>
  );
}

export const MOUNT = 10;
const st = StyleSheet.create({
  mount: { padding: MOUNT, backgroundColor: '#ffffff', alignSelf: 'center', boxShadow: '0px 2px 10px rgba(22, 33, 31, 0.22)' },
});

export const mount = st.mount;

/** The picture as a full-size JPEG for printing or sharing. */
export async function poster(l: Layers): Promise<Uint8Array> {
  if (!l.color || !l.ink) throw new AppError("The picture hasn't finished loading. Try again in a moment.");
  const k = l.color.width() / l.art.w;
  const img = await drawAsImage(<Group transform={[{ scale: k }]}><Scene {...l} /></Group>, { width: l.color.width(), height: Math.round(l.art.h * k) });
  const bytes = img?.encodeToBytes(ImageFormat.JPEG, 94);
  if (!bytes?.length) throw new AppError("Couldn't make the picture file. Try again.");
  return bytes;
}
