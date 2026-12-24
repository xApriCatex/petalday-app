// Browser preview only: a pretend iOS that keeps a list and shows nothing, so every state of the page can be looked at on the PC.
// localStorage `petalday.notify` = yes, no or ask (the default: turning the switch on then counts as Allow).
import type { May } from './notify-common';
import type { Reminder, Slot } from './remind-plan';

export type { May } from './notify-common';

let answer: May | null = null;
const list = new Map<string, Slot>();
const start = (): May => {
  try { const v = localStorage.getItem('petalday.notify'); return v === 'yes' || v === 'no' ? v : 'ask'; } catch { return 'ask'; }
};

export const may = async (): Promise<May> => (answer ??= start());
export const askMay = async (): Promise<May> => (answer = (await may()) === 'no' ? 'no' : 'yes');
export const pending = async (): Promise<Slot[]> => [...list.values()];
export async function set({ id, day, at }: Reminder): Promise<void> { list.set(id, { id, day, at }); }
export async function cancel(id: string): Promise<void> { list.delete(id); }
export async function clearShown(): Promise<void> {}
export function onTap(_go: () => void): () => void { return () => {}; }
