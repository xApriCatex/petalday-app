// The rating request: once, at a success, while the person is still looking at it, and never later (rules 41r, 43fx).
import * as StoreReview from 'expo-store-review';
import { AppState } from 'react-native';

import { blank, type Data, keyOf } from '../model';
import type { PicId } from '../pictures';
import { asksUsed, askForRating, dropRating, FRESH_MS, noteColoured, SETTLE_MS } from '../rate';

const year = (n: number, rateAsked?: number, pic: PicId = 'trellis'): Data => ({
  ...blank(), pieces: Object.fromEntries(Array.from({ length: n }, (_, i) => [keyOf(pic, i), '2027-01-01'])),
  settings: { active: pic, onboarded: true, ...(rateAsked === undefined ? {} : { rateAsked }) },
});

let d: Data;
let full = false;
let request: jest.SpyInstance;
let toApp: (s: string) => void = () => {};
const mark = (used: number) => { if (full) return false; d = { ...d, settings: { ...d.settings, rateAsked: used } }; return true; };
const ask = (allWell = () => true) => askForRating(() => d, mark, allWell);
const front = (s: string) => { Object.defineProperty(AppState, 'currentState', { configurable: true, value: s }); toApp(s); };
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  jest.useFakeTimers();
  full = false;
  toApp = () => {};
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, f) => { toApp = f as (s: string) => void; return { remove: () => { toApp = () => {}; } } as never; });
  jest.spyOn(StoreReview, 'isAvailableAsync').mockResolvedValue(true);
  request = jest.spyOn(StoreReview, 'requestReview').mockResolvedValue();
  dropRating();
});
afterEach(() => { jest.useRealTimers(); });

test('the first piece ever coloured asks, once, after the screen has settled', async () => {
  d = year(1, 0); noteColoured();
  const asked = ask();
  await pass(SETTLE_MS - 1); expect(request).not.toHaveBeenCalled();
  await pass(1); await asked;
  expect(request).toHaveBeenCalledTimes(1);
  expect(d.settings.rateAsked).toBe(1);
  const again = ask(); await pass(SETTLE_MS); await again;
  noteColoured(); d = year(2, 1);
  const second = ask(); await pass(SETTLE_MS); await second;
  expect(request).toHaveBeenCalledTimes(1);
});

test('two screens waiting at once ask once', async () => {
  d = year(1, 0); noteColoured();
  const both = [ask(), ask()];
  await pass(SETTLE_MS); await Promise.all(both);
  expect(request).toHaveBeenCalledTimes(1);
});

test('the hundredth piece asks again, and nothing in between', async () => {
  for (const n of [2, 3, 50, 99, 100, 101]) {
    d = year(n, n > 100 ? 2 : 1); noteColoured();
    const asked = ask(); await pass(SETTLE_MS); await asked;
    expect([n, request.mock.calls.length]).toEqual([n, n >= 100 ? 1 : 0]);
  }
});

test('opening the app never asks, whatever was coloured before the update', async () => {
  for (const n of [0, 1, 2, 3, 14, 100, 365]) { d = year(n); const asked = ask(); await pass(SETTLE_MS); await asked; }
  expect(request).not.toHaveBeenCalled();
});

test('someone the old version had asked at three is not asked at four; someone it had not is asked', async () => {
  expect([0, 2, 3, 99, 100].map(n => asksUsed(year(n)))).toEqual([0, 0, 1, 1, 2]);
  // The old version counted within one picture: two and two never reached its three.
  expect(asksUsed({ ...year(2), pieces: { ...year(2).pieces, ...year(2, undefined, 'roses').pieces } })).toBe(0);
  d = year(4, 1); noteColoured(); let asked = ask(); await pass(SETTLE_MS); await asked;
  expect(request).not.toHaveBeenCalled();
  d = year(3, 0); noteColoured(); asked = ask(); await pass(SETTLE_MS); await asked;
  expect(request).toHaveBeenCalledTimes(1);
});

test.each(['background', 'inactive'])('leaving the app (%s) while it waits drops it for good; the next piece earns a new one', async state => {
  d = year(1, 0); noteColoured();
  const asked = ask(); await pass(500);
  front(state); front('active');
  await pass(SETTLE_MS); await asked;
  const later = ask(); await pass(SETTLE_MS); await later; // hours later, back on the picture
  expect(request).not.toHaveBeenCalled();
  expect(d.settings.rateAsked).toBe(0);
  d = year(2, 0); noteColoured(); const next = ask(); await pass(SETTLE_MS); await next;
  expect(request).toHaveBeenCalledTimes(1);
});

test('a moment that has gone by is dropped, also when the phone slept or its clock was set back', async () => {
  d = year(1, 0); noteColoured(); await pass(FRESH_MS);
  let asked = ask(); await pass(SETTLE_MS); await asked;
  noteColoured(); jest.setSystemTime(Date.now() + FRESH_MS); // slept: only the wall clock moved
  asked = ask(); await pass(SETTLE_MS); await asked;
  noteColoured(); const wall = Date.now(); await pass(FRESH_MS); jest.setSystemTime(wall - 1000);
  asked = ask(); await pass(SETTLE_MS); await asked;
  expect(request).not.toHaveBeenCalled();
});

test('everything is read again right before asking: the screen left, a warning up, the pieces replaced', async () => {
  d = year(1, 0); noteColoured();
  let well = true;
  let asked = ask(() => well); await pass(500); well = false; await pass(SETTLE_MS); await asked;
  expect(request).not.toHaveBeenCalled();
  well = true; asked = ask(() => well); await pass(500); d = year(0); await pass(SETTLE_MS); await asked;
  expect(request).not.toHaveBeenCalled();
});

test('a note that could not be saved asks nothing and is not remembered as asked', async () => {
  d = year(1, 0); noteColoured(); full = true;
  let asked = ask(); await pass(SETTLE_MS); await asked;
  expect(request).not.toHaveBeenCalled();
  expect(d.settings.rateAsked).toBe(0);
  full = false; d = year(2, 0); noteColoured(); asked = ask(); await pass(SETTLE_MS); await asked;
  expect(request).toHaveBeenCalledTimes(1);
});

test('refused by iOS at the last moment, it is not remembered as asked', async () => {
  d = year(1, 0); noteColoured(); request.mockRejectedValueOnce(new Error('no window'));
  const asked = ask(); await pass(SETTLE_MS); await asked;
  expect(d.settings.rateAsked).toBe(0);
});

test('where Apple offers no prompt (TestFlight) nothing is used up', async () => {
  jest.spyOn(StoreReview, 'isAvailableAsync').mockResolvedValue(false);
  d = year(1, 0); noteColoured(); const asked = ask(); await pass(SETTLE_MS); await asked;
  expect(d.settings.rateAsked).toBe(0);
  expect(request).not.toHaveBeenCalled();
});
