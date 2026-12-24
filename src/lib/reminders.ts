// Keeps iOS's list of waiting reminders equal to the plan (remind-plan.ts). One run at a time; whatever changes during a run
// brings one more, with the newest state. A run first takes away what should no longer come (today's, once a piece is coloured),
// then adds what is missing, then reads iOS's list again: it is done only when that list is right.
// Nothing here is ever shown over the picture: a run that fails is logged, said on the Settings page, and tried again at the
// next change or return to the app.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { watchDay } from './clock';
import { limited } from './limited';
import { askMay, cancel, clearShown, type May, may, pending, set } from './notify';
import { isPro, onProChange, proSettled } from './pro';
import { planOf, type Reminder, type Slot } from './remind-plan';
import { getData, onChange, yearUnreadable } from './store';

/** What iOS said last: whether it shows Petalday's notices (null: not known yet) and which are waiting. */
export type Reading = { may: May | null; waiting: Slot[]; failed: boolean };
let reading: Reading = { may: null, waiting: [], failed: false };
const listeners = new Set<() => void>();
function publish(next: Partial<Reading>) { reading = { ...reading, ...next }; listeners.forEach(l => l()); }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getReading = () => reading;
export const useReading = (): Reading => useSyncExternalStore(subscribe, getReading, getReading);

/** Rule 43fc: a call iOS never answers counts as failed after this long, so it cannot hold up every later run. */
export const CALL_MS = 8000;
const SILENT = new Error('no answer');
async function call<T>(f: () => Promise<T>): Promise<T> {
  let why: unknown = SILENT;
  const r = await limited<{ v: T } | null>(async () => { try { return { v: await f() }; } catch (e) { why = e; throw e; } }, null, CALL_MS);
  if (!r) throw why;
  return r.v;
}
/** The code or kind of error only: iOS's own text could name the picture. */
const log = (e: unknown) => { const x = e as { code?: unknown; name?: unknown } | null; console.warn('reminder', x?.code ?? x?.name ?? 'failed'); };

// Until it is known whether this phone has Pro, the plan is made as if it had, and only used to take away: what is not in it is
// wrong either way, and what is in it stays until the answer is there.
const planNow = () => planOf(getData(), proSettled() ? isPro() : true, new Date());
const names = (plan: Reminder[]) => plan.map(n => n.id).join(' ');
/** The plan is the right one: whether this phone has Pro is known, or makes no difference (free pieces are left). */
function sure(): boolean {
  const now = new Date();
  return proSettled() || names(planOf(getData(), true, now)) === names(planOf(getData(), false, now));
}
/** The plan iOS is known to hold; null when that is not known. */
let held: string | null = null;

const PASSES = 5; // one to change the list, one to see that it is right, and three more, each after a longer pause
const PAUSE_MS = 250;
async function run(full: boolean) {
  if (yearUnreadable()) return; // the empty stand-in has no reminder: going by it would cancel the person's own
  if (!full && names(planNow()) === held) return;
  held = null;
  if (full) await call(clearShown).catch(log);
  let allowed: May | null = null;
  let refused: unknown = null; // why iOS last would not take one
  try {
    for (let pass = 0; pass < PASSES; pass++) {
      if (pass > 1) await new Promise(r => setTimeout(r, pass * PAUSE_MS)); // iOS takes one away in its own time: its list may lag
      const waiting = await call(pending);
      const plan = planNow();
      const same = (a: Slot, b: Slot) => a.id === b.id && a.day === b.day && a.at === b.at;
      const wrong = waiting.filter(w => !plan.some(n => same(n, w)));
      await Promise.all(wrong.map(w => call(() => cancel(w.id))));
      allowed ??= await call(may);
      const settled = allowed === 'yes' && sure();
      const missing = settled ? plan.filter(n => !waiting.some(w => same(n, w))) : [];
      if (!wrong.length && !missing.length) {
        held = settled || !plan.length ? names(plan) : null;
        publish({ may: allowed, waiting, failed: false });
        return;
      }
      // From iOS 27 on a refusal is said out loud (UNErrorDomain 2003, "not authorized"), and can come although it has just been
      // allowed. So one is not the end: the next pass tries again. Only silence is, or five passes would keep the person waiting.
      const answers = await Promise.allSettled(missing.map(n => call(() => set(n))));
      refused = answers.find(a => a.status === 'rejected')?.reason ?? null;
      if (refused === SILENT) break;
    }
    throw refused ?? new Error('the list never came right');
  } catch (e) {
    log(e);
    publish({ failed: true, ...(allowed ? { may: allowed } : {}) });
  }
}

let want: 'change' | 'full' | null = null;
let running: Promise<void> | null = null;
async function work() {
  try {
    while (want) { const full = want === 'full'; want = null; await run(full); }
  } finally { running = null; }
}
/** Works the reminders out again. `full`: also when nothing seems to have changed, and what iOS allows is read afresh. */
export function sync(full = false): Promise<void> {
  if (full) want = 'full'; else want ??= 'change';
  return (running ??= work());
}

/** Whether iOS shows Petalday's notices, asking the person if it never did. Only ever called from a tap on the Settings page. */
export async function mayShow(): Promise<boolean> {
  const now = await call(may);
  const answer = now === 'ask' ? await askMay() : now; // no time limit: the person is reading Apple's question
  publish({ may: answer });
  return answer === 'yes';
}

let started = false;
/** At launch, from the root layout. */
export function startReminders() {
  if (started) return;
  started = true;
  const changed = () => { void sync(); };
  onChange(changed);
  onProChange(changed);
  watchDay(changed);
  AppState.addEventListener('change', s => { if (s === 'active') void sync(true); });
  void sync(true);
}
