import { Platform, useColorScheme } from 'react-native';

// Gallery wall: a cool grey-green wall, so the warm paper of the picture is the brightest thing on the page, with
// madder red for what can be pressed. It follows the phone's light or dark setting.
export const LIGHT = {
  bg: '#dde5e3', card: '#eff3f1', cardHigh: '#c9d5d2', line: '#aebfbb', text: '#16211f', muted: '#3f4f4b', faint: '#4d5e5a',
  accent: '#8f2f22', accentText: '#fdf6f0', link: '#8f2f22', danger: '#8f2f22', scheme: 'light' as 'light' | 'dark',
};

export type Palette = typeof LIGHT;

export const DARK: Palette = {
  bg: '#10191a', card: '#1a2627', cardHigh: '#263536', line: '#344647', text: '#e9efec', muted: '#a9b8b4', faint: '#93a39f',
  accent: '#e59a86', accentText: '#2a0d07', link: '#e59a86', danger: '#e59a86', scheme: 'dark',
};

/** The browser preview can be forced to one look for screenshots (tools set petalday.scheme). */
function forced(): 'light' | 'dark' | null {
  if (Platform.OS !== 'web') return null;
  try { const v = localStorage.getItem('petalday.scheme'); return v === 'light' || v === 'dark' ? v : null; } catch { return null; }
}

export function useC(): Palette {
  const s = useColorScheme();
  return (forced() ?? s) === 'dark' ? DARK : LIGHT;
}

/** Styles that follow the palette: const useSt = themed(c => StyleSheet.create({...})); then const st = useSt(); */
export function themed<T>(make: (c: Palette) => T): () => T {
  const cache = new Map<Palette, T>();
  return () => {
    const c = useC();
    if (!cache.has(c)) cache.set(c, make(c));
    return cache.get(c)!;
  };
}

export const F = {
  serif: Platform.select({ ios: 'ui-serif', web: 'Georgia, "Times New Roman", serif', default: 'serif' }),
  sans: Platform.select({ ios: 'system-ui', web: '-apple-system, "Segoe UI", Roboto, Arial, sans-serif', default: 'normal' }),
};

/** Fixed-width digits so counts line up. */
export const NUM = { fontVariant: ['tabular-nums' as const] };

export const S = { xs: 4, s: 8, m: 16, l: 24, xl: 32 };
