import { makeBackup, readBackup } from '../backup';
import { covered } from '../cover';
import { addDays, realDay } from '../dates';
import { pieceAt } from '../hit';
import { blank, checkData, type Data, FREE_PIECES, keyOf } from '../model';
import { artOf, PIC_IDS, type Piece, PIECES } from '../pictures';
import { finishDay, freeLeft, nextWords, progressOf, suggested, tomorrowsPiece } from '../year';

const START = '2027-03-01';
const year = (n: number, start = START): Data => ({
  ...blank(), started: { trellis: start }, pieces: Object.fromEntries(Array.from({ length: n }, (_, i) => [keyOf('trellis', i), addDays(start, i)])),
});

describe('one piece a day', () => {
  test('the next piece is promised for tomorrow only when that is true', () => {
    expect(nextWords(progressOf(year(1), 'trellis', START), START)).toBe('The next piece comes tomorrow.');
    const early = addDays(START, -30);
    expect(progressOf(year(1), 'trellis', early).next).toBe(addDays(START, 1));
    expect(nextWords(progressOf(year(1), 'trellis', early), early)).toMatch(/^The next piece comes on /);
    expect(nextWords(progressOf(year(1), 'trellis', addDays(START, 1)), addDays(START, 1))).toBe('');
  });
  test('a picture not started has one piece waiting', () => {
    expect(progressOf(blank(), 'trellis', START)).toMatchObject({ waiting: 1, count: 0, finished: false, started: null });
  });
  test('done today means nothing waits until tomorrow', () => {
    expect(progressOf(year(1), 'trellis', START).waiting).toBe(0);
    expect(progressOf(year(1), 'trellis', addDays(START, 1)).waiting).toBe(1);
  });
  test("tomorrow's piece is the one suggested next, and is named only when it really comes tomorrow", () => {
    const at = (d: Data, day: string, pro = false) => tomorrowsPiece(d, progressOf(d, 'trellis', day), day, pro);
    expect(at(year(1), START)).toBe(1);
    expect(at({ ...year(1), pieces: { [keyOf('trellis', 7)]: START } }, START)).toBe(0); // another piece was chosen today
    expect(at(year(1), addDays(START, 1))).toBeNull(); // one is waiting now
    expect(at(blank(), START)).toBeNull();
    expect(at(year(1), addDays(START, -30))).toBeNull(); // a clock set back: not tomorrow
    expect(at(year(365), addDays(START, 400), true)).toBeNull();
    const last = addDays(START, FREE_PIECES - 1);
    expect(at(year(FREE_PIECES), last)).toBeNull(); // the next one needs Pro
    expect(at(year(FREE_PIECES), last, true)).toBe(FREE_PIECES);
  });
  test('the day a picture is finished is the day its last piece comes', () => {
    expect(finishDay('2026-12-24')).toBe('2027-12-23');
    const eve = addDays(finishDay(START), -1);
    expect(progressOf(year(364), 'trellis', eve)).toMatchObject({ waiting: 0, next: finishDay(START) });
  });
  test('missed days wait, none is lost', () => {
    expect(progressOf(year(3), 'trellis', addDays(START, 9)).waiting).toBe(7);
  });
  test('a clock set back takes nothing away and gives nothing', () => {
    expect(progressOf(year(5), 'trellis', addDays(START, -30))).toMatchObject({ waiting: 0, count: 5 });
  });
  test('the year ends at 365, also across a leap day, and never offers a 366th', () => {
    const leap = '2027-12-01';
    expect(progressOf(year(364, leap), 'trellis', addDays(leap, 364))).toMatchObject({ waiting: 1, finished: false });
    expect(progressOf(year(365, leap), 'trellis', addDays(leap, 900))).toMatchObject({ waiting: 0, finished: true, finishedOn: addDays(leap, 364) });
  });
  test('after a long gap, only the pieces that are left wait', () => {
    expect(progressOf(year(300), 'trellis', addDays(START, 2000)).waiting).toBe(65);
  });
  test('pictures keep separate days', () => {
    expect(progressOf(year(10), 'roses', addDays(START, 10))).toMatchObject({ count: 0, waiting: 1, started: null });
  });
  test('the suggested piece is the first one left', () => {
    expect(suggested(new Set([0, 1, 3]))).toBe(2);
    expect(suggested(new Set(Array.from({ length: PIECES }, (_, i) => i)))).toBeNull();
  });
  test('the free pieces are counted over all the pictures', () => {
    const d = year(10);
    d.pieces[keyOf('roses', 4)] = START;
    expect(freeLeft(d)).toBe(FREE_PIECES - 11);
    expect(freeLeft(year(40))).toBe(0);
  });
});

describe('the art files', () => {
  test.each(PIC_IDS)('%s has 365 pieces, each with an outline, points inside its box and a colour', id => {
    const a = artOf(id);
    expect(a.pieces).toHaveLength(PIECES);
    const bad = a.pieces.filter(p => {
      const [l, t, r, b] = p.b;
      return !/^M[\d. LMZ-]+Z$/.test(p.d) || !/^#[0-9a-f]{6}$/.test(p.k) || p.s.length < 20 || l < 0 || t < 0 || r > a.w || b > a.h || r <= l || b <= t
        || [...p.s, p.c].some(([x, y]) => x < l || x > r || y < t || y > b);
    });
    expect(bad).toEqual([]);
  });
});

describe('rubbing', () => {
  const pts: [number, number][] = [[0, 0], [10, 0], [20, 0], [50, 50]];
  test('a stroke covers what it passes over, once, however fast the finger moved', () => {
    const hit = new Set<number>();
    expect(covered(pts, [-5, 1], [30, 1], 3, hit)).toBe(3);
    expect(covered(pts, [-5, 1], [30, 1], 3, hit)).toBe(0);
  });
  test('a tap covers only what is under it', () => {
    const hit = new Set<number>();
    covered(pts, [10, 2], [10, 2], 3, hit);
    expect([...hit]).toEqual([1]);
  });
});

describe('choosing a piece by tapping', () => {
  const box = (l: number) => ({ b: [l, 0, l + 10, 10], s: [[l + 5, 5]] }) as unknown as Piece;
  const shape = (l: number) => ({ contains: (x: number, y: number) => x >= l && x <= l + 10 && y >= 0 && y <= 10 });
  const pieces = [box(0), box(20)];
  const shapes = [shape(0), shape(20)];
  test('the piece under the finger, else the nearest within reach, else none', () => {
    expect(pieceAt(pieces, shapes, new Set(), [5, 5], 8)).toBe(0);
    expect(pieceAt(pieces, shapes, new Set(), [18, 5], 8)).toBe(1);
    expect(pieceAt(pieces, shapes, new Set(), [60, 5], 8)).toBeNull();
  });
  test('a coloured piece is never chosen', () => {
    expect(pieceAt(pieces, shapes, new Set([0]), [5, 5], 8)).toBeNull();
  });
});

describe('saved data', () => {
  test('nonsense is counted and left out; the rest is kept', () => {
    const { data, bad } = checkData({
      started: { trellis: START, moon: START, roses: '2027-02-30' },
      pieces: { 'trellis:0': START, 'trellis:365': START, 'trellis:007': START, 'moon:1': START, 'wreath:2': 'soon' },
      settings: { active: 'moon', onboarded: 'yes' },
    });
    expect(data.pieces).toEqual({ 'trellis:0': START });
    expect(data.started).toEqual({ trellis: START });
    expect(bad).toBe(8);
  });
  test('a picture whose start day was lost starts on its earliest piece', () => {
    expect(checkData({ pieces: { 'roses:4': '2027-05-02', 'roses:9': '2027-05-01' } }).data.started.roses).toBe('2027-05-01');
  });
  test('a backup comes back the same', () => {
    const d: Data = { ...year(20), settings: { active: 'trellis', onboarded: true } };
    expect(readBackup(makeBackup(d), addDays(START, 19))).toEqual({ next: d, pieces: 20, ahead: false });
  });
  test.each([
    ['not json', 'x{'], ['another app', '{"kind":"other","version":1}'], ['a list', '[]'], ['nothing', 'null'],
    ['no pieces', '{"kind":"petalday-year","version":1,"started":{},"settings":{}}'],
  ])('refuses %s', (_, text) => {
    expect(() => readBackup(text)).toThrow("isn't a Petalday backup");
  });
  test('a backup with days still to come is restored whole, and says so', () => {
    expect(readBackup(makeBackup(year(5)), addDays(START, 2))).toMatchObject({ pieces: 5, ahead: true });
    expect(readBackup(makeBackup(year(5)), addDays(START, 3)).ahead).toBe(false); // the other phone may be a time zone ahead
  });
  test('refuses a newer or damaged backup whole', () => {
    expect(() => readBackup(makeBackup(year(1)).replace('"version":1', '"version":2'))).toThrow('newer Petalday');
    expect(() => readBackup(makeBackup(year(2)).replace('trellis:1', 'trellis:999'))).toThrow('damaged: 1 entry');
  });
  test('real days only', () => {
    expect([realDay('2028-02-29'), realDay('2027-02-29'), realDay('2027-13-01'), realDay(5)]).toEqual([true, false, false, false]);
  });
});
