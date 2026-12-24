// A small file with every day and piece, for a new phone. Restoring replaces what is here, after a yes.
import { addDays, today } from './dates';
import { checkData, type Data } from './model';
import { AppError } from './error-words';

export const BACKUP_KIND = 'petalday-year';
export const backupName = (todayIso: string) => `petalday-${todayIso}.json`;
export function makeBackup(d: Data, now = Date.now()) {
  const settings = { ...d.settings };
  delete settings.rateAsked; // this phone's own note, nothing of the person's year
  delete settings.remind; // and its own reminder
  return JSON.stringify({ kind: BACKUP_KIND, version: 1, savedAt: now, ...d, settings });
}

const NOT_A_BACKUP = "This file isn't a Petalday backup. Choose the file Petalday saved, named like petalday-2027-01-15.json.";

/** Reads a backup, checked whole: a damaged file is refused, never half restored. Nothing is saved here. */
export function readBackup(text: string, todayIso = today()): { next: Data; pieces: number; ahead: boolean } {
  let b: Record<string, unknown>;
  try { b = JSON.parse(text); } catch { throw new AppError(NOT_A_BACKUP); }
  if (!b || typeof b !== 'object' || b.kind !== BACKUP_KIND || !Number.isInteger(b.version) || (b.version as number) < 1) throw new AppError(NOT_A_BACKUP);
  if ((b.version as number) > 1) throw new AppError('This backup was made by a newer Petalday. Update Petalday from the App Store, then restore it again.');
  for (const k of ['started', 'pieces', 'settings']) if (!b[k] || typeof b[k] !== 'object' || Array.isArray(b[k])) throw new AppError(NOT_A_BACKUP);
  const { data, bad } = checkData(b);
  if (bad) throw new AppError(`This backup is damaged: ${bad} ${bad === 1 ? 'entry' : 'entries'} in it can't be read. Nothing was changed.`);
  // Days that haven't come yet (a phone whose date was once ahead) are kept: refusing them would lose the year, and Today
  // offers to move them back. One day's grace: the other phone may be a time zone ahead.
  const last = addDays(todayIso, 1);
  const ahead = [...Object.values(data.started), ...Object.values(data.pieces)].some(v => v! > last);
  return { next: { ...data, settings: { ...data.settings, onboarded: true } }, pieces: Object.keys(data.pieces).length, ahead };
}
