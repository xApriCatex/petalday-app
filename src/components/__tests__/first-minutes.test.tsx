// The first five minutes: one tap to the first piece, words when the rubbing stops short, the glimpse of the finished
// picture, tomorrow's piece circled, and the rating asked for at that moment only. The drawing itself is pretend here.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as StoreReview from 'expo-store-review';
import { AccessibilityInfo, Alert, AppState } from 'react-native';

import Colour from '../../app/colour';
import Today from '../../app/index';
import Pictures from '../../app/pictures';
import Privacy from '../../app/privacy';
import Welcome from '../../app/welcome';
import { addDays, longDate, today } from '../../lib/dates';
import type { PicId } from '../../lib/pictures';
import { ASK_AT, dropRating, SETTLE_MS } from '../../lib/rate';
import { getData, replaceYear, setSetting } from '../../lib/store';
import { notify } from '../confirm';
import { staying } from '../stay';
import { useBigText } from '../ui';

type Anim = { to: number; done: (() => void)[] };
const mockNav: string[] = [];
const mockRuns: Anim[] = []; // animations started, in order; land() ends them
const mockSet: number[] = []; // numbers set at once, with no animation
const mockPan: Record<string, (e?: { x: number; y: number }) => void> = {};
const mockTouch = { on: false }; // whether the rubbing gesture is switched on
const mockArt = { drawn: true };
const mockFocus: (() => void | (() => void))[] = [];
const mockMarks: number[] = [];
const disk = { full: false, mem: {} as Record<string, string> };

jest.mock('expo-router', () => ({
  router: { push: (to: string) => { mockNav.push(`push ${to}`); }, replace: (to: string) => { mockNav.push(`replace ${to}`); }, dismissTo: (to: string) => { mockNav.push(`back to ${to}`); } },
  Redirect: () => null, useLocalSearchParams: () => ({}), useFocusEffect: (f: () => void | (() => void)) => { mockFocus[0] = f; },
}));
jest.mock('../../lib/db', () => jest.requireActual('../../lib/db.ts'));
jest.mock('../../lib/pro', () => jest.requireActual('../../lib/pro.ts'));
jest.mock('../ui', () => { const real = jest.requireActual('../ui'); return { ...real, useBigText: jest.fn(() => false) }; });
jest.mock('../painting', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    MOUNT: 10, mount: {}, pathsOf: () => ({}), Scene: () => null, Painting: () => null, poster: () => new Promise(() => {}),
    useLayers: (id: string) => ({ id, art: { w: 967, h: 1200 }, color: mockArt.drawn ? {} : null, ink: mockArt.drawn ? {} : null }),
    Ring: (p: { i: number }) => { mockMarks.push(p.i); return null; },
    Hung: (p: { mark?: number | null }) => <Text>{`circled: ${p.mark ?? 'none'}`}</Text>,
  };
});
jest.mock('@shopify/react-native-skia', () => {
  const { View } = jest.requireActual('react-native');
  const line = { moveTo() {}, lineTo() {}, build: () => ({}) };
  return { Canvas: View, Group: View, Mask: View, Image: () => null, Path: () => null, Skia: { Path: { Make: () => ({}) }, PathBuilder: { Make: () => line } } };
});
jest.mock('react-native-reanimated', () => ({
  Easing: { inOut: () => 0, cubic: 0 }, useDerivedValue: (f: () => unknown) => ({ get: f }),
  useSharedValue: (v: unknown) => jest.requireActual('react').useState(() => {
    let now = v;
    return { get: () => now, set: (a: unknown) => {
      if (a && typeof a === 'object' && 'done' in a) { mockRuns.push(a as Anim); now = (a as Anim).to; return; }
      if (typeof a === 'number') mockSet.push(a);
      now = a;
    } };
  })[0],
  withTiming: (to: number, _: unknown, cb?: (ended: boolean) => void) => ({ to, done: cb ? [() => cb(true)] : [] }),
  withDelay: (_: number, a: Anim) => a,
  withSequence: (...all: Anim[]) => ({ to: all[all.length - 1].to, done: all.flatMap(a => a.done) }),
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (f: () => void) => f() }));
jest.mock('react-native-gesture-handler', () => {
  const pan: Record<string, unknown> = {};
  for (const k of ['runOnJS', 'minDistance', 'maxPointers']) pan[k] = () => pan;
  pan.enabled = (on: boolean) => { mockTouch.on = on; return pan; };
  for (const k of ['onBegin', 'onUpdate', 'onFinalize']) pan[k] = (f: () => void) => { mockPan[k] = f; return pan; };
  return { Gesture: { Pan: () => pan }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('expo-haptics', () => ({ NotificationFeedbackType: { Success: 's' }, notificationAsync: async () => {}, selectionAsync: async () => {} }));

const land = () => act(async () => { for (const a of mockRuns.splice(0)) a.done.forEach(f => f()); });
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const tap = async (label: string | RegExp) => { await pass(500); await fireEvent.press(screen.getByLabelText(label)); }; // separate taps
const has = (words: string | RegExp) => screen.queryByText(words) !== null;
const FINISH = longDate('2027-12-23');
/** An empty year. A restore keeps the free pieces used, so that count is put back by hand. */
const empty = () => { replaceYear({ started: {}, pieces: {}, settings: { active: 'trellis', onboarded: true } }); setSetting('used', 0); setSetting('rateAsked', 0); };
/** `n` pieces of one picture, one a day, the last of them today (or `late` days ago). */
const seed = (n: number, late = 0, pic: PicId = 'trellis') => {
  empty();
  const start = addDays(today(), 1 - n - late);
  replaceYear({ started: { [pic]: start }, pieces: Object.fromEntries(Array.from({ length: n }, (_, i) => [`${pic}:${i}`, addDays(start, i)])), settings: { active: pic, onboarded: true } });
};
const layOut = () => fireEvent(screen.getByTestId('stage'), 'layout', { nativeEvent: { layout: { width: 375, height: 470 } } });
/** The colouring screen, laid out; land() moves it in on its piece. */
const openPiece = async () => {
  const view = await render(<Colour />);
  await layOut();
  await pass(10);
  return view;
};
/** Today comes to the front; gives back how to leave it. */
const openToday = async () => {
  const view = await render(<Today />);
  let leave: void | (() => void);
  await act(async () => { leave = mockFocus[0](); });
  return async () => { if (leave) leave(); await view.unmount(); };
};
/** The finger goes down at the first place, along the others and is lifted. A gesture that is switched off hears nothing of it. */
const drag = (...at: [number, number][]) => act(async () => {
  if (!mockTouch.on) return;
  const [down, ...on] = at.map(([x, y]) => ({ x, y }));
  mockPan.onBegin(down); on.forEach(p => mockPan.onUpdate(p)); mockPan.onFinalize();
});
/** One stroke to and fro, over the whole of the piece and beyond it. */
const rubAll = () => drag(...Array.from({ length: 24 }, (_, i): [number, number] => [i % 4 === 0 || i % 4 === 3 ? 30 : 345, 60 + Math.floor(i / 2) * 32]));

let request: jest.SpyInstance;
let reader: jest.SpyInstance;
let motion: jest.SpyInstance;
let toApp: ((s: string) => void)[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 24, 12) });
  mockNav.length = 0; mockRuns.length = 0; mockSet.length = 0; mockMarks.length = 0; mockFocus.length = 0;
  disk.full = false; disk.mem = {}; toApp = []; mockTouch.on = false; mockArt.drawn = true;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => disk.mem[k] ?? null, removeItem: (k: string) => { delete disk.mem[k]; },
    setItem: (k: string, v: string) => { if (disk.full) throw new Error('full'); disk.mem[k] = v; },
  } });
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, f) => { toApp.push(f as (s: string) => void); return { remove() {} } as never; });
  motion = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  reader = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  jest.spyOn(StoreReview, 'isAvailableAsync').mockResolvedValue(true);
  request = jest.spyOn(StoreReview, 'requestReview').mockResolvedValue();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.mocked(useBigText).mockReturnValue(false);
  dropRating();
  empty();
});
afterEach(() => { jest.useRealTimers(); });

describe('one tap to the first piece', () => {
  test('Start opens the first piece itself, with Today underneath', async () => {
    setSetting('onboarded', false);
    await render(<Welcome />);
    await tap('Start with Trellis');
    expect(mockNav).toEqual(['replace /', 'push /colour']);
    expect(getData().settings.onboarded).toBe(true);
  });
  test.each([false, true])('the way in is never scrolled off the screen (large text: %s)', async big => {
    jest.mocked(useBigText).mockReturnValue(big);
    await render(<Welcome />);
    type Node = { type: string; children: (Node | string)[] | null };
    const page = (n: Node | string): Node[] => (typeof n === 'string' ? [] : n.type === 'RCTScrollView' ? [n] : (n.children ?? []).flatMap(page));
    const pages = page(screen.toJSON() as unknown as Node);
    expect(pages).toHaveLength(1);
    const inPage = (label: string) => JSON.stringify(pages[0]).includes(`"accessibilityLabel":"${label}"`);
    expect(screen.getByLabelText('Start with Trellis')).toBeTruthy();
    expect(inPage('Start with Trellis')).toBe(false);
    expect(screen.getByLabelText('Choose another picture')).toBeTruthy();
    expect(inPage('Choose another picture')).toBe(big); // two buttons in very large letters would leave no page
  });
  test('a full phone says so and stays on the welcome', async () => {
    setSetting('onboarded', false);
    await render(<Welcome />);
    disk.full = true;
    await tap('Start with Trellis');
    expect(mockNav).toEqual([]);
    expect(Alert.alert).toHaveBeenCalledTimes(1);
  });
  test('a picture not started goes straight to its first piece, the chosen one included; one under way to where it stands', async () => {
    seed(1);
    setSetting('active', 'roses');
    await render(<Pictures />);
    await tap('Colour Rose Wreaths');
    expect(mockNav.splice(0)).toEqual(['back to /', 'push /colour']);
    await tap('Colour Floral Wreath');
    expect(mockNav.splice(0)).toEqual(['back to /', 'push /colour']);
    await tap('Colour Trellis');
    expect(mockNav).toEqual(['back to /']);
    expect(getData().settings.active).toBe('trellis');
    expect(screen.queryByLabelText('Colour Trellis')).toBeNull(); // chosen and under way: nothing to press
  });
  test('with the free pieces used, choosing a picture opens no colouring', async () => {
    seed(14);
    await render(<Pictures />);
    await tap('Colour Rose Wreaths');
    expect(mockNav).toEqual(['back to /']);
  });
  test('large text puts the button above the picture', async () => {
    const order = async (big: boolean) => {
      jest.mocked(useBigText).mockReturnValue(big);
      const view = await render(<Today />);
      const all = JSON.stringify(view.toJSON());
      await view.unmount();
      expect(all).toContain('Colour the first piece');
      return all.indexOf('Colour the first piece') < all.indexOf('circled: ');
    };
    expect(await order(false)).toBe(false);
    expect(await order(true)).toBe(true);
  });
});

describe('the rubbing', () => {
  test('lifting the finger too soon says what is missing', async () => {
    await openPiece(); await land();
    expect(has('Rub the shape with your finger to colour it.')).toBe(true);
    await drag([5, 5], [12, 5]);
    expect(has('Rub inside the outlined shape.')).toBe(true);
    await drag([150, 260], [230, 210]);
    expect(has('Keep rubbing, right up to the edges.')).toBe(true);
    expect(Object.keys(getData().pieces)).toHaveLength(0);
    await rubAll();
    expect(Object.keys(getData().pieces)).toEqual(['trellis:0']);
  });
  test('a quick first stroke counts, and ends the moving in at once', async () => {
    await openPiece();
    expect(mockRuns).toHaveLength(1); // still moving in
    expect(mockSet).toEqual([]);
    await drag([150, 260], [230, 210]);
    expect(mockSet).toEqual([1]);
    expect(has('Keep rubbing, right up to the edges.')).toBe(true);
    await rubAll();
    expect(Object.keys(getData().pieces)).toEqual(['trellis:0']);
  });
  test('the words ask for a stroke exactly when one would count, also before the phone has said whether things may move', async () => {
    reader.mockReturnValue(new Promise(() => {}));
    const asks = () => [has('Rub the shape with your finger to colour it.'), mockTouch.on];
    mockArt.drawn = false;
    const a = await render(<Colour />); expect(asks()).toEqual([false, false]);
    await layOut(); expect(asks()).toEqual([false, false]);
    expect(has('Opening the picture…')).toBe(true);
    await a.unmount();
    mockArt.drawn = true;
    await render(<Colour />); expect(asks()).toEqual([false, false]);
    await layOut(); expect(asks()).toEqual([true, true]);
    await rubAll();
    expect(Object.keys(getData().pieces)).toEqual(['trellis:0']);
    expect(mockTouch.on).toBe(false);
  });
});

test('a reminder tapped while a piece is being coloured leaves it alone; once it is coloured, it leads to Today', async () => {
  const view = await openPiece();
  expect(staying()).toBe(true);
  await land(); await rubAll();
  expect(staying()).toBe(false);
  await view.unmount();
  setSetting('active', 'wreath'); // another picture, whose first piece waits
  const again = await openPiece();
  expect(staying()).toBe(true);
  await again.unmount(); // gone back without colouring
  expect(staying()).toBe(false);
});

describe('a piece the phone could not save', () => {
  const WORDS = "Not saved yet. No need to rub again, just tap Try again.";
  test('rubbed enough: one message, words that say what to do, and one tap does it', async () => {
    setSetting('active', 'wreath');
    await openPiece(); await land();
    disk.full = true; await rubAll();
    expect(Alert.alert).toHaveBeenCalledTimes(1); // not one for every point of the stroke
    expect(has(WORDS)).toBe(true);
    expect(has(/Keep rubbing/)).toBe(false);
    expect(screen.queryByLabelText('Fill it in')).toBeNull();
    await tap('Try again');
    expect(Alert.alert).toHaveBeenCalledTimes(2);
    expect(has(WORDS)).toBe(true);
    disk.full = false; await tap('Try again');
    expect(Object.keys(getData().pieces)).toEqual(['wreath:0']);
  });
  test('a touch on the picture tries again too', async () => {
    setSetting('active', 'wreath');
    await openPiece(); await land();
    disk.full = true; await rubAll();
    disk.full = false; await drag([180, 200], [185, 200]);
    expect(Object.keys(getData().pieces)).toEqual(['wreath:0']);
    expect(Alert.alert).toHaveBeenCalledTimes(1);
  });
  test('filled in with the button: the words stay until it is saved', async () => {
    setSetting('active', 'wreath');
    await openPiece(); await land();
    disk.full = true; await tap('Fill it in');
    expect(has(WORDS)).toBe(true);
    await drag([150, 260], [230, 210]);
    expect(has(WORDS)).toBe(true);
  });
});

describe('the reward', () => {
  test('the first piece shows the finished picture and its day, then the piece that comes tomorrow', async () => {
    await openPiece(); await land();
    await tap('Fill it in');
    expect(has(`One piece a day, and by ${FINISH} it looks like this.`)).toBe(true);
    expect(mockMarks).toEqual([]);
    await land();
    expect(has("Piece 1 of 365. The next piece comes tomorrow: the circled one.")).toBe(true);
    expect(mockMarks.at(-1)).toBe(1);
  });
  test('the second piece goes back to the picture without it', async () => {
    seed(1, 1);
    await openPiece(); await land();
    await tap('Fill it in');
    expect(has(/looks like this/)).toBe(false);
    await land();
    expect(has("Piece 2 of 365. The next piece comes tomorrow: the circled one.")).toBe(true);
  });
  test('Today says the same and circles the same piece; with one waiting, or Pro needed, it circles none', async () => {
    seed(1);
    const a = await render(<Today />);
    expect(has("1 of 365 coloured. The next piece comes tomorrow: the circled one.")).toBe(true);
    expect(has('circled: 1')).toBe(true);
    await a.unmount();
    seed(1, 1);
    const b = await render(<Today />);
    expect(has('circled: none')).toBe(true);
    await b.unmount();
    seed(14);
    await render(<Today />);
    expect(has('circled: none')).toBe(true);
    expect(has('14 of 365 coloured. The next piece comes tomorrow.')).toBe(true);
  });
});

describe('43y: nothing moves by itself with VoiceOver or Reduce Motion on, or when the phone does not say', () => {
  test.each([
    ['VoiceOver', () => reader.mockResolvedValue(true)],
    ['Reduce Motion', () => motion.mockResolvedValue(true)],
    ['a question that fails', () => reader.mockRejectedValue(new Error('no answer'))],
    ['a question never answered', () => reader.mockReturnValue(new Promise(() => {}))],
  ])('%s', async (_, set) => {
    set();
    await openPiece(); await pass(1000);
    expect(mockRuns).toEqual([]);
    expect(mockSet).toEqual([1]); // it opens moved in, where the piece can be coloured
    await tap('Fill it in');
    expect(mockRuns).toEqual([]);
    expect(has("Piece 1 of 365. The next piece comes tomorrow: the circled one.")).toBe(true);
  });
  test('filled in before the phone has answered, a late answer moves nothing', async () => {
    let answer!: (on: boolean) => void;
    reader.mockReturnValue(new Promise(r => { answer = r; }));
    await openPiece();
    await fireEvent.press(screen.getByLabelText('Fill it in'));
    await act(async () => { answer(false); });
    await pass(1000);
    expect(mockRuns).toEqual([]);
    expect(mockSet).toEqual([1, 0]); // filled, and the whole picture
  });
});

describe('the rating is asked for at that moment only (41r, 43fx)', () => {
  const colourOne = async () => { const view = await openPiece(); await land(); await tap('Fill it in'); return view; };
  /** The second piece ever, on the second day: the first one that may ask. */
  const second = () => { seed(1, 1); return colourOne(); };
  test('not after the first piece, neither there nor on Today', async () => {
    const view = await colourOne(); await land(); await pass(SETTLE_MS * 2); await view.unmount();
    await openToday(); await pass(SETTLE_MS * 2);
    expect(request).not.toHaveBeenCalled();
    expect(getData().settings.rateAsked).toBe(0);
  });
  test('once the second piece is in the picture and nothing moves', async () => {
    await second(); await pass(SETTLE_MS * 2);
    expect(request).not.toHaveBeenCalled(); // the picture is still moving back
    await land(); await pass(SETTLE_MS);
    expect(request).toHaveBeenCalledTimes(1);
    expect(getData().settings.rateAsked).toBe(1);
  });
  test('the first piece of another picture on the same day is a second piece too, asked about after its glimpse', async () => {
    seed(1); setSetting('active', 'roses');
    await colourOne(); await pass(SETTLE_MS * 2);
    expect(has(/looks like this/)).toBe(true);
    expect(request).not.toHaveBeenCalled();
    await land(); await pass(SETTLE_MS);
    expect(request).toHaveBeenCalledTimes(1);
  });
  test('the privacy page says from which piece on', async () => {
    await render(<Privacy />);
    expect(ASK_AT[0]).toBe(2);
    expect(has(/^From your second piece on, Petalday may now and then ask Apple to show its standard rating prompt after you have colou?red a piece/)).toBe(true);
  });
  test('gone back to Today before it came, it is asked there, once', async () => {
    const view = await second(); await land(); await pass(500); await view.unmount();
    await openToday(); await pass(SETTLE_MS * 2);
    expect(request).toHaveBeenCalledTimes(1);
  });
  test('gone on to Settings, sharing or the picture up close, it is dropped for good', async () => {
    const view = await second(); await view.unmount();
    const leave = await openToday(); await pass(500); await leave(); await pass(SETTLE_MS);
    await openToday(); await pass(SETTLE_MS);
    expect(request).not.toHaveBeenCalled();
    expect(getData().settings.rateAsked).toBe(0);
  });
  test('tapping Share drops it, before the picture is even made', async () => {
    const view = await second(); await view.unmount();
    await openToday(); await pass(500);
    await fireEvent.press(screen.getByLabelText('Share it so far')); await pass(SETTLE_MS);
    expect(request).not.toHaveBeenCalled();
  });
  test('the app left and opened again hours later: nothing comes up', async () => {
    const view = await second(); await land(); await pass(500);
    await act(async () => { toApp.forEach(f => f('background')); });
    await pass(3 * 3600_000);
    await act(async () => { toApp.forEach(f => f('active')); });
    await view.unmount(); await openToday(); await pass(SETTLE_MS);
    expect(request).not.toHaveBeenCalled();
  });
  // A picture for each: a refused piece is remembered for as long as the app runs, so for the rest of this file.
  test.each([['on the same screen', 'wreath'], ['after backing out and opening it again', 'roses']] as const)('never after a piece that could not be saved at first, saved %s; but after the next one', async (_, pic) => {
    seed(1, 1, pic);
    let view = await openPiece(); await land();
    disk.full = true; await tap('Fill it in');
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    disk.full = false;
    if (pic === 'roses') { await view.unmount(); await (await openToday())(); view = await openPiece(); await land(); }
    await tap(pic === 'roses' ? 'Fill it in' : 'Try again'); await land(); await pass(SETTLE_MS);
    expect(Object.keys(getData().pieces)).toEqual([`${pic}:0`, `${pic}:1`]);
    await view.unmount();
    const leave = await openToday(); await pass(SETTLE_MS); await leave();
    expect(request).not.toHaveBeenCalled();
    jest.setSystemTime(new Date(2026, 11, 25, 12));
    await colourOne(); await land(); await pass(SETTLE_MS);
    expect(request).toHaveBeenCalledTimes(1);
  });
  test('a message on the screen, or a year that needs attention, ends the moment', async () => {
    const view = await second(); await land(); await pass(500);
    notify('A message', 'about anything'); await pass(SETTLE_MS);
    expect(request).not.toHaveBeenCalled();
    await view.unmount();
    // The picture on the screen has days still to come, so Today is offering to move them back.
    const again = await second(); await again.unmount();
    await openToday(); await pass(500);
    const d = getData();
    await act(async () => { replaceYear({ ...d, started: { ...d.started, roses: '2028-01-01' }, pieces: { ...d.pieces, 'roses:0': '2028-01-01' }, settings: { ...d.settings, active: 'roses' } }); });
    await pass(SETTLE_MS);
    expect(request).not.toHaveBeenCalled();
  });
  test('sent on to Pro for the next piece, it is dropped', async () => {
    seed(13, 2); setSetting('rateAsked', 0);
    const view = await colourOne(); await land();
    await tap('Colour another');
    expect(mockNav).toEqual(['replace /pro']);
    await view.unmount(); await openToday(); await pass(SETTLE_MS);
    expect(request).not.toHaveBeenCalled();
  });
  test('gone on to colour another, it is dropped, and the next piece earns a new one', async () => {
    seed(1, 3);
    const view = await colourOne(); await land();
    await tap('Colour another');
    expect(mockNav).toEqual([]);
    expect(has('Opening the picture…')).toBe(true); // the next piece, not laid out yet
    await view.unmount();
    const leave = await openToday(); await pass(SETTLE_MS); await leave();
    expect(request).not.toHaveBeenCalled();
    await colourOne(); await land(); await pass(SETTLE_MS);
    expect(request).toHaveBeenCalledTimes(1);
  });
  test('an update from the live version asks nothing on opening, and one asked before stays unasked at the next piece', async () => {
    for (const n of [1, 2, 3, 40]) {
      disk.mem = {}; seed(n, 1);
      const leave = await openToday(); await pass(SETTLE_MS); await leave();
    }
    expect(request).not.toHaveBeenCalled();
    seed(3, 1); await colourOne(); await land(); await pass(SETTLE_MS);
    expect(request).not.toHaveBeenCalled();
  });
});
