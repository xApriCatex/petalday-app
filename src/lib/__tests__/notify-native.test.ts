// The phone's own side of the reminder: what is really asked of iOS, through the package's real code down to its native calls.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';

import { askMay, cancel, clearShown, may, onTap, pending, set } from '../notify.native';

type Trigger = Record<string, unknown> & { type: string };
type Hear = (e: object) => void;
type Ios = { status: number; alert: boolean | null; lock: boolean | null; centre: boolean | null; asked: unknown[]; list: Map<string, { content: unknown; trigger: Trigger }>;
  cleared: number; handler: Hear | null; handled: unknown[]; tap: Hear | null; push: string[] };
jest.mock('expo', () => {
  const real = jest.requireActual('expo');
  const mockIos: Ios = { status: 0, alert: true, lock: true, centre: true, asked: [], list: new Map(), cleared: 0, handler: null, handled: [], tap: null, push: [] };
  const answer = () => ({ status: mockIos.status === 2 ? 'granted' : mockIos.status === 1 ? 'denied' : 'undetermined', granted: mockIos.status === 2, canAskAgain: mockIos.status !== 1, expires: 'never',
    ios: { status: mockIos.status, allowsAlert: mockIos.alert, allowsDisplayOnLockScreen: mockIos.lock, allowsDisplayInNotificationCenter: mockIos.centre } });
  const modules: Record<string, object> = {
    ExpoNotificationPermissionsModule: { getPermissionsAsync: async () => answer(), requestPermissionsAsync: async (o: unknown) => { mockIos.asked.push(o); return answer(); } },
    ExpoNotificationScheduler: {
      // As iOS does it: the days and times given come back as the notice's own date components.
      getAllScheduledNotificationsAsync: async () => [...mockIos.list].map(([identifier, { content, trigger: { type, repeats, ...dateComponents } }]) => ({ identifier, content, trigger: { type, repeats, dateComponents } })),
      scheduleNotificationAsync: async (id: string, content: unknown, trigger: Trigger) => { mockIos.list.set(id, { content, trigger }); return id; },
      cancelScheduledNotificationAsync: async (id: string) => { mockIos.list.delete(id); },
    },
    ExpoNotificationPresenter: { dismissAllNotificationsAsync: async () => { mockIos.cleared++; } },
    ExpoNotificationsHandlerModule: {
      addListener: (name: string, f: Hear) => { if (name === 'onHandleNotification') mockIos.handler = f; return { remove() {} }; },
      handleNotificationAsync: async (id: string, how: unknown) => { mockIos.handled.push([id, how]); },
    },
    ExpoNotificationsEmitter: { addListener: (_: string, f: Hear) => { mockIos.tap = f; return { remove: () => { mockIos.tap = null; } }; } },
    ExpoPushTokenManager: { addListener: () => ({ remove() {} }), getDevicePushTokenAsync: async () => { mockIos.push.push('registered'); return 'x'; } },
    NotificationsServerRegistrationModule: { getRegistrationInfoAsync: async () => null, getInstallationIdAsync: async () => { mockIos.push.push('id'); return 'x'; }, setRegistrationInfoAsync: async () => { mockIos.push.push('info'); } },
  };
  return { ...real, mockIos, requireNativeModule: (name: string) => modules[name] ?? real.requireNativeModule(name) };
});
// The pretend iPhone itself; made inside the mock, because the package speaks to it while it loads.
const ios = jest.requireMock<{ mockIos: Ios }>('expo').mockIos;

const one = { id: 'piece-2027-02-03-1145-trellis', day: '2027-02-03', at: 1145, title: "Today's piece is ready", body: 'One small piece of Trellis, whenever you have a minute.' };

test('loading it registers for nothing with Apple’s push servers and makes no installation number', async () => {
  await new Promise(r => setTimeout(r, 20));
  expect(ios.push).toEqual([]);
});

test('a notice is one calendar day and time, once, in no fixed time zone, with a sound and no badge', async () => {
  await set(one);
  expect(ios.list.get(one.id)).toEqual({ content: { title: one.title, body: one.body, sound: 'default' }, trigger: { type: 'calendar', repeats: false, year: 2027, month: 2, day: 3, hour: 19, minute: 5 } });
  await expect(pending()).resolves.toEqual([{ id: one.id, day: '2027-02-03', at: 1145 }]);
  await cancel(one.id);
  await expect(pending()).resolves.toEqual([]);
});

test('the list is read from what iOS holds, not from the name', async () => {
  ios.list.set(one.id, { content: {}, trigger: { type: 'calendar', repeats: false, year: 2027, month: 3, day: 9, hour: 0, minute: 7 } });
  ios.list.set('strange', { content: {}, trigger: { type: 'timeInterval', seconds: 9 } });
  expect(await pending()).toEqual([{ id: one.id, day: '2027-03-09', at: 7 }, { id: 'strange', day: expect.any(String), at: 0 }]);
  ios.list.clear();
});

test.each([[0, 'ask'], [1, 'no'], [2, 'yes'], [3, 'yes'], [4, 'yes']])('iOS permission state %i means %s (3 is provisional, 4 ephemeral)', async (status, answer) => {
  ios.status = status;
  await expect(may()).resolves.toBe(answer);
});

test('allowed, but every way to show switched off, is no; one way left is yes', async () => {
  ios.status = 2; ios.alert = false; ios.lock = false; ios.centre = false;
  await expect(may()).resolves.toBe('no');
  ios.lock = true;
  await expect(may()).resolves.toBe('yes');
  ios.alert = null; ios.lock = null; ios.centre = null; // not said
  await expect(may()).resolves.toBe('yes');
});

test('iOS is asked for alerts and sound, never for a badge, and never by looking', async () => {
  ios.asked.length = 0;
  await may();
  expect(ios.asked).toEqual([]);
  await askMay();
  expect(ios.asked).toEqual([{ allowAlert: true, allowSound: true, allowBadge: false }]);
});

test('with the app in front a notice shows nothing at all', async () => {
  ios.handler!({ id: 'n', notification: { request: { content: {}, trigger: null } } });
  await new Promise(r => setTimeout(r, 0));
  expect(ios.handled).toEqual([['n', { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }]]);
});

test('shown notices are cleared, and a tap is heard until no longer wanted', async () => {
  await clearShown();
  expect(ios.cleared).toBe(1);
  const go = jest.fn(), stop = onTap(go);
  const tap = (actionIdentifier: string) => ios.tap?.({ actionIdentifier, notification: { request: { content: {}, trigger: null } } });
  tap('expo.modules.notifications.actions.DEFAULT');
  tap('something.else');
  expect(go).toHaveBeenCalledTimes(1);
  stop();
  tap('expo.modules.notifications.actions.DEFAULT');
  expect(go).toHaveBeenCalledTimes(1);
});

describe('plugins/reminders-travel.js: a reminder keeps its time of day in another time zone', () => {
  const root = join(__dirname, '../../..');
  type Mod = (c: object) => Promise<object>;
  const plugin = jest.requireActual(join(root, 'plugins/reminders-travel.js')) as ((c: object) => { mods: { ios: { dangerous: Mod } } }) & { follow: (s: string) => string; FILE: string };
  const real = () => readFileSync(join(root, 'node_modules/expo-notifications', plugin.FILE), 'utf8');
  const LINES = /^ {4}if calendarTrigger\.timezone != nil \|\| Calendar\.current\.identifier != \.gregorian \{ .*\n {6}dateComponents\.calendar = Calendar\.init\(identifier: \.iso8601\)\n {4}\}\n {4}if let timeZone = calendarTrigger\.timezone \{$/gm;
  test('the installed package takes the change, once, and a second time changes nothing', () => {
    const once = plugin.follow(real());
    expect(once.match(LINES)).toHaveLength(1);
    expect(once.match(/dateComponents\.calendar = /g)).toHaveLength(1); // no other line gives it one
    expect(plugin.follow(once)).toBe(once);
    expect(plugin.follow(real().replace(/\n/g, '\r\n'))).toBe(once);
  });
  test('a package that sets the calendar another way stops the build', () => {
    expect(() => plugin.follow('dateComponents.calendar = Calendar.current\n')).toThrow(/has changed/);
  });
  test('prebuild writes it into the package, which is built from that source', async () => {
    const app = mkdtempSync(join(tmpdir(), 'petalday-'));
    try {
      const pkg = join(app, 'node_modules/expo-notifications'), file = join(pkg, plugin.FILE);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(join(pkg, 'package.json'), '{"name":"expo-notifications","version":"0.0.0"}');
      writeFileSync(file, real());
      await plugin({ name: 'x', slug: 'x' }).mods.ios.dangerous({ modRequest: { projectRoot: app, nextMod: (c: object) => c } });
      expect(readFileSync(file, 'utf8').match(LINES)).toHaveLength(1);
    } finally { rmSync(app, { recursive: true, force: true }); }
    expect(JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')).expo.plugins).toContain('./plugins/reminders-travel');
    // Expo otherwise links the package ready-made, and the change would be in no app.
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).expo.autolinking.ios.buildFromSource).toContain('expo-notifications');
  });
});

describe('no push, anywhere', () => {
  const root = join(__dirname, '../../..');
  test('the app never asks for a push token, a topic or a background task, and reaches the package in one file only', () => {
    const files = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? (f === '__tests__' ? [] : files(p)) : /\.tsx?$/.test(f) ? [p] : []; });
    const all = files(join(root, 'src'));
    expect(all.filter(f => /expo-notifications['"]/.test(readFileSync(f, 'utf8'))).map(f => f.slice(-16))).toEqual(['notify.native.ts']);
    expect(all.filter(f => /PushToken|registerForNotif|TopicAsync|registerTaskAsync|AutoServerRegistration/.test(readFileSync(f, 'utf8')))).toEqual([]);
  });
  test('plugins/no-push.js takes the push right and the push background mode out, stands first, and leaves the rest', async () => {
    type Config = { name: string; slug: string; mods?: { ios: Record<string, (c: object) => Promise<{ modResults: object }>> } };
    const noPush = jest.requireActual(join(root, 'plugins/no-push.js')) as (c: Config) => Config;
    const { ios: mods } = noPush({ name: 'x', slug: 'x' }).mods!;
    const after = async (mod: string, modResults: object) => (await mods[mod]({ modResults, modRequest: { nextMod: (c: object) => c } })).modResults;
    await expect(after('entitlements', { 'aps-environment': 'development', other: 1 })).resolves.toEqual({ other: 1 });
    await expect(after('infoPlist', { UIBackgroundModes: ['remote-notification', 'audio'] })).resolves.toEqual({ UIBackgroundModes: ['audio'] });
    await expect(after('infoPlist', { UIBackgroundModes: ['remote-notification'], A: 1 })).resolves.toEqual({ A: 1 });
    await expect(after('infoPlist', { A: 1 })).resolves.toEqual({ A: 1 });
    const { plugins } = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')).expo;
    expect(plugins[0]).toBe('./plugins/no-push');
    expect(plugins).toContainEqual(['expo-notifications', { enableRemoteNotifications: false }]);
  });
  test('the built app kept between robot runs is made again when a plugin changes', () => {
    for (const f of ['ios-simulator-test.yml', 'ios-upgrade-test.yml']) expect(readFileSync(join(root, '.github/workflows', f), 'utf8')).toMatch(/key: simapp-v1-\$\{\{ hashFiles\('src\/\*\*', 'assets\/\*\*', 'plugins\/\*\*', /);
  });
});
