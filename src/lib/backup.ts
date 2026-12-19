// A small file with every day and piece, for a new phone. Restoring replaces what is here, after a yes.
import { addDays, today } from './dates';
import { checkData, type Data } from './model';

export const BACKUP_KIND = 'petalday-year';
export const backupName = (todayIso: string) => `petalday-${todayIso}.json`;
export const makeBackup = (d: Data, now = Date.now()) => JSON.stringify({ kind: BACKUP_KIND, version: 1, savedAt: now, ...d });

const NOT_A_BACKUP = "This file isn't a Petalday backup. Choose the file Petalday saved, named like petalday-2027-01-15.json.";

/** Reads a backup, checked whole: a damaged file is refused, never half restored. Nothing is saved here. */
export function readBackup(text: string, todayIso = today()): { next: Data; pieces: number } {
  let b: Record<string, unknown>;
  try { b = JSON.parse(text); } catch { throw new Error(NOT_A_BACKUP); }
  if (!b || typeof b !== 'object' || b.kind !== BACKUP_KIND || !Number.isInteger(b.version) || (b.version as number) < 1) throw new Error(NOT_A_BACKUP);
  if ((b.version as number) > 1) throw new Error('This backup was made by a newer Petalday. Update Petalday from the App Store, then restore it again.');
  for (const k of ['started', 'pieces', 'settings']) if (!b[k] || typeof b[k] !== 'object' || Array.isArray(b[k])) throw new Error(NOT_A_BACKUP);
  const { data, bad } = checkData(b);
  if (bad) throw new Error(`This backup is damaged: ${bad} ${bad === 1 ? 'entry' : 'entries'} in it can't be read. Nothing was changed.`);
  // A day that hasn't come yet would hold the next piece back until then. One day's grace: the other phone may be a time zone ahead.
  const last = addDays(todayIso, 1);
  if ([...Object.values(data.started), ...Object.values(data.pieces)].some(v => v! > last)) throw new Error("This backup has days that are still in the future. Check this phone's date in its Settings, then restore again. Nothing was changed.");
  return { next: { ...data, settings: { ...data.settings, onboarded: true } }, pieces: Object.keys(data.pieces).length };
}
