// Shared between the phone (pro.native.ts) and the browser preview (pro.ts). Copied from Plainbill's unlock-common.ts.
import { FREE_PIECES } from './model';
import { PIC_IDS } from './pictures';

export const SKU = 'petalday.pro';

export type ProState = {
  /** 'waiting': an Ask to Buy request is with the family organiser. It never unlocks anything until Apple says it was bought. */
  status: 'checking' | 'free' | 'waiting' | 'owned';
  /** The local price from the App Store. Null until it answers: no price is ever made up. */
  price: string | null;
  /** 'failed' when the App Store could not be reached or did not offer the product. */
  product: 'loading' | 'ready' | 'failed';
  busy: boolean;
  error: string | null;
};

export type RestoreResult = 'restored' | 'none' | 'failed';

/** What Pro adds, in the words the paywall and every "needs Pro" message use. */
export const PRO_FEATURES = [
  'Every piece of every picture: still one a day, with no limit on how many in all',
  `All ${PIC_IDS.length} pictures, as many at once as you like`,
] as const;

/** What stays free for everyone, said on the Pro screen. */
export const FREE_FOREVER = [
  `Your first ${FREE_PIECES} pieces, in any of the pictures`,
  'Looking at, sharing and printing your pictures as they stand',
  'Backup to a file and restore, for a new phone',
  'No ads and no account, ever',
] as const;

export const NEEDS_PRO = {
  more: `Your ${FREE_PIECES} free pieces are coloured. Petalday Pro opens the rest; what you have coloured stays yours either way.`,
} as const;

export const NO_STORE = "Couldn't reach the App Store. Check your connection and try again.";
/** Rule 43ht: said for every failure that isn't the connection, never Apple's raw text. */
export const BUY_FAILED = "The purchase didn't go through. Try again in a moment. If you have already paid, tap Restore purchase.";
/** Rule 42a: a copy of the app without the App Store part never unlocks; it says so instead. */
export const STORE_MISSING = "This copy of Petalday can't reach the App Store, so Pro can't be bought or checked here. Everything free still works.";
export const CHECK_FAILED = "Couldn't check your Pro purchase on this phone just now. If you bought Pro, tap Restore purchase.";
export const WAITING = 'Waiting for approval. Pro unlocks as soon as the purchase is approved. If it was declined, tap Restore purchase, then you can ask again.';
