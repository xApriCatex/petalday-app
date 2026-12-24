// The daily reminder worked out: which days get one, and what the Settings page says. No iOS here (reminders.test.ts has that).
import { readBackup } from '../backup';
import { addDays, dayAndDate, timeOfDay, today } from '../dates';
import { blank, checkData, type Data, type Settings } from '../model';
import type { PicId } from '../pictures';
import { DAYS_AHEAD, momentOf, planOf, USUAL_AT } from '../remind-plan';
import { FINISHED, NONE_DUE, NOT_SET, OFF, REFUSED, remindState, SKIPS, UNREAD, USED } from '../remind-words';
import { blockedBy } from '../store';
import { setAmerican } from '../words';

jest.mock('../db', () => jest.requireActual('../db.ts'));
jest.mock('../pro', () => jest.requireActual('../pro.ts'));
const mockZone = { is: 'Europe/London' };
jest.mock('../zone', () => ({ zone: () => mockZone.is }));
console.info(`time zone of this run: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`);

const DAY = '2027-05-10';
const noon = (iso = DAY, h = 12, m = 0) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)), h, m);
/** `n` pieces of one picture, one a day, the last on `last`. */
const year = (n: number, last = DAY, settings: Partial<Settings> = {}, pic: PicId = 'trellis'): Data => ({
  started: n ? { [pic]: addDays(last, 1 - n) } : {},
  pieces: Object.fromEntries(Array.from({ length: n }, (_, i) => [`${pic}:${i}`, addDays(last, 1 - n + i)])),
  settings: { active: pic, onboarded: true, remind: { on: true, at: USUAL_AT }, ...settings },
});
const days = (d: Data, now = noon(), pro = false) => planOf(d, pro, now).map(n => n.day);
const run = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));

describe('the plan', () => {
  test('off, or never touched: nothing', () => {
    expect(days(year(1, DAY, { remind: undefined }))).toEqual([]);
    expect(days(year(1, DAY, { remind: { on: false, at: USUAL_AT } }))).toEqual([]);
  });
  test('with a piece waiting today it is the next fourteen days, today first', () => {
    expect(days(year(1, addDays(DAY, -1)))).toEqual(run(DAY, 14));
    expect(DAYS_AHEAD).toBe(14); // iOS keeps 64 at most
  });
  test("today's piece done: from tomorrow", () => {
    expect(days(year(1))).toEqual(run(addDays(DAY, 1), 13));
  });
  test('a time already past today is not set for today; the very minute counts as past', () => {
    const waiting = year(1, addDays(DAY, -1));
    expect(days(waiting, noon(DAY, 18, 59))[0]).toBe(DAY);
    expect(days(waiting, noon(DAY, 19, 0))).toEqual(run(addDays(DAY, 1), 13));
    expect(days(waiting, noon(DAY, 23, 59))).toEqual(run(addDays(DAY, 1), 13));
  });
  test('a time just after midnight, or the last minute of the day', () => {
    const at = (m: number) => year(1, addDays(DAY, -1), { remind: { on: true, at: m } });
    expect(days(at(0), noon(DAY, 23, 59))).toEqual(run(addDays(DAY, 1), 13));
    expect(days(at(5), noon(DAY, 0, 4))[0]).toBe(DAY);
    expect(days(at(1439), noon(DAY, 23, 58))[0]).toBe(DAY);
    // Done for today, and it is nearly midnight: the next one is that of tomorrow's own piece.
    expect(days(year(1, DAY, { remind: { on: true, at: 5 } }), noon(DAY, 23, 50))[0]).toBe(addDays(DAY, 1));
  });
  test('a finished picture: nothing; another picture chosen: again', () => {
    const done = year(365);
    expect(days(done, noon(), true)).toEqual([]);
    expect(days({ ...done, settings: { ...done.settings, active: 'roses' } }, noon(), true)).toEqual(run(DAY, 14));
  });
  test('the last pieces: only as long as there is one to colour', () => {
    expect(days(year(364), noon(), true)).toEqual(run(addDays(DAY, 1), 13)); // the last piece waits from tomorrow on
  });
  test('free pieces used: nothing without Pro, all days with it', () => {
    expect(days(year(14))).toEqual([]);
    expect(days(year(14), noon(), true)).toEqual(run(addDays(DAY, 1), 13));
    expect(days(year(13))).toEqual(run(addDays(DAY, 1), 13));
    expect(days(year(2, DAY, { used: 14 }))).toEqual([]); // used up before an older backup was restored
  });
  test('days saved while the date was ahead, or a date set back: nothing until a piece is due again', () => {
    expect(days(year(3, addDays(DAY, 400)))).toEqual([]);
    expect(days(year(9, addDays(DAY, 5)))).toEqual(run(addDays(DAY, 6), 8)); // the ninth day's piece is done; the next is due on day ten
  });
  test('what it says, in British and American', () => {
    for (const us of [false, true]) {
      setAmerican(us);
      expect(planOf(year(1), false, noon())[0]).toMatchObject({ title: "Today's piece is ready", body: 'One small piece of Trellis, whenever you have a minute.', at: 1140 });
    }
    setAmerican(false);
    expect(planOf({ ...year(1), settings: { ...year(1).settings, active: 'roses' } }, false, noon())[0].body).toBe('One small piece of Rose Wreaths, whenever you have a minute.');
  });
  test('its name changes with the day, the time, the picture and the time zone, and with nothing else', () => {
    const id = (d: Data) => planOf(d, false, noon())[0].id;
    const a = year(1);
    expect(id({ ...a, settings: { ...a.settings, rateAsked: 1 } })).toBe(id(a));
    expect(new Set([id(a), id(year(1, addDays(DAY, -1))), id(year(1, DAY, { remind: { on: true, at: 1141 } })), id({ ...a, settings: { ...a.settings, active: 'roses' } })]).size).toBe(4);
    const home = id(a);
    mockZone.is = 'America/New_York';
    try { expect(id(a)).not.toBe(home); } finally { mockZone.is = 'Europe/London'; }
  });
  // The clock changes of this PC's own time zone; run with TZ set for others (Europe/London, America/New_York, Australia/Lord_Howe).
  test('every day of a year, clock changes included, gets one reminder, in order, and none in the past', () => {
    for (const at of [0, 60, 90, 150, 1439]) for (let i = 0; i < 365; i += 1) {
      const day = addDays('2027-01-01', i), now = noon(day, 1, 30);
      const plan = planOf(year(1, addDays(day, -1), { remind: { on: true, at } }), true, now);
      expect(plan.map(n => n.day).filter(x => x !== day)).toEqual(run(addDays(day, 1), 13));
      expect(plan.some(n => n.day === day)).toBe(momentOf({ day, at }) > now.getTime());
      // A time the clock skips that day (London 28 March 2027, 01:00 to 02:00) becomes the one it shows instead, never one that does not exist.
      const shown = (n: { day: string }) => { const x = new Date(momentOf({ day: n.day, at })); return x.getHours() * 60 + x.getMinutes(); };
      expect(plan.every((n, k) => n.at === shown(n) && momentOf(n) > (k ? momentOf(plan[k - 1]) : now.getTime()))).toBe(true);
    }
  });
  test('the short cuts change nothing: day by day by the rule itself, in every kind of year', () => {
    for (const n of [0, 1, 5, 13, 14, 200, 363, 364, 365]) for (const late of [-20, -3, -1, 0, 1, 2, 30]) for (const pro of [true, false]) for (const h of [0, 12, 19, 23]) {
      const d = year(n, addDays(DAY, -late)), now = noon(DAY, h, 1);
      expect(days(d, now, pro)).toEqual(run(DAY, 14).filter(day => momentOf({ day, at: USUAL_AT }) > now.getTime() && blockedBy('trellis', day, d, pro) === null));
    }
  });
  test('42g: quick enough to work out at every change, with three whole pictures', () => {
    const all = ['trellis', 'wreath', 'roses'].map(p => year(364, DAY, {}, p as PicId));
    const d: Data = { started: Object.assign({}, ...all.map(x => x.started)), pieces: Object.assign({}, ...all.map(x => x.pieces)), settings: all[0].settings };
    const took = Array.from({ length: 5 }, () => { const t = performance.now(); planOf(d, true, noon()); return performance.now() - t; });
    expect(Math.min(...took)).toBeLessThan(60);
  });
});

describe('the saved setting', () => {
  const read = (remind: unknown) => checkData({ settings: { active: 'trellis', onboarded: true, remind } });
  test('on or off, and a minute of the day', () => {
    for (const r of [{ on: true, at: 0 }, { on: false, at: 1439 }]) expect(read(r)).toMatchObject({ bad: 0, data: { settings: { remind: r } } });
    expect(read(undefined)).toEqual({ bad: 0, data: { ...blank(), settings: { active: 'trellis', onboarded: true } } });
  });
  test.each([[{ on: true, at: 1440 }], [{ on: true, at: -1 }], [{ on: true, at: 7.5 }], [{ on: 'yes', at: 5 }], [{ on: true }], [null], [1140], [[true, 5]]])('%j is damaged, and nothing is guessed', r => {
    const { data, bad } = read(r);
    expect(bad).toBe(1);
    expect(data.settings.remind).toBeUndefined();
  });
  test('a backup of an older or newer phone without one reads as before', () => {
    const text = JSON.stringify({ kind: 'petalday-year', version: 1, savedAt: 1, started: {}, pieces: {}, settings: { active: 'roses', onboarded: true } });
    expect(readBackup(text, DAY).next.settings).toEqual({ active: 'roses', onboarded: true });
  });
});

describe('what the Settings page says', () => {
  type Ask = Parameters<typeof remindState>[0];
  const say = (d: Data, more: Partial<Ask> = {}) => {
    const now = more.now ?? noon();
    return remindState({ d, pro: false, proKnown: true, unread: false, refused: false, may: 'yes', waiting: planOf(d, more.pro ?? false, now), failed: false, now, h24: true, ...more });
  };
  test('off, also with things left in the list', () => {
    expect(say(year(1, DAY, { remind: undefined }))).toEqual({ lines: [OFF] });
    expect(say(year(1, DAY, { remind: { on: false, at: 5 } }), { waiting: planOf(year(1), false, noon()) })).toEqual({ lines: [OFF] });
    expect(OFF).toBe('Off. Petalday sends nothing unless you turn this on.');
  });
  test('the next one as iOS has it: today, tomorrow, or the day and date', () => {
    expect(say(year(1))).toEqual({ lines: ['Next: tomorrow at 19:00.', SKIPS] });
    expect(say(year(1, addDays(DAY, -1))).lines[0]).toBe('Next: today at 19:00.');
    // iOS holds another time and day than the plan: the page says what iOS has.
    const own = [{ id: 'b', day: '2027-05-20', at: 545 }, { id: 'a', day: '2027-05-14', at: 545 }];
    expect(say(year(1), { waiting: own }).lines[0]).toBe(`Next: ${dayAndDate('2027-05-14')} at 09:05.`);
    expect(SKIPS).toBe("Days with no piece waiting are skipped. If you don't open Petalday for two weeks, the reminders stop until you do.");
  });
  test('one whose time has gone by is not the next', () => {
    const d = year(1, addDays(DAY, -1)), waiting = planOf(d, false, noon());
    expect(say(d, { waiting, now: noon(DAY, 19, 0) }).lines[0]).toBe('Next: tomorrow at 19:00.');
  });
  test('in the clock style of the phone, whatever its language', () => {
    expect(say(year(1), { h24: false }).lines[0]).toMatch(/^Next: tomorrow at 7:00\s?pm\.$/i);
    expect(timeOfDay(1140, true, 'en-US')).toBe('19:00');
    expect(timeOfDay(1140, false, 'en-US')).toMatch(/^7:00\sPM$/);
    expect(timeOfDay(1140, true, 'en-GB')).toBe('19:00');
    expect(timeOfDay(5, true, 'en-GB')).toBe('00:05');
    expect(timeOfDay(5, false, 'en-US')).toMatch(/^12:05\sAM$/);
    expect(timeOfDay(1140, true, 'ar-EG')).toMatch(/19:00/);
    expect(dayAndDate('2026-12-28', 'en-GB')).toMatch(/^Monday,? 28 December$/);
    expect(dayAndDate('2026-12-28', 'en-US')).toBe('Monday, December 28');
  });
  test('finished, and free pieces used', () => {
    expect(say(year(365), { pro: true })).toEqual({ lines: [FINISHED] });
    expect(FINISHED).toBe('This picture is finished, so there is nothing to remind you of.');
    expect(say(year(14))).toEqual({ lines: [USED] });
    expect(say(year(14, addDays(DAY, -3)))).toEqual({ lines: [USED] });
    expect(USED).toBe('Your free pieces are used, so no reminder is set.');
    expect(say(year(14), { pro: true }).lines[0]).toBe('Next: tomorrow at 19:00.');
    expect(say(year(14), { proKnown: false })).toEqual({ lines: [] }); // somebody who paid is not told so while Apple is asked
  });
  test('iOS does not allow it: why, and the button that helps', () => {
    expect(say(year(1), { may: 'no' })).toEqual({ lines: [REFUSED], button: 'settings' });
    expect(say(year(1), { may: 'ask' })).toEqual({ lines: [REFUSED], button: 'ask' });
    const off = year(1, DAY, { remind: { on: false, at: 1140 } });
    expect(say(off, { may: 'no', refused: true })).toEqual({ lines: [REFUSED], button: 'settings' });
    expect(say(off, { may: 'no' })).toEqual({ lines: [OFF] });
    expect(say(off, { may: 'yes', refused: true })).toEqual({ lines: [OFF] }); // allowed in the iPhone's Settings meanwhile
    expect(REFUSED).toBe("Your iPhone isn't letting Petalday show reminders.");
  });
  test('nothing due, not set, not answered yet, and a year that could not be read', () => {
    expect(say(year(3, addDays(DAY, 400)))).toEqual({ lines: [NONE_DUE] });
    expect(say(year(1), { failed: true, waiting: [] })).toEqual({ lines: [NOT_SET], button: 'again' });
    expect(say(year(1), { may: null, waiting: [] })).toEqual({ lines: [] });
    expect(say(blank(), { unread: true })).toEqual({ lines: [UNREAD] });
  });
  test('today() and the plan agree on the day', () => {
    expect(today(noon(DAY, 0, 0))).toBe(DAY);
  });
});
