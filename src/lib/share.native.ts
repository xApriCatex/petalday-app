// Getting a file out of (and back into) the phone: the share sheet to save a backup, the file picker to restore one.
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { limited } from './limited';
import { AppError } from './error-words';

const shares = () => new Directory(Paths.cache, 'shares');
let seq = 0;
const WRITE_MS = 15_000; // a write that never ends counts as failed (43fc)
async function write(f: File, what: string | Uint8Array) {
  f.create();
  if (!(await limited(async () => { await f.write(what); return true; }, false, WRITE_MS))) throw new AppError("The file couldn't be written. There may be no room left on this phone. Try again.");
}

/**
 * Opens the share sheet with `text` as a file. `stillAllowed` is asked again right before the sheet opens (after the
 * file is written), so a Pro export refused meanwhile (a refund) never opens; it then throws with `refusal`. `opening` is
 * called as the sheet goes up.
 */
export async function shareText(text: string, name: string, mimeType: string, stillAllowed?: () => boolean, refusal = 'This can no longer be shared.', opening?: () => void) {
  // Each share gets its own folder, so two quick taps never write or delete the other's file.
  const dir = new Directory(shares(), `${Date.now()}-${++seq}`);
  dir.create({ intermediates: true, idempotent: true });
  try {
    const f = new File(dir, name);
    await write(f, text);
    if (stillAllowed && !stillAllowed()) throw new AppError(refusal);
    opening?.();
    await Sharing.shareAsync(f.uri, { mimeType, dialogTitle: 'Save or send', UTI: 'public.json' });
  } finally {
    // The copy has done its job once the share sheet closes; a copy left by a crash goes at the next start.
    try { if (dir.exists) dir.delete(); } catch (e) { console.warn('share cleanup', e); }
  }
}

/** At start: removes share copies left behind when the app was closed during a share. Nothing is sharing yet. */
export function sweepShares() {
  try {
    const d = shares();
    if (!d.exists) return;
    for (const item of d.list()) { try { item.delete(); } catch (e) { console.warn('share sweep', item.uri, e); } }
  } catch (e) { console.warn('share sweep', e); }
}

/** Opens the share sheet with a file of bytes (the picture). */
export async function shareBytes(bytes: Uint8Array, name: string, mimeType: string, UTI: string, opening?: () => void) {
  const dir = new Directory(shares(), `${Date.now()}-${++seq}`);
  dir.create({ intermediates: true, idempotent: true });
  try {
    const f = new File(dir, name);
    await write(f, bytes);
    opening?.();
    await Sharing.shareAsync(f.uri, { mimeType, dialogTitle: 'Save or print', UTI });
  } finally {
    try { if (dir.exists) dir.delete(); } catch (e) { console.warn('share cleanup', e); }
  }
}

export const PICK_FAILED = "The Files app couldn't open just now. Nothing was changed. Try again in a moment. If it keeps happening, close Petalday fully and open it again.";
export const READ_FAILED = "Petalday couldn't read that file. Nothing was changed. Choose the backup again, or save a fresh copy of it to this iPhone first.";

/**
 * Lets the user pick a backup file; returns its text, or null if they cancelled. The phone itself allows one picker at a
 * time, and a second request while one is still out ends in words, never in silence (43ce, 43hk).
 */
export async function pickText(stillWanted = () => true): Promise<string | null> {
  let r: DocumentPicker.DocumentPickerResult;
  try { r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'public.json', '*/*'], copyToCacheDirectory: true }); }
  catch (e) { console.warn('backup picker', e); throw new AppError(PICK_FAILED); }
  if (r.canceled || !r.assets?.[0]) return null;
  const f = new File(r.assets[0].uri);
  try { return stillWanted() ? f.textSync() : null; }
  catch (e) { console.warn('backup read', e); throw new AppError(READ_FAILED); }
  finally { try { if (f.exists) f.delete(); } catch { /* as above */ } }
}
