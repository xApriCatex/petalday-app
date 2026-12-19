// The app is written in British English; an American phone sees American spelling and dates.
function american(): boolean {
  try { return /-US\b/i.test(new Intl.DateTimeFormat().resolvedOptions().locale); } catch { return false; }
}

let us = american();
export const isAmerican = () => us;
/** For tests. */
export function setAmerican(v: boolean) { us = v; }

/** The text as this phone's owner spells it. Anything that is not text passes through unchanged. */
export function say<T>(text: T): T {
  if (!us) return text;
  if (typeof text === 'string') return text.replace(/([Cc])olour/g, '$1olor') as T;
  if (Array.isArray(text)) return text.map(x => (typeof x === 'string' ? say(x) : x)) as T;
  return text;
}
