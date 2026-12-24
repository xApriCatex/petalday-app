// What Petalday keeps: the day each picture was started, the day each piece was coloured, and a few settings.
import { realDay } from './dates';
import { isPic, PIC_IDS, type PicId, PIECES } from './pictures';

export type Settings = {
  active: PicId;
  onboarded: boolean;
  /** Free pieces used up, kept only when restoring an older backup left fewer pieces than were coloured (rule 40j). */
  used?: number;
  /** How many of the rating requests are used up (lib/rate.ts). Not in a backup; not set before 1.1.0. */
  rateAsked?: number;
  /** The daily reminder. Not set until it was first touched (none before 1.2.0). This phone's own: not in a backup. */
  remind?: Remind;
};
/** On or off, and its time in minutes after local midnight (0 to 1439). */
export type Remind = { on: boolean; at: number };
export type Data = {
  /** The day each picture was started. */
  started: Partial<Record<PicId, string>>;
  /** The day each piece was coloured, by "picture:piece number". */
  pieces: Record<string, string>;
  settings: Settings;
};

export const DEFAULT_SETTINGS: Settings = { active: 'trellis', onboarded: false };
export const blank = (): Data => ({ started: {}, pieces: {}, settings: { ...DEFAULT_SETTINGS } });

/** Pieces anyone can colour before buying, across all the pictures. */
export const FREE_PIECES = 14;

export const keyOf = (pic: PicId, i: number) => `${pic}:${i}`;
export function parseKey(k: string): { pic: PicId; i: number } | null {
  const m = /^([a-z]+):(\d{1,3})$/.exec(k);
  if (!m || !isPic(m[1]) || Number(m[2]) >= PIECES || String(Number(m[2])) !== m[2]) return null;
  return { pic: m[1], i: Number(m[2]) };
}

type Raw = { started?: unknown; pieces?: unknown; settings?: unknown };
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

function isRemind(v: unknown): v is Remind {
  const r = obj(v);
  return typeof r.on === 'boolean' && Number.isInteger(r.at) && (r.at as number) >= 0 && (r.at as number) < 24 * 60;
}

/** Keeps only what makes sense, and counts the rest (a damaged file) so the app can say so. */
export function checkData(raw: Raw): { data: Data; bad: number } {
  const data = blank();
  let bad = 0;
  for (const [k, v] of Object.entries(obj(raw.started))) { if (isPic(k) && realDay(v)) data.started[k] = v; else bad++; }
  for (const [k, v] of Object.entries(obj(raw.pieces))) { if (parseKey(k) && realDay(v)) data.pieces[k] = v; else bad++; }
  // A picture with coloured pieces but no start day starts on its earliest piece, so nothing coloured is lost.
  for (const pic of PIC_IDS) {
    if (data.started[pic]) continue;
    const days = Object.entries(data.pieces).filter(([k]) => parseKey(k)?.pic === pic).map(([, v]) => v).sort();
    if (days[0]) data.started[pic] = days[0];
  }
  const s = obj(raw.settings);
  if (isPic(s.active)) data.settings.active = s.active; else if (s.active !== undefined) bad++;
  if (typeof s.onboarded === 'boolean') data.settings.onboarded = s.onboarded; else if (s.onboarded !== undefined) bad++;
  if (Number.isSafeInteger(s.used) && (s.used as number) >= 0) data.settings.used = s.used as number; else if (s.used !== undefined) bad++;
  if (Number.isSafeInteger(s.rateAsked) && (s.rateAsked as number) >= 0) data.settings.rateAsked = s.rateAsked as number; else if (s.rateAsked !== undefined) bad++;
  if (isRemind(s.remind)) data.settings.remind = { on: s.remind.on, at: s.remind.at }; else if (s.remind !== undefined) bad++;
  return { data, bad };
}
