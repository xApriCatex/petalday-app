// Notices made on this phone, through iOS's own list of them (expo-notifications 58.1). No server and no push: nothing here, and
// nothing the package does by itself at launch, registers for remote notifications (plugins/no-push.js takes the right out too).
import * as Notifications from 'expo-notifications';

import type { May } from './notify-common';
import type { Reminder, Slot } from './remind-plan';

export type { May } from './notify-common';

// The package's own default shows a notice also while the app is in front. Petalday shows none then: the person is here.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }),
});

function mayOf({ ios, granted, canAskAgain }: Notifications.NotificationPermissionsStatus): May {
  if (!ios) return granted ? 'yes' : canAskAgain ? 'ask' : 'no';
  // `granted` is only true for "authorized"; the two lesser rights of iOS (provisional, ephemeral) show notices too.
  const S = Notifications.IosAuthorizationStatus; // eslint-disable-line import/namespace -- it is there; the linter can't read how the package writes it
  if (ios.status === S.NOT_DETERMINED) return 'ask';
  if (ios.status === S.DENIED) return 'no';
  // Allowed, but with every place a notice could show switched off in the iPhone's Settings, comes to the same as refused.
  return ios.allowsAlert === false && ios.allowsDisplayOnLockScreen === false && ios.allowsDisplayInNotificationCenter === false ? 'no' : 'yes';
}

export const may = async (): Promise<May> => mayOf(await Notifications.getPermissionsAsync());
/** iOS's own question, shown once in the app's life; after that iOS answers by itself. */
export const askMay = async (): Promise<May> =>
  mayOf(await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } }));

/** What iOS really has waiting: its own days and times, not what the app meant to set. */
export async function pending(): Promise<Slot[]> {
  const pad = (n: number | undefined, to = 2) => String(n ?? 0).padStart(to, '0');
  return (await Notifications.getAllScheduledNotificationsAsync()).map(({ identifier: id, trigger }) => {
    const c = (trigger && 'dateComponents' in trigger ? trigger.dateComponents : {}) as { year?: number; month?: number; day?: number; hour?: number; minute?: number };
    return { id, day: `${pad(c.year, 4)}-${pad(c.month)}-${pad(c.day)}`, at: (c.hour ?? 0) * 60 + (c.minute ?? 0) };
  });
}

/** One notice, once, by the phone's own calendar and clock: no time zone is given, so it follows the person when they travel. */
export async function set({ id, day, at, title, body }: Reminder): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: { title, body, sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.CALENDAR, repeats: false, year: Number(day.slice(0, 4)),
      month: Number(day.slice(5, 7)), day: Number(day.slice(8, 10)), hour: Math.floor(at / 60), minute: at % 60 }, // months from 1, as iOS counts them
  });
}

export const cancel = (id: string): Promise<void> => Notifications.cancelScheduledNotificationAsync(id);
/** Takes notices already shown off the lock screen and out of Notification Centre. */
export const clearShown = (): Promise<void> => Notifications.dismissAllNotificationsAsync();

/** Called when a notice is tapped while the app is running. One that starts the app needs no call: it opens on Today. */
export function onTap(go: () => void): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener(r => { if (r.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) go(); });
  return () => sub.remove();
}
