// Shared between the phone (notify.native.ts) and the browser preview (notify.ts).

/** Whether this phone shows Petalday's notices: 'ask' while iOS has not asked the person yet, 'no' once only Settings can change it. */
export type May = 'yes' | 'ask' | 'no';
