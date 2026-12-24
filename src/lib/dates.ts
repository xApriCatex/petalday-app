// Calendar dates as plain YYYY-MM-DD text in the person's own time zone. Sums are done on whole days in UTC, so a
// clock change never moves a date.
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Today's date, local, as YYYY-MM-DD. */
export const today = (d = new Date()): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const utc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

/** A real calendar day (2027-02-30 is not one). */
export function realDay(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = utc(v);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** Whole days from a to b (negative when b is earlier). */
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 86400000);
export const addDays = (iso: string, n: number) => new Date(utc(iso) + n * 86400000).toISOString().slice(0, 10);
export const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
function fmt(iso: string, o: Intl.DateTimeFormatOptions, fallback: string, locale?: string): string {
  try { return new Intl.DateTimeFormat(locale, { ...o, calendar: 'gregory', numberingSystem: 'latn', timeZone: 'UTC' }).format(new Date(utc(iso))); } catch { return fallback; }
}
/** "4 March 2027" or "March 4, 2027", in the order this phone uses. */
export const longDate = (iso: string, locale?: string) =>
  fmt(iso, { day: 'numeric', month: 'long', year: 'numeric' }, `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`, locale);
/** "March 2027" for a YYYY-MM. */
export const monthTitle = (ym: string, locale?: string) => fmt(`${ym}-01`, { month: 'long', year: 'numeric' }, `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`, locale);
/** "Monday 28 December", in the order this phone uses. */
export const dayAndDate = (iso: string, locale?: string) => fmt(iso, { weekday: 'long', day: 'numeric', month: 'long' }, longDate(iso, locale), locale);
/** Minutes after midnight as a clock shows them: "19:00" or "7:00 pm". `h24` comes from the phone (expo-localization): the
 *  iPhone's own 24-Hour Time switch is not in the locale, which is all that Intl looks at there. */
export function timeOfDay(at: number, h24: boolean, locale?: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { hour: h24 ? '2-digit' : 'numeric', minute: '2-digit', hourCycle: h24 ? 'h23' : 'h12', numberingSystem: 'latn', timeZone: 'UTC' }).format(new Date(at * 60_000));
  } catch { return `${pad(Math.floor(at / 60))}:${pad(at % 60)}`; }
}
