// Phone storage: SQLite in Library/Application Support, part of the phone's own backup and never purged by iOS.
// Nothing leaves the phone. Every saved thing is one row: its kind, its id and its JSON.
import * as SQLite from 'expo-sqlite';

import { checkData, type Data } from './model';
import { dirUri, support } from './paths.native';

export type Kind = 'picture' | 'piece' | 'setting';
const LIST = { picture: 'started', piece: 'pieces', setting: 'settings' } as const;

// Opened on the first read, not when this file loads: an open or upgrade that fails reaches the store's guarded read,
// which shows "couldn't open your year" and refuses saves, instead of crashing the app at launch.
let handle: SQLite.SQLiteDatabase | null = null;
function open(): SQLite.SQLiteDatabase {
  if (handle) return handle;
  const dir = support();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const d = SQLite.openDatabaseSync('petalday.db', undefined, dirUri(dir));
  const v = d.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  for (let i = v; i < MIGRATIONS.length; i++) {
    d.withTransactionSync(() => {
      d.execSync(MIGRATIONS[i]);
      d.execSync(`PRAGMA user_version = ${i + 1}`);
    });
  }
  handle = d; // kept only once fully upgraded, so Try again opens and upgrades afresh
  return d;
}

// Each step runs once, in order; never edit an old step, add a new one.
const MIGRATIONS = [
  `CREATE TABLE item (kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (kind, id));`,
];

// One transaction for a whole change (a picture's start and its first piece together), so a failure or the app being closed halfway
// can't leave half of it behind. Steps inside share it.
let depth = 0;
function tx(f: () => void) {
  if (depth) { f(); return; }
  const d = open();
  depth++;
  try { d.withTransactionSync(f); } finally { depth--; }
}
export const batch = tx;

let problem = 0;
/** Damaged rows that couldn't be set aside (a full phone): still in their place, and still missing from a backup. */
let stuck: { kind: string; id: string; json: string }[] = [];
/** How many stored rows couldn't be read when the app started (0 when all is well). */
export const loadProblem = () => problem;

function archive(r: typeof stuck[number]) {
  open().runSync("UPDATE item SET kind = ?, id = id || '~' || hex(randomblob(6)) WHERE kind = ? AND id = ? AND json = ?", `bad:${r.kind}`, r.kind, r.id, r.json);
}

export function loadAll(): Data {
  const d = open();
  const rows: Record<Kind, [string, unknown][]> = { picture: [], piece: [], setting: [] };
  const damaged: typeof stuck = [];
  for (const r of d.getAllSync<{ kind: string; id: string; json: string }>("SELECT kind, id, json FROM item WHERE kind NOT LIKE 'bad:%'")) {
    try {
      const v: unknown = JSON.parse(r.json);
      if (!(r.kind in rows) || checkData({ [LIST[r.kind as Kind]]: { [r.id]: v } }).bad) throw new Error('damaged');
      rows[r.kind as Kind].push([r.id, v]);
    } catch { damaged.push(r); }
  }
  problem = damaged.length;
  stuck = [];
  // Each damaged copy gets a name of its own, so a second one never replaces the first (43eg).
  // Set aside once, still in the file: the notice is shown this time and not at every launch after it (43ec).
  if (damaged.length) {
    try { tx(() => damaged.forEach(archive)); }
    catch (e) { console.warn('setting damaged rows aside', e); stuck = damaged; }
  }
  return checkData({
    started: Object.fromEntries(rows.picture), pieces: Object.fromEntries(rows.piece), settings: Object.fromEntries(rows.setting),
  }).data;
}

/** The item a set-aside row was: its id before the "~". */
const WAS = "substr(b.id, 1, instr(b.id || '~', '~') - 1)";

/** Damaged rows still set aside, less any coloured again since: what a backup would leave out, at any start. */
export function setAside() {
  const d = open(), lost = new Set<string>(); // each item once, however many damaged copies of it there are
  for (const r of stuck) if (d.getFirstSync<{ json: string }>('SELECT json FROM item WHERE kind = ? AND id = ?', r.kind, r.id)?.json === r.json) lost.add(`bad:${r.kind} ${r.id}`);
  for (const r of d.getAllSync<{ was: string }>(`SELECT b.kind || ' ' || ${WAS} AS was FROM item b WHERE b.kind LIKE 'bad:%'
    AND NOT EXISTS (SELECT 1 FROM item g WHERE 'bad:' || g.kind = b.kind AND g.id = ${WAS})`)) lost.add(r.was);
  return lost.size;
}

export function put(kind: Kind, id: string, value: unknown) {
  const write = () => open().runSync('INSERT OR REPLACE INTO item (kind, id, json) VALUES (?, ?, ?)', kind, id, JSON.stringify(value));
  const original = stuck.find(r => r.kind === kind && r.id === id);
  if (!original) return void write();
  // A failed rescue at launch must succeed in the same transaction as the replacement.
  tx(() => { archive(original); write(); });
}

/** Replaces everything in one step (restoring a backup, or deleting everything). */
export function replaceAll(next: Data) {
  const d = open();
  tx(() => {
    stuck.forEach(archive);
    d.runSync("DELETE FROM item WHERE kind NOT LIKE 'bad:%'");
    Object.entries(next.started).forEach(([k, v]) => put('picture', k, v));
    Object.entries(next.pieces).forEach(([k, v]) => put('piece', k, v));
    Object.entries(next.settings).forEach(([k, v]) => put('setting', k, v));
  });
  stuck = [];
  problem = 0;
}
