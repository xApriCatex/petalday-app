// Keeping iOS's list right: a pretend iPhone that keeps a list of waiting notices, answers slowly, refuses or breaks down.
/* eslint-disable @typescript-eslint/no-require-imports -- a fresh start of the app per test, which only require() inside isolateModules gives */
import { addDays, today } from '../dates';
import type { May } from '../notify-common';
import type { Reminder, Slot } from '../remind-plan';

const KEY = 'petalday.v1';
const phone = {
  may: 'yes' as May, list: new Map<string, Slot & { body?: string }>(), shown: 0, asked: 0, calls: [] as string[], slow: 0,
  now: 0, most: 0, // calls that change the list or read it, at once
  breaks: '' as string, never: '' as string, refuses: 0, deaf: false, // refuses: how many more notices iOS will not take
  lag: 0, // lag: how long one taken away is still listed
};
const mockPhone = phone;
jest.mock('../notify', () => {
  const step = async (name: string) => {
    mockPhone.calls.push(name.split(' ')[0]);
    if (mockPhone.never && name.startsWith(mockPhone.never)) await new Promise(() => {});
    if (mockPhone.slow) await new Promise(r => setTimeout(r, mockPhone.slow));
    if (mockPhone.breaks && name.startsWith(mockPhone.breaks)) throw Object.assign(new Error('One small piece of Trellis'), { code: 'ERR_X' });
  };
  return {
    may: async () => { await step('may'); return mockPhone.may; },
    askMay: async () => { mockPhone.asked++; if (mockPhone.may === 'ask') mockPhone.may = 'yes'; return mockPhone.may; },
    pending: async () => { await step('pending'); return [...mockPhone.list.values()].map(({ id, day, at }) => ({ id, day, at })); },
    set: async (n: Reminder) => { await step('set'); if (mockPhone.refuses) { mockPhone.refuses--; throw Object.assign(new Error('Source is not authorized'), { code: 'ERR_REFUSED' }); } if (!mockPhone.deaf) mockPhone.list.set(n.id, { id: n.id, day: n.day, at: n.at, body: n.body }); },
    cancel: async (id: string) => {
      await step('cancel');
      const it = mockPhone.list.get(id);
      if (mockPhone.lag) setTimeout(() => { if (mockPhone.list.get(id) === it) mockPhone.list.delete(id); }, mockPhone.lag); else mockPhone.list.delete(id);
    },
    clearShown: async () => { await step('clear'); mockPhone.shown = 0; },
  };
});
jest.mock('../db', () => jest.requireActual('../db.ts'));
const mockZone = { is: 'Europe/London' };
jest.mock('../zone', () => ({ zone: () => mockZone.is }));
const mockPro = { status: 'free', tell: new Set<() => void>() };
jest.mock('../pro', () => ({
  ...jest.requireActual('../pro.ts'), isPro: () => mockPro.status === 'owned', proSettled: () => mockPro.status !== 'checking',
  onProChange: (l: () => void) => { mockPro.tell.add(l); return () => mockPro.tell.delete(l); },
}));

let mem: Record<string, string>;
let failGet = false;
let toApp: ((s: string) => void)[] = [];
type App = { s: typeof import('../store'); r: typeof import('../reminders') };
/** The app opened: its own modules, started as the root layout starts them. */
function open(): App {
  let app!: App;
  toApp = []; mockPro.tell.clear();
  jest.isolateModules(() => {
    const RN = require('react-native');
    jest.spyOn(RN.AppState, 'addEventListener').mockImplementation((...a: unknown[]) => { toApp.push(a[1] as (s: string) => void); return { remove() {} }; });
    app = { s: require('../store'), r: require('../reminders') };
  });
  app.r.startReminders();
  return app;
}
const front = () => toApp.forEach(f => f('active'));
const buyPro = (status = 'owned') => { mockPro.status = status; mockPro.tell.forEach(l => l()); };
/** Everything under way comes to its end. */
const rest = (ms = 5000) => jest.advanceTimersByTimeAsync(ms);
const listed = () => [...phone.list.values()].map(n => n.day).sort();
const from = (iso: string, n: number) => Array.from({ length: n }, (_, i) => addDays(iso, i));
const warnings = () => jest.mocked(console.warn).mock.calls;
/** `n` pieces, the last `late` days ago, saved as the app saves them. */
const seed = (n: number, late: number, remind?: { on: boolean; at: number }, pic = 'trellis') => {
  const start = addDays(today(), 1 - n - late);
  mem[KEY] = JSON.stringify({ started: n ? { [pic]: start } : {}, pieces: Object.fromEntries(Array.from({ length: n }, (_, i) => [`${pic}:${i}`, addDays(start, i)])),
    settings: { active: pic, onboarded: true, ...(remind ? { remind } : {}) } });
};
const ON = { on: true, at: 1140 }, OFF = { on: false, at: 1140 };
const T = '2027-05-10', TOMORROW = '2027-05-11';

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2027, 4, 10, 12) });
  mem = {}; failGet = false; mockPro.status = 'free';
  Object.assign(phone, { may: 'yes', shown: 0, asked: 0, slow: 0, breaks: '', never: '', refuses: 0, deaf: false, lag: 0 });
  mockZone.is = 'Europe/London';
  phone.list.clear(); phone.calls.length = 0;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => { if (failGet) throw new Error('read'); return mem[k] ?? null; },
    setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; },
  } });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

test('an update from 1.1.0, or a new phone: nothing set, nothing asked, no saved row changed', async () => {
  seed(5, 1); phone.may = 'ask';
  const before = mem[KEY];
  open(); await rest(); front(); await rest();
  expect(listed()).toEqual([]);
  expect(phone.asked).toBe(0);
  expect(phone.calls).not.toContain('set');
  expect(mem[KEY]).toBe(before);
});

test('turned on: the next days; a piece coloured takes today away at once; turned off: nothing left', async () => {
  seed(1, 1, OFF);
  const { s, r } = open(); await rest();
  s.setSetting('remind', ON); await rest();
  expect(listed()).toEqual(from(T, 14));
  expect(r.getReading()).toMatchObject({ may: 'yes', failed: false });
  expect(r.getReading().waiting).toHaveLength(14);
  s.colourPiece('trellis', 1, T);
  await jest.advanceTimersByTimeAsync(0); // no timer is waited for: the app may be closed a moment later
  expect(listed()).toEqual(from(TOMORROW, 13));
  s.setSetting('remind', OFF); await rest();
  expect(listed()).toEqual([]);
});

test('reminders that are right already are left alone', async () => {
  seed(1, 1, ON);
  const { s } = open(); await rest();
  phone.calls.length = 0;
  s.setSetting('rateAsked', 1); s.setFlash('Something'); await rest();
  expect(phone.calls).toEqual([]);
  front(); await rest();
  expect(phone.calls).toEqual(['clear', 'pending', 'may']); // looked at afresh, nothing set again
});

test('on, off, on, and three pieces in a row, while iOS is slow: exactly the right set, one run at a time', async () => {
  seed(1, 5, OFF); phone.slow = 40;
  const { s } = open(); await rest();
  s.setSetting('remind', ON); await rest(50);
  s.setSetting('remind', OFF); await rest(30);
  s.setSetting('remind', { on: true, at: 480 }); await rest();
  expect(listed()).toEqual(from(TOMORROW, 13)); // 08:00 is past today
  expect(new Set([...phone.list.values()].map(n => n.at))).toEqual(new Set([480]));
  s.setSetting('remind', ON); await rest();
  for (const i of [1, 2, 3]) { s.colourPiece('trellis', i, T); await rest(45); }
  await rest();
  expect(listed()).toEqual(from(T, 14)); // two of the five days are still waiting
  for (const i of [4, 5]) s.colourPiece('trellis', i, T);
  await rest();
  expect(listed()).toEqual(from(TOMORROW, 13));
});

test('runs never overlap: iOS is never read while another run is still changing the list', async () => {
  seed(1, 1, OFF); phone.slow = 25;
  const { s } = open(); await rest();
  phone.calls.length = 0;
  s.setSetting('remind', ON);
  for (let i = 0; i < 12; i++) { await rest(20); s.setSetting('remind', i % 2 ? ON : OFF); }
  await rest();
  const text = phone.calls.join(' ').replace(/(set )+/g, 'S ').replace(/(cancel )+/g, 'C ');
  // Every run reads, changes, and reads again: a change is never followed by another run's change without a reading between.
  expect(text).not.toMatch(/S (may )?S|C (may )?C|pending pending pending/);
  expect(listed()).toEqual(from(T, 14));
});

test('another picture chosen: its name in the reminder, and none of the old ones', async () => {
  seed(1, 1, ON);
  const { s } = open(); await rest();
  s.setSetting('active', 'roses'); await rest();
  expect(phone.list.size).toBe(14);
  expect([...phone.list.values()].every(n => n.body === 'One small piece of Rose Wreaths, whenever you have a minute.')).toBe(true);
});

test('the fourteenth free piece ends them; Pro brings them back; a refund ends them again', async () => {
  seed(13, 1, ON);
  const { s } = open(); await rest();
  expect(listed()).toHaveLength(14);
  s.colourPiece('trellis', 13, T); await rest();
  expect(listed()).toEqual([]);
  buyPro(); await rest();
  expect(listed()).toEqual(from(TOMORROW, 13));
  buyPro('free'); await rest();
  expect(listed()).toEqual([]);
});

test('while it is not yet known whether this phone has Pro, a payer keeps the reminders and nobody gets new ones', async () => {
  seed(20, 1, ON); mockPro.status = 'owned';
  open(); await rest();
  expect(listed()).toEqual(from(T, 14));
  mockPro.status = 'checking'; // closed and opened again
  const { s } = open(); await rest();
  expect(listed()).toEqual(from(T, 14));
  s.setSetting('active', 'roses'); await rest(); // what is wrong either way goes even now
  expect(listed()).toEqual([]);
  s.setSetting('active', 'trellis'); await rest();
  expect(listed()).toEqual([]);
  buyPro('free'); await rest();
  expect(listed()).toEqual([]);
  buyPro(); await rest();
  expect(listed()).toEqual(from(T, 14));
});

test('not known whether this phone has Pro, with free pieces left: it makes no difference, so they are set at once', async () => {
  seed(1, 1, ON); mockPro.status = 'checking';
  const { r } = open(); await rest();
  expect(listed()).toEqual(from(T, 14));
  expect(r.getReading().failed).toBe(false);
});

test('after a journey every reminder is made again, once, in the new time zone', async () => {
  seed(1, 1, ON);
  open(); await rest();
  const home = [...phone.list.keys()];
  mockZone.is = 'America/New_York';
  phone.calls.length = 0;
  front(); await rest();
  expect(listed()).toEqual(from(T, 14));
  expect([...phone.list.keys()].filter(id => home.includes(id))).toEqual([]);
  expect(phone.calls.filter(c => c === 'set')).toHaveLength(14);
  phone.calls.length = 0;
  front(); await rest();
  expect(phone.calls).toEqual(['clear', 'pending', 'may']); // and then left alone
});

test('one taken away that iOS still lists for a moment is not a failure', async () => {
  seed(1, 1, ON); phone.lag = 600;
  const { s, r } = open(); await rest();
  s.setSetting('remind', { on: true, at: 1200 }); await rest();
  expect(r.getReading().failed).toBe(false);
  expect(warnings()).toEqual([]);
  expect(listed()).toEqual(from(T, 14));
  expect(new Set([...phone.list.values()].map(n => n.at))).toEqual(new Set([1200]));
});

test('back in front after midnight, and midnight passing with the app open', async () => {
  seed(1, 0, ON);
  open(); await rest();
  expect(listed()).toEqual(from(TOMORROW, 13));
  jest.setSystemTime(new Date(2027, 4, 12, 9)); // asleep for two days
  front(); await rest();
  expect(listed()).toEqual(from('2027-05-12', 14));
  jest.setSystemTime(new Date(2027, 4, 12, 23, 59, 30));
  front(); await rest(1000);
  await rest(60_000);
  expect(listed()).toEqual(from('2027-05-13', 14));
});

test('a date that jumps a year ahead and comes back leaves none for the wrong year', async () => {
  seed(1, 1, ON);
  open(); await rest();
  jest.setSystemTime(new Date(2028, 4, 10, 12)); front(); await rest();
  expect(listed()).toEqual(from('2028-05-10', 14));
  jest.setSystemTime(new Date(2027, 4, 10, 13)); front(); await rest();
  expect(listed()).toEqual(from(T, 14));
});

test('a year that could not be read: iOS is not touched, and all is right again once it can', async () => {
  seed(1, 1, ON);
  open(); await rest();
  phone.calls.length = 0; phone.shown = 1; failGet = true;
  const { s } = open(); await rest(); front(); await rest(); buyPro(); await rest();
  expect(s.yearUnreadable()).toBe(true);
  expect(phone.calls).toEqual([]);
  expect(listed()).toEqual(from(T, 14));
  failGet = false; s.retryRead(); s.colourPiece('trellis', 1, T); await rest();
  expect(listed()).toEqual(from(TOMORROW, 13));
});

test('notices already shown are cleared when the app is opened, not while it is used', async () => {
  seed(1, 1, ON);
  phone.shown = 1;
  const { s } = open(); await rest();
  expect(phone.shown).toBe(0);
  phone.shown = 1; s.colourPiece('trellis', 1, T); await rest();
  expect(phone.shown).toBe(1);
  front(); await rest();
  expect(phone.shown).toBe(0);
});

test('not allowed: none are added, wrong ones still go, and allowing it brings them back', async () => {
  seed(1, 1, ON);
  const { s, r } = open(); await rest();
  phone.may = 'no'; front(); await rest();
  expect(r.getReading().may).toBe('no');
  expect(listed()).toEqual(from(T, 14)); // iOS keeps silent about them itself; they are right if it is allowed again
  s.colourPiece('trellis', 1, T); await rest();
  expect(listed()).toEqual(from(TOMORROW, 13));
  s.setSetting('remind', { on: true, at: 1200 }); await rest();
  expect(listed()).toEqual([]);
  phone.may = 'yes'; front(); await rest();
  expect(listed()).toEqual(from(TOMORROW, 13));
  expect(r.getReading().may).toBe('yes');
});

test('iOS is asked only by mayShow, and only when it never asked before', async () => {
  seed(1, 1, ON); phone.may = 'ask';
  const { r } = open(); await rest(); front(); await rest();
  expect(phone.asked).toBe(0);
  expect(listed()).toEqual([]);
  await expect(r.mayShow()).resolves.toBe(true);
  expect(phone.asked).toBe(1);
  await expect(r.mayShow()).resolves.toBe(true);
  phone.may = 'no';
  await expect(r.mayShow()).resolves.toBe(false);
  expect(phone.asked).toBe(1);
  expect(r.getReading().may).toBe('no');
});

describe('iOS breaks down', () => {
  test.each(['pending', 'set', 'cancel', 'may'])('%s throws: colouring goes on, the log names no picture, and the next change puts it right', async what => {
    seed(3, 3, ON); // three days wait, so today keeps its reminder after one more piece
    phone.list.set('old', { id: 'old', day: '2027-01-01', at: 5 });
    phone.breaks = what;
    const { s, r } = open(); await rest();
    expect(r.getReading().failed).toBe(true);
    expect(() => s.colourPiece('trellis', 3, T)).not.toThrow();
    await rest();
    expect(warnings().length).toBeGreaterThan(0);
    expect(JSON.stringify(warnings())).not.toContain('Trellis');
    expect(warnings()[0]).toEqual(['reminder', 'ERR_X']);
    phone.breaks = '';
    s.colourPiece('trellis', 4, T); await rest();
    expect(listed()).toEqual(from(T, 14));
    expect(r.getReading().failed).toBe(false);
  });
  test('clearing shown notices fails: the reminders are still worked out', async () => {
    seed(1, 1, ON); phone.breaks = 'clear';
    const { r } = open(); await rest();
    expect(listed()).toEqual(from(T, 14));
    expect(r.getReading().failed).toBe(false);
  });
  test('a call that never answers holds nothing up for good', async () => {
    seed(1, 1, ON); phone.never = 'pending';
    const { s, r } = open(); await rest(r_ms(1));
    expect(r.getReading().failed).toBe(true);
    phone.never = '';
    s.colourPiece('trellis', 1, T); await rest();
    expect(listed()).toEqual(from(TOMORROW, 13));
  });
  test('iOS allows it but refuses the first ones all the same: tried again a moment later, and not said as a failure', async () => {
    seed(1, 1, OFF); phone.may = 'ask';
    const { s, r } = open(); await rest();
    await r.mayShow(); phone.refuses = 14 + 14 + 3; // two passes in full and some of the third
    s.setSetting('remind', ON); await rest();
    expect(listed()).toEqual(from(T, 14));
    expect(r.getReading().failed).toBe(false);
    expect(warnings()).toEqual([]);
  });
  test('iOS goes on refusing: said as not set, with iOS’s own code in the log, and it stops trying', async () => {
    seed(1, 1, ON); phone.refuses = 1e9;
    const { r } = open(); await rest();
    expect(r.getReading()).toMatchObject({ may: 'yes', failed: true });
    expect(warnings()).toEqual([['reminder', 'ERR_REFUSED']]);
    phone.calls.length = 0; await rest(60_000);
    expect(phone.calls).toEqual([]);
  });
  test('iOS does not answer when one is set: given up after one wait, not four', async () => {
    seed(1, 1, ON); phone.never = 'set';
    const { r } = open(); await rest(r_ms(1));
    expect(r.getReading().failed).toBe(true);
    expect(phone.calls.filter(c => c === 'set')).toHaveLength(14);
  });
  test('iOS says yes but keeps nothing: said as not set, never as set', async () => {
    seed(1, 1, ON); phone.deaf = true;
    const { r } = open(); await rest();
    expect(r.getReading()).toMatchObject({ failed: true });
    phone.deaf = false; void r.sync(true); await rest();
    expect(r.getReading()).toMatchObject({ failed: false });
    expect(listed()).toEqual(from(T, 14));
  });
  /** Long enough for `n` calls to run out of time. */
  const r_ms = (n: number) => n * 8000 + 1000;
});

test('a restore keeps this phone’s own reminder and works it out for the restored year', async () => {
  seed(1, 1, ON);
  const { s } = open(); await rest();
  s.replaceYear({ started: { roses: T }, pieces: { 'roses:0': T }, settings: { active: 'roses', onboarded: true, remind: { on: false, at: 5 } } }); await rest();
  expect(s.getData().settings.remind).toEqual(ON);
  expect(listed()).toEqual(from(TOMORROW, 13));
});
