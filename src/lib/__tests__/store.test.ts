// The store: what is saved, what is refused, and a failed read or save never losing the real year.
/* eslint-disable @typescript-eslint/no-require-imports -- a fresh store per test, which only require() inside isolateModules gives */
import { addDays } from '../dates';

const KEY = 'petalday.v1';
const DAY = '2027-03-01';

// The web storage files are tested here (the phone's SQLite is proven by the robot run, which reads the real database).
jest.mock('../db', () => jest.requireActual('../db.ts'));
jest.mock('../pro', () => jest.requireActual('../pro.ts'));

let mem: Record<string, string>;
let failSet = false;
let failGet = false;

type Store = typeof import('../store');
type Pro = typeof import('../pro');
function fresh(): { s: Store; pro: Pro } {
  let s!: Store;
  let pro!: Pro;
  jest.isolateModules(() => { s = require('../store'); pro = require('../pro'); });
  return { s, pro };
}
const saved = () => JSON.parse(mem[KEY] ?? 'null');

beforeEach(() => {
  mem = {}; failSet = false; failGet = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => { if (failGet) throw new Error('read'); return mem[k] ?? null; },
    setItem: (k: string, v: string) => { if (failSet) throw new Error('full'); mem[k] = v; },
    removeItem: (k: string) => { delete mem[k]; },
  } });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test('the first piece starts the year, and both are saved together', () => {
  const { s } = fresh();
  s.colourPiece('trellis', 7, DAY);
  expect(saved()).toMatchObject({ started: { trellis: DAY }, pieces: { 'trellis:7': DAY } });
  expect(fresh().s.getData().pieces).toEqual({ 'trellis:7': DAY });
});

test('a second piece on the same day is refused; a missed day allows two', () => {
  const { s } = fresh();
  s.colourPiece('trellis', 0, DAY);
  expect(() => s.colourPiece('trellis', 1, DAY)).toThrow(s.NOTHING_WAITING);
  s.colourPiece('trellis', 1, addDays(DAY, 2));
  s.colourPiece('trellis', 2, addDays(DAY, 2));
  expect(() => s.colourPiece('trellis', 3, addDays(DAY, 2))).toThrow(s.NOTHING_WAITING);
});

test('colouring the same piece twice changes nothing', () => {
  const { s } = fresh();
  s.colourPiece('trellis', 0, DAY);
  s.colourPiece('trellis', 0, addDays(DAY, 5));
  expect(s.getData().pieces).toEqual({ 'trellis:0': DAY });
});

test('a piece that does not exist is refused', () => {
  const { s } = fresh();
  for (const i of [-1, 365, 1.5, NaN]) expect(() => s.colourPiece('trellis', i, DAY)).toThrow('not in this picture');
  expect(saved()).toBeNull();
});

test('the fifteenth piece needs Pro, across pictures; with Pro it is coloured', async () => {
  const { s, pro } = fresh();
  for (let i = 0; i < 13; i++) s.colourPiece('trellis', i, addDays(DAY, i));
  s.colourPiece('roses', 0, DAY);
  expect(s.blockedBy('wreath', DAY)).toBe('pro');
  expect(() => s.colourPiece('wreath', 0, DAY)).toThrow('free pieces');
  await pro.buy();
  s.colourPiece('wreath', 0, DAY);
  expect(Object.keys(s.getData().pieces)).toHaveLength(15);
});

test('a save that fails changes nothing on the screen or in storage', () => {
  const { s } = fresh();
  s.colourPiece('trellis', 0, DAY);
  failSet = true;
  expect(() => s.colourPiece('trellis', 1, addDays(DAY, 1))).toThrow(s.SAVE_FAILED);
  expect(s.getData().pieces).toEqual({ 'trellis:0': DAY });
  expect(saved().pieces).toEqual({ 'trellis:0': DAY });
});

test('a read that fails never saves over the real year, and the year comes back', () => {
  fresh().s.colourPiece('trellis', 0, DAY);
  const before = mem[KEY];
  failGet = true;
  const { s } = fresh();
  expect(s.yearUnreadable()).toBe(true);
  expect(() => s.setSetting('onboarded', true)).toThrow(s.READ_FAILED);
  expect(mem[KEY]).toBe(before);
  failGet = false;
  expect(() => s.colourPiece('trellis', 3, DAY)).toThrow(s.READ_BACK); // decided on an empty screen: asked for again
  expect(s.getData().pieces).toEqual({ 'trellis:0': DAY });
  s.colourPiece('trellis', 3, addDays(DAY, 1));
  expect(Object.keys(saved().pieces)).toHaveLength(2);
});

test('restoring replaces everything', () => {
  const { s } = fresh();
  s.colourPiece('trellis', 0, DAY);
  s.replaceYear({ started: { roses: DAY }, pieces: { 'roses:3': DAY }, settings: { active: 'roses', onboarded: true } });
  expect(fresh().s.getData()).toEqual({ started: { roses: DAY }, pieces: { 'roses:3': DAY }, settings: { active: 'roses', onboarded: true } });
});

test('days saved while the phone was ahead can be moved to today, and are saved so', () => {
  const { s } = fresh();
  for (let i = 0; i < 3; i++) s.colourPiece('trellis', i, addDays(DAY, 400 + i));
  s.colourPiece('roses', 0, addDays(DAY, 500));
  s.futureDaysToToday('trellis', DAY);
  expect(saved()).toMatchObject({
    started: { trellis: addDays(DAY, -2), roses: addDays(DAY, 500) }, // another picture is left alone
    pieces: { 'trellis:0': addDays(DAY, -2), 'trellis:1': addDays(DAY, -1), 'trellis:2': DAY, 'roses:0': addDays(DAY, 500) },
  });
  expect(() => s.colourPiece('trellis', 3, DAY)).toThrow();
  s.colourPiece('trellis', 3, addDays(DAY, 1)); // the very next day, however many were coloured while it was ahead
  expect(Object.keys(s.getData().pieces)).toHaveLength(5);
});

test('a picture started before the date went wrong gets its next piece tomorrow too, not weeks later', () => {
  const { s } = fresh();
  s.colourPiece('trellis', 0, DAY);
  for (let i = 1; i < 6; i++) s.colourPiece('trellis', i, addDays(DAY, 30));
  const now = addDays(DAY, 1);
  s.futureDaysToToday('trellis', now);
  expect(s.blockedBy('trellis', now)).toBe('tomorrow');
  expect(s.blockedBy('trellis', addDays(now, 1))).toBeNull();
  expect(s.getData().started.trellis! <= s.getData().pieces['trellis:0']).toBe(true);
});

test('a damaged item is announced at one start only, but a backup always says it is left out', () => {
  mem[KEY] = JSON.stringify({ started: { trellis: DAY }, pieces: { 'trellis:0': DAY, 'trellis:999': DAY }, settings: {} });
  expect(fresh().s.leftOut()).toBe(1);
  const { s: again } = fresh();
  expect(again.leftOut()).toBe(1);
  expect(Object.keys(again.getData().pieces)).toEqual(['trellis:0']);
});

const left = (s: Store) => (require('../year') as typeof import('../year')).freeLeft(s.getData());

test('restoring an older backup never gives free pieces back, also after a restart and through another backup', () => {
  const { makeBackup, readBackup } = require('../backup') as typeof import('../backup');
  const { s } = fresh();
  s.colourPiece('trellis', 0, DAY);
  const early = makeBackup(s.getData());
  for (let i = 1; i < 12; i++) s.colourPiece('trellis', i, addDays(DAY, i));
  s.replaceYear(readBackup(early).next);
  expect(Object.keys(s.getData().pieces)).toHaveLength(1);
  expect(left(s)).toBe(2);
  const { s: again } = fresh();
  expect(left(again)).toBe(2);
  again.colourPiece('trellis', 1, addDays(DAY, 20));
  expect(left(again)).toBe(1);
  again.replaceYear(readBackup(early).next); // the same old file again
  expect(left(again)).toBe(1);
  const moved = makeBackup(again.getData());
  mem = {};
  const { s: newPhone } = fresh();
  newPhone.replaceYear(readBackup(moved).next);
  expect(left(newPhone)).toBe(1);
  newPhone.colourPiece('trellis', 1, addDays(DAY, 21));
  expect(newPhone.blockedBy('trellis', addDays(DAY, 22))).toBe('pro');
});

test('a full backup on a new phone costs nothing extra', () => {
  const { s } = fresh();
  s.replaceYear({ started: { trellis: DAY }, pieces: { 'trellis:0': DAY, 'trellis:1': DAY }, settings: { active: 'trellis', onboarded: true } });
  expect(s.getData().settings).toEqual({ active: 'trellis', onboarded: true });
  expect(left(s)).toBe(12);
});

test('the first piece after an update writes down the rating requests already used, with the piece itself', () => {
  mem[KEY] = JSON.stringify({ started: { trellis: DAY }, pieces: { 'trellis:0': DAY, 'trellis:1': DAY, 'trellis:2': DAY }, settings: { active: 'trellis', onboarded: true } });
  const { s } = fresh();
  s.colourPiece('trellis', 3, addDays(DAY, 5));
  expect(saved().settings.rateAsked).toBe(1); // asked by the old version at three
  mem = {};
  const { s: anew } = fresh();
  anew.colourPiece('trellis', 0, DAY);
  expect(saved().settings.rateAsked).toBe(0);
  anew.setSetting('rateAsked', 1);
  anew.colourPiece('trellis', 1, addDays(DAY, 1));
  expect(fresh().s.getData().settings.rateAsked).toBe(1);
});

test('a backup leaves the note about ratings out, and a restore never starts the requests again', () => {
  const { makeBackup, readBackup } = require('../backup') as typeof import('../backup');
  const { s } = fresh();
  s.colourPiece('trellis', 0, DAY);
  s.setSetting('rateAsked', 1);
  const text = makeBackup(s.getData());
  expect(text).not.toContain('rateAsked');
  s.replaceYear(readBackup(text).next);
  expect(fresh().s.getData().settings.rateAsked).toBe(1);
  mem = {};
  const { s: newPhone } = fresh();
  newPhone.replaceYear({ started: { trellis: DAY }, pieces: Object.fromEntries([0, 1, 2, 3].map(i => [`trellis:${i}`, DAY])), settings: { active: 'trellis', onboarded: true } });
  expect(newPhone.getData().settings.rateAsked).toBe(1);
});

test('the reminder belongs to this phone: a backup leaves it out, and a restore never changes, brings or removes it', () => {
  const { makeBackup, readBackup } = require('../backup') as typeof import('../backup');
  const { s } = fresh();
  s.colourPiece('trellis', 0, DAY);
  s.setSetting('remind', { on: true, at: 485 });
  const text = makeBackup(s.getData());
  expect(text).not.toContain('remind');
  s.replaceYear(readBackup(text).next);
  expect(fresh().s.getData().settings.remind).toEqual({ on: true, at: 485 });
  // A file that holds one all the same (made by hand, or by a version to come) changes nothing here.
  const year = { started: { roses: DAY }, pieces: { 'roses:3': DAY }, settings: { active: 'roses' as const, onboarded: true, remind: { on: false, at: 5 } } };
  s.replaceYear(year);
  expect(s.getData().settings).toMatchObject({ active: 'roses', remind: { on: true, at: 485 } });
  mem = {};
  const newPhone = fresh().s;
  newPhone.replaceYear(year);
  expect(saved().settings).not.toHaveProperty('remind'); // never touched here, so off
});

test('a damaged reminder is left aside as every other damaged setting, and the year is whole', () => {
  for (const remind of [{ on: 'yes', at: 5 }, { on: true }, { on: true, at: 1440 }, { on: true, at: -1 }, { on: true, at: 7.5 }, 1140, null]) {
    mem[KEY] = JSON.stringify({ started: { trellis: DAY }, pieces: { 'trellis:0': DAY }, settings: { active: 'trellis', onboarded: true, remind } });
    const { s } = fresh();
    expect(s.getData().settings).not.toHaveProperty('remind');
    expect(s.getData().pieces).toEqual({ 'trellis:0': DAY });
  }
  mem[KEY] = JSON.stringify({ started: {}, pieces: {}, settings: { active: 'trellis', onboarded: true, remind: { on: true, at: 1439 } } });
  expect(fresh().s.getData().settings.remind).toEqual({ on: true, at: 1439 });
});

test('all is well only with a year that was read whole and has no days still to come', () => {
  const { s } = fresh();
  s.colourPiece('trellis', 0, DAY);
  expect(s.allWell(DAY)).toBe(true);
  expect(s.allWell(addDays(DAY, -30))).toBe(false); // Today is offering to move days back
  mem[KEY] = JSON.stringify({ started: { trellis: DAY }, pieces: { 'trellis:0': DAY, 'trellis:999': DAY }, settings: {} });
  const { s: hurt } = fresh();
  expect(hurt.allWell(DAY)).toBe(false);
  hurt.dismissProblem();
  expect(hurt.allWell(DAY)).toBe(true);
  failGet = true;
  expect(fresh().s.allWell(DAY)).toBe(false);
});
