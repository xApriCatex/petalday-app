// The phone's own storage on a real SQLite: saved, read back, a damaged row set aside once, a failed restore undone.
/* eslint-disable @typescript-eslint/no-require-imports -- a fresh copy of the module per launch */
const mockDb = new (require('node:sqlite').DatabaseSync)(':memory:');
const mockFail = { on: '' };
jest.mock('expo-sqlite', () => ({
  openDatabaseSync: () => ({
    getFirstSync: (q: string, ...a: string[]) => mockDb.prepare(q).get(...a),
    getAllSync: (q: string) => mockDb.prepare(q).all(),
    execSync: (q: string) => mockDb.exec(q),
    runSync: (q: string, ...a: string[]) => { if (mockFail.on && a.includes(mockFail.on)) throw new Error('disk full'); return mockDb.prepare(q).run(...a); },
    withTransactionSync: (f: () => void) => { mockDb.exec('BEGIN'); try { f(); mockDb.exec('COMMIT'); } catch (e) { mockDb.exec('ROLLBACK'); throw e; } },
  }),
}));
jest.mock('../paths.native', () => ({ support: () => ({ exists: true, create() {} }), dirUri: () => 'x' }));
type Db = typeof import('../db.native');
const launch = (): Db => { let m!: Db; jest.isolateModules(() => { m = require('../db.native'); }); return m; };

test('saved rows come back, and a damaged one is reported once, then set aside', () => {
  const a = launch();
  expect(a.loadAll().pieces).toEqual({});
  a.batch(() => { a.put('picture', 'trellis', '2027-03-01'); a.put('piece', 'trellis:0', '2027-03-01'); });
  mockDb.exec("INSERT INTO item VALUES ('piece', 'trellis:9', '{torn'), ('piece', 'trellis:8', '\"2027-02-31\"')");
  const b = launch();
  expect(b.loadAll()).toMatchObject({ started: { trellis: '2027-03-01' }, pieces: { 'trellis:0': '2027-03-01' } });
  expect(b.loadProblem()).toBe(2);
  const c = launch();
  expect(c.loadAll().pieces).toEqual({ 'trellis:0': '2027-03-01' });
  expect(c.loadProblem()).toBe(0);
  expect(c.setAside()).toBe(2); // a backup still says so
  c.put('piece', 'trellis:8', '2027-03-02');
  expect(c.setAside()).toBe(1); // coloured again, so nothing is missing
  expect(mockDb.prepare("SELECT count(*) AS n FROM item WHERE kind = 'bad:piece'").get().n).toBe(2);
});

test('damaged rows that could not be set aside still count as left out of a backup', () => {
  launch().loadAll();
  mockDb.exec("DELETE FROM item; INSERT INTO item VALUES ('piece', 'trellis:5', '{torn')");
  mockFail.on = 'bad:piece';
  const a = launch();
  expect(a.loadAll().pieces).toEqual({});
  expect(() => a.put('piece', 'trellis:5', '2027-03-02')).toThrow();
  mockFail.on = '';
  expect(a.setAside()).toBe(1);
  a.put('piece', 'trellis:5', '2027-03-02');
  expect(mockDb.prepare("SELECT json FROM item WHERE kind = 'bad:piece' AND id LIKE 'trellis:5~%'").get().json).toBe('{torn');
  expect(a.setAside()).toBe(0);
  mockDb.exec('DELETE FROM item');
});

test('a restore that fails halfway changes nothing; the same one twice gives the same year', () => {
  const a = launch();
  const before = a.loadAll();
  const next = { started: { roses: '2027-01-01' as string }, pieces: { 'roses:1': '2027-01-01', 'roses:2': '2027-01-02' }, settings: { active: 'roses' as const, onboarded: true } };
  mockFail.on = 'roses:2';
  expect(() => a.replaceAll(next)).toThrow();
  mockFail.on = '';
  expect(launch().loadAll()).toEqual(before);
  a.replaceAll(next); a.replaceAll(next);
  expect(launch().loadAll()).toEqual(next);
  expect(a.setAside()).toBe(0);
});

test('43eg: a second damaged copy never replaces the first, and the item is counted once', () => {
  mockDb.exec('DELETE FROM item');
  for (const torn of ['{first', '{second']) {
    launch().loadAll();
    mockDb.exec(`INSERT INTO item VALUES ('piece', 'trellis:0', '${torn}')`);
    launch().loadAll();
  }
  expect(mockDb.prepare("SELECT json FROM item WHERE kind = 'bad:piece' ORDER BY json").all().map((r: { json: string }) => r.json)).toEqual(['{first', '{second']);
  const b = launch(); b.loadAll();
  expect(b.setAside()).toBe(1);
  b.put('piece', 'trellis:0', '2026-12-20');
  expect(b.setAside()).toBe(0);
});

test('the reminder is one row of its own, added by the first use and by nothing else; a damaged one is set aside', () => {
  mockDb.exec("DELETE FROM item; INSERT INTO item VALUES ('picture', 'trellis', '\"2026-12-20\"'), ('piece', 'trellis:0', '\"2026-12-20\"'), ('setting', 'active', '\"trellis\"'), ('setting', 'rateAsked', '0')");
  const rows = () => mockDb.prepare('SELECT kind, id, json FROM item ORDER BY kind, id').all().map((r: object) => Object.values(r).join(' '));
  const before = rows();
  const a = launch();
  expect(a.loadAll().settings).not.toHaveProperty('remind'); // from 1.1.0: opened, and nothing is written
  expect(rows()).toEqual(before);
  a.put('setting', 'remind', { on: true, at: 485 });
  expect(rows().filter((r: string) => !before.includes(r))).toEqual(['setting remind {"on":true,"at":485}']);
  expect(launch().loadAll().settings.remind).toEqual({ on: true, at: 485 });
  mockDb.exec(`UPDATE item SET json = '{"on":true,"at":1440}' WHERE id = 'remind'`);
  const b = launch();
  expect(b.loadAll().settings).not.toHaveProperty('remind');
  expect(b.loadProblem()).toBe(1);
  expect(b.loadAll().pieces).toEqual({ 'trellis:0': '2026-12-20' });
});
