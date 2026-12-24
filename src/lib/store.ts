// The year in memory, mirrored to storage on every change. Screens read it with useData() and refresh by themselves.
// Sowplot's store: a read that fails never lets an empty stand-in save over the real year.
import { useSyncExternalStore } from 'react';

import { addDays } from './dates';
import * as db from './db';
import { blank, type Data, keyOf, type Settings } from './model';
import { type PicId, PIECES } from './pictures';
import { isPro, NEEDS_PRO } from './pro';
import { asksUsed } from './rate';
import { freeLeft, progressOf, usedPieces } from './year';
import { AppError } from './error-words';

export const SAVE_FAILED = "Couldn't save: there may be no room left on this phone. Nothing was changed. Free up some space and try again.";
export const READ_FAILED = "Petalday couldn't open your year, so it isn't saving anything in case that overwrites it. Close Petalday fully and open it again.";
export const READ_BACK = 'Your year is back. Nothing was changed; please do that again.';

let readFailed = false;

function store<T>(step: () => T): T {
  // This change was made on the empty stand-in, so it is refused even when the year comes back now.
  if (readFailed) throw new AppError(retryRead() ? READ_BACK : READ_FAILED);
  try { return step(); } catch (e) { console.warn('storage', e); throw new AppError(SAVE_FAILED); }
}

function firstRead(): Data {
  try { return db.loadAll(); } catch (e) { console.warn('storage read', e); readFailed = true; return blank(); }
}
let data: Data = firstRead();
const listeners = new Set<() => void>();

export function retryRead(): boolean {
  if (!readFailed) return true;
  try { data = db.loadAll(); } catch { return false; }
  readFailed = false;
  setNotice({ readFailed: false, problem: db.loadProblem() });
  listeners.forEach(l => l());
  return true;
}

function commit(next: Partial<Data>) {
  data = { ...data, ...next };
  listeners.forEach(l => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export const onChange = (l: () => void) => subscribe(l);
export const useData = (): Data => useSyncExternalStore(subscribe, () => data, () => data);
export const getData = (): Data => data;
/** True while the saved year could not be read. */
export const yearUnreadable = () => readFailed;

type Notice = { flash: { text: string; at: number } | null; problem: number; readFailed: boolean };
let notice: Notice = { flash: null, problem: readFailed ? 0 : db.loadProblem(), readFailed };
function setNotice(n: Partial<Notice>) { notice = { ...notice, ...n }; }
export const useNotices = (): Notice => useSyncExternalStore(subscribe, () => notice, () => notice);
/** Nothing on the screen or in the saved year needs the person's attention. */
export const allWell = (todayIso: string) => !readFailed && !notice.problem && !progressOf(data, data.settings.active, todayIso).ahead;
export function dismissProblem() { setNotice({ problem: 0 }); commit({}); }
export function setFlash(text: string) { setNotice({ flash: { text, at: performance.now() } }); commit({}); }

export const NOTHING_WAITING = 'Nothing is waiting to be coloured just now.';

/** How many saved items a backup would leave out because they couldn't be read, now or at an earlier start. */
export const leftOut = () => db.setAside();

/** One picture's days saved while the phone's date was ahead are moved back, the last one to today, so the next piece
 * comes tomorrow. A picture started in the future gets one day per piece; one started before the date went wrong has its
 * start moved back if it holds more pieces than days. Other pictures are left alone. */
export function futureDaysToToday(pic: PicId, todayIso: string) {
  const started = { ...data.started };
  const pieces = { ...data.pieces };
  const mine = Object.keys(pieces).filter(k => k.startsWith(`${pic}:`)).sort((a, b) => (pieces[a] < pieces[b] ? -1 : pieces[a] > pieces[b] ? 1 : 0));
  const first = addDays(todayIso, 1 - Math.max(1, mine.length));
  const all = (started[pic] ?? '') > todayIso;
  store(() => db.batch(() => {
    if (all || (started[pic] ?? '') > first) { started[pic] = first; db.put('picture', pic, first); }
    mine.forEach((k, i) => {
      const v = all ? addDays(first, i) : pieces[k] > todayIso ? todayIso : pieces[k];
      if (v !== pieces[k]) { pieces[k] = v; db.put('piece', k, v); }
    });
  }));
  commit({ started, pieces });
}

/** Why a piece can't be coloured now, or null when it can. 'pro' means the free pieces are used up. */
export function blockedBy(pic: PicId, todayIso: string, d: Data = data, pro = isPro()): 'pro' | 'tomorrow' | 'finished' | null {
  const p = progressOf(d, pic, todayIso);
  if (p.finished) return 'finished';
  if (!p.waiting) return 'tomorrow';
  return pro || freeLeft(d) > 0 ? null : 'pro';
}

/** Colours one piece today. The first piece of a picture starts its year. */
export function colourPiece(pic: PicId, i: number, todayIso: string) {
  if (!Number.isInteger(i) || i < 0 || i >= PIECES) throw new AppError('That piece is not in this picture.');
  const key = keyOf(pic, i);
  if (data.pieces[key]) return;
  const why = blockedBy(pic, todayIso);
  if (why === 'pro') throw new AppError(NEEDS_PRO.more);
  if (why) throw new AppError(NOTHING_WAITING);
  const first = !data.started[pic];
  const settings = { ...data.settings, rateAsked: asksUsed(data) };
  // After an older backup was restored, the count goes on from what was really used.
  if (settings.used !== undefined) settings.used = usedPieces(data) + 1;
  store(() => db.batch(() => {
    if (settings.used !== undefined) db.put('setting', 'used', settings.used);
    if (data.settings.rateAsked === undefined) db.put('setting', 'rateAsked', settings.rateAsked);
    if (first) db.put('picture', pic, todayIso);
    db.put('piece', key, todayIso);
  }));
  commit({ settings, pieces: { ...data.pieces, [key]: todayIso }, ...(first ? { started: { ...data.started, [pic]: todayIso } } : {}) });
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  if (Object.is(data.settings[key], value)) return;
  store(() => db.put('setting', key, value));
  commit({ settings: { ...data.settings, [key]: value } });
}

/** Restoring a backup: everything replaced in one step, except that free pieces already used stay used (rule 40j). */
export function replaceYear(backup: Data) {
  const settings = { ...backup.settings };
  delete settings.used;
  const used = Math.max(usedPieces(data), usedPieces(backup));
  if (used > Object.keys(backup.pieces).length) settings.used = used;
  delete settings.rateAsked;
  const asked = Math.max(asksUsed(data), asksUsed({ ...backup, settings }));
  if (asked) settings.rateAsked = asked; // a restore never starts the rating requests again
  delete settings.remind;
  if (data.settings.remind) settings.remind = data.settings.remind; // the reminder is this phone's own, whatever the file holds
  const next: Data = { ...backup, settings };
  store(() => db.replaceAll(next));
  setNotice({ problem: 0 }); // what could not be read has been replaced
  commit(next);
}
