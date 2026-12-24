// The reminder as a person meets it: the section on the Settings page in every state, the quiet offer on Today, a tapped
// reminder, and the privacy page. Real store, real plan; only iOS itself is pretend.
import { readFileSync } from 'fs';
import { join } from 'path';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, Linking } from 'react-native';

import Today from '../../app/index';
import Privacy from '../../app/privacy';
import { addDays, dayAndDate, today } from '../../lib/dates';
import { getData, replaceYear, setSetting, useNotices } from '../../lib/store';
import { ratingMoment } from '../ask-rating';
import { Reminder } from '../reminder';
import { useReminderTap } from '../reminder-tap';
import { stay } from '../stay';
import { useBigText } from '../ui';

type Slot = { id: string; day: string; at: number };
const mockPhone = { may: 'ask' as 'yes' | 'no' | 'ask', says: 'yes' as 'yes' | 'no', wait: null as Promise<void> | null, asked: 0, breaks: false, deaf: false, list: [] as Slot[], tap: null as (() => void) | null };
const mockNav: string[] = [];
const mockPath = { now: '/' };
const mockClock = { h24: true };
const mockPro = { status: 'free', tell: new Set<() => void>() };
const mockLeave: { f: void | (() => void) } = { f: undefined };
const disk = { full: false, mem: {} as Record<string, string> };

jest.mock('../../lib/notify', () => ({
  may: async () => { if (mockPhone.breaks) throw new Error('broken'); return mockPhone.may; },
  askMay: async () => { mockPhone.asked++; if (mockPhone.wait) await mockPhone.wait; if (mockPhone.may === 'ask') mockPhone.may = mockPhone.says; return mockPhone.may; },
  pending: async () => [...mockPhone.list],
  set: async (n: Slot) => { if (!mockPhone.deaf) mockPhone.list.push({ id: n.id, day: n.day, at: n.at }); },
  cancel: async (id: string) => { mockPhone.list = mockPhone.list.filter(n => n.id !== id); },
  clearShown: async () => {},
  onTap: (go: () => void) => { mockPhone.tap = go; return () => { mockPhone.tap = null; }; },
}));
jest.mock('expo-router', () => ({
  router: { push: (to: string) => { mockNav.push(`push ${to}`); }, replace: (to: string) => { mockNav.push(`replace ${to}`); }, dismissTo: (to: string) => { mockNav.push(`back to ${to}`); } },
  Redirect: () => null, usePathname: () => mockPath.now, useLocalSearchParams: () => ({}),
  useFocusEffect: (f: () => void | (() => void)) => { jest.requireActual('react').useEffect(() => { mockLeave.f = f(); return mockLeave.f; }, [f]); },
}));
jest.mock('expo-localization', () => ({ getCalendars: () => [{ uses24hourClock: mockClock.h24 }] }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (p: object) => {
  const { View } = jest.requireActual('react-native');
  return <View {...p} />;
} }));
jest.mock('../../lib/store', () => { const real = jest.requireActual('../../lib/store'); return { ...real, useNotices: jest.fn(real.useNotices) }; });
jest.mock('../../lib/db', () => jest.requireActual('../../lib/db.ts'));
jest.mock('../../lib/pro', () => ({
  ...jest.requireActual('../../lib/pro.ts'), isPro: () => mockPro.status === 'owned', proSettled: () => mockPro.status !== 'checking',
  usePro: () => ({ pro: mockPro.status === 'owned' }), onProChange: (l: () => void) => { mockPro.tell.add(l); return () => mockPro.tell.delete(l); },
}));
jest.mock('../ui', () => { const real = jest.requireActual('../ui'); return { ...real, useBigText: jest.fn(() => false) }; });
jest.mock('../painting', () => ({ MOUNT: 10, poster: () => new Promise(() => {}), useLayers: () => ({}), Hung: () => null }));
jest.mock('../ask-rating', () => ({ ratingMoment: jest.fn(async () => {}) }));
jest.mock('../../lib/rate', () => ({ ...jest.requireActual('../../lib/rate'), dropRating: jest.fn() }));

const { startReminders } = jest.requireActual<typeof import('../../lib/reminders')>('../../lib/reminders');
const { dropRating } = jest.requireMock<{ dropRating: jest.Mock }>('../../lib/rate');
const T = '2027-05-10';
const rest = (ms = 50) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const has = (words: string | RegExp) => screen.queryByText(words) !== null;
const flip = async (to: boolean) => { await fireEvent(screen.getByTestId('remind-switch'), 'valueChange', to); await rest(); };
const press = async (label: string) => { await rest(600); await fireEvent.press(screen.getByLabelText(label)); await rest(); };
const isOn = () => screen.getByTestId('remind-switch').props.value as boolean;
const saved = () => JSON.parse(disk.mem['petalday.v1']).settings.remind;
/** `n` pieces of one picture, the last `late` days ago; the reminder as given (a restore keeps this phone's own). */
const seed = async (n: number, late: number, remind?: { on: boolean; at: number }) => {
  const start = addDays(today(), 1 - n - late);
  await act(async () => {
    replaceYear({ started: n ? { trellis: start } : {}, pieces: Object.fromEntries(Array.from({ length: n }, (_, i) => [`trellis:${i}`, addDays(start, i)])), settings: { active: 'trellis', onboarded: true } });
    setSetting('used', n);
    if (remind) setSetting('remind', remind);
  });
  await rest();
};
const ON = { on: true, at: 1140 };
/** Exactly these lines under the switch, of all that can stand there. */
const LINES = [/^Off\. /, /^Next: /, /^Days with no piece/, /^This picture is finished/, /^Your free pieces are used/, /isn't letting Petalday/, /^No piece is due/, /didn't take the reminder/, /couldn't open your year/];
const lines = () => LINES.flatMap(l => screen.queryAllByText(l).map(n => [n.children].flat().join('')));
const REFUSED = "Your iPhone isn't letting Petalday show reminders.";
const SKIPS = "Days with no piece waiting are skipped. If you don't open Petalday for two weeks, the reminders stop until you do.";
const OFF = 'Off. Petalday sends nothing unless you turn this on.';

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2027, 4, 10, 12) });
  Object.assign(mockPhone, { may: 'ask', says: 'yes', wait: null, asked: 0, breaks: false, deaf: false, list: [] });
  mockNav.length = 0; mockPath.now = '/'; mockClock.h24 = true; mockPro.status = 'free';
  disk.full = false; disk.mem = {};
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => { return disk.mem[k] ?? null; }, removeItem: (k: string) => { delete disk.mem[k]; },
    setItem: (k: string, v: string) => { if (disk.full) throw new Error('full'); disk.mem[k] = v; },
  } });
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(Linking, 'openSettings').mockResolvedValue();
  jest.mocked(useBigText).mockReturnValue(false);
  jest.mocked(useNotices).mockImplementation(jest.requireActual<typeof import('../../lib/store')>('../../lib/store').useNotices);
  startReminders();
  await seed(1, 0, { on: false, at: 1140 });
  jest.clearAllMocks();
});
afterEach(async () => { await rest(20_000); jest.useRealTimers(); });

describe('the switch', () => {
  test('off to begin with; on asks iOS, saves 19:00 and says what is really waiting', async () => {
    await render(<Reminder />); await rest();
    expect(isOn()).toBe(false);
    expect(lines()).toEqual([OFF]);
    expect(screen.queryByTestId('remind-time')).toBeNull();
    expect(mockPhone.asked).toBe(0);
    await flip(true);
    expect(mockPhone.asked).toBe(1);
    expect(isOn()).toBe(true);
    expect(saved()).toEqual(ON);
    expect(lines()).toEqual(['Next: tomorrow at 19:00.', SKIPS]);
    expect(screen.getByTestId('remind-time')).toBeTruthy();
    await flip(false);
    expect(saved()).toEqual({ on: false, at: 1140 });
    expect(lines()).toEqual([OFF]);
    expect(mockPhone.list).toEqual([]);
  });
  test('refused: back to off, with the reason and the way to change it; nothing saved as on', async () => {
    mockPhone.says = 'no';
    await render(<Reminder />); await rest();
    await flip(true);
    expect(isOn()).toBe(false);
    expect(saved()).toEqual({ on: false, at: 1140 });
    expect(lines()).toEqual([REFUSED]);
    await press('Open iPhone Settings');
    expect(Linking.openSettings).toHaveBeenCalledTimes(1);
    await flip(true); // refused before: iOS does not ask twice
    expect(mockPhone.asked).toBe(1);
    expect(isOn()).toBe(false);
  });
  test('turned off again while the question stands: it stays off, whatever is answered', async () => {
    let answer!: () => void;
    mockPhone.wait = new Promise(r => { answer = r; });
    await render(<Reminder />); await rest();
    await flip(true);
    expect(isOn()).toBe(true);
    expect(lines()).toEqual([]); // nothing is claimed while iOS is asking
    await flip(false);
    answer(); await rest();
    expect(isOn()).toBe(false);
    expect(saved()).toEqual({ on: false, at: 1140 });
    expect(mockPhone.list).toEqual([]);
  });
  test('iOS cannot be asked, or the phone is full: said once, and the switch is off', async () => {
    mockPhone.breaks = true;
    await render(<Reminder />); await rest();
    await flip(true);
    expect(isOn()).toBe(false);
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    mockPhone.breaks = false; disk.full = true;
    await flip(true);
    expect(isOn()).toBe(false);
    expect(Alert.alert).toHaveBeenCalledTimes(2);
    expect(mockPhone.list).toEqual([]);
  });
});

describe('the time', () => {
  const pick = async (h: number, m: number) => { await fireEvent(screen.getByTestId('remind-time'), 'valueChange', {}, new Date(2001, 0, 15, h, m)); await rest(); };
  const shown = () => { const v = screen.getByTestId('remind-time').props.value as Date; return [v.getHours(), v.getMinutes()]; };
  test('Apple’s compact picker shows the saved time; a new one is saved and set', async () => {
    mockPhone.may = 'yes'; await seed(1, 1, ON);
    await render(<Reminder />); await rest();
    expect(screen.getByTestId('remind-time').props).toMatchObject({ mode: 'time', display: 'compact' });
    expect(shown()).toEqual([19, 0]);
    expect(lines()[0]).toBe('Next: today at 19:00.');
    await pick(8, 5);
    expect(saved()).toEqual({ on: true, at: 485 });
    expect(lines()[0]).toBe('Next: tomorrow at 08:05.'); // past today
    expect(mockPhone.list).toHaveLength(13);
  });
  test('a time that could not be saved: said, and the old one stands', async () => {
    mockPhone.may = 'yes'; await seed(1, 1, ON);
    await render(<Reminder />); await rest();
    disk.full = true;
    await pick(8, 5);
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(shown()).toEqual([19, 0]);
    expect(lines()[0]).toBe('Next: today at 19:00.');
  });
  test('in this phone’s own clock style', async () => {
    mockPhone.may = 'yes'; mockClock.h24 = false; await seed(1, 1, ON);
    await render(<Reminder />); await rest();
    expect(lines()[0]).toMatch(/^Next: today at 7:00\s?pm\.$/i);
  });
  test('today at 19:00 does not stay up after 19:00', async () => {
    mockPhone.may = 'yes'; await seed(1, 1, ON);
    jest.setSystemTime(new Date(2027, 4, 10, 18, 59, 50));
    await render(<Reminder />); await rest();
    expect(lines()[0]).toBe('Next: today at 19:00.');
    await rest(16_000);
    expect(lines()[0]).toBe('Next: tomorrow at 19:00.');
  });
});

describe('the one line of truth', () => {
  test('a day further off by its weekday and date', async () => {
    mockPhone.may = 'yes'; await seed(1, 1, ON);
    mockPhone.list = [{ id: 'x', day: addDays(T, 5), at: 1140 }];
    await render(<Reminder />);
    const { remindState } = jest.requireActual<typeof import('../../lib/remind-words')>('../../lib/remind-words');
    const { lines: said } = remindState({ d: getData(), pro: false, proKnown: true, unread: false, refused: false, may: 'yes', waiting: mockPhone.list, failed: false, now: new Date(), h24: true });
    expect(said[0]).toBe(`Next: ${dayAndDate(addDays(T, 5))} at 19:00.`);
    expect(said[0]).toMatch(/Saturday/);
  });
  test('finished; free pieces used; and never a word of Pro', async () => {
    mockPhone.may = 'yes'; await seed(14, 1, ON);
    const view = await render(<Reminder />); await rest();
    expect(lines()).toEqual(['Your free pieces are used, so no reminder is set.']);
    expect(JSON.stringify(view.toJSON())).not.toContain('Pro');
    await seed(365, 0); await rest();
    expect(lines()).toEqual(['This picture is finished, so there is nothing to remind you of.']);
    expect(mockPhone.list).toEqual([]);
  });
  test('taken away in the iPhone’s Settings: the switch stays on, and the way back is there', async () => {
    mockPhone.may = 'no'; await seed(1, 1, ON);
    await render(<Reminder />); await rest();
    expect(isOn()).toBe(true);
    expect(lines()).toEqual([REFUSED]);
    expect(screen.getByLabelText('Open iPhone Settings')).toBeTruthy();
    expect(screen.queryByLabelText('Allow reminders')).toBeNull();
  });
  test('a new phone that was never asked: asked only by the button', async () => {
    await seed(1, 1, ON);
    await render(<Reminder />); await rest();
    expect(lines()).toEqual([REFUSED]);
    expect(screen.queryByLabelText('Open iPhone Settings')).toBeNull();
    expect(mockPhone.asked).toBe(0);
    await press('Allow reminders');
    expect(mockPhone.asked).toBe(1);
    expect(lines()).toEqual(['Next: today at 19:00.', SKIPS]);
  });
  test('and if it is refused there, only the iPhone’s Settings are left', async () => {
    mockPhone.says = 'no'; await seed(1, 1, ON);
    await render(<Reminder />); await rest();
    await press('Allow reminders');
    expect(isOn()).toBe(true);
    expect(screen.getByLabelText('Open iPhone Settings')).toBeTruthy();
  });
  test('iOS kept nothing: not claimed as set, and Try again sets it', async () => {
    mockPhone.may = 'yes'; mockPhone.deaf = true; await seed(1, 1, ON);
    await render(<Reminder />); await rest(3000);
    expect(lines()).toEqual(["Your iPhone didn't take the reminder just now."]);
    mockPhone.deaf = false;
    await press('Try again');
    expect(lines()).toEqual(['Next: today at 19:00.', SKIPS]);
  });
  test('a year that could not be read: said so, and the switch cannot be moved', async () => {
    mockPhone.may = 'yes'; await seed(1, 1, ON);
    jest.mocked(useNotices).mockReturnValue({ readFailed: true, flash: null, problem: 0 });
    await render(<Reminder />); await rest();
    expect(lines()).toEqual(["Petalday couldn't open your year, so it can't show your reminder. Nothing about it was changed."]);
    expect(screen.getByTestId('remind-switch').props.disabled).toBe(true);
    expect(screen.queryByTestId('remind-time')).toBeNull();
  });
});

describe('the quiet offer on Today', () => {
  const offered = () => screen.queryByLabelText('Set a daily reminder') !== null;
  /** As on a phone that never touched the setting. */
  const untouch = () => act(async () => { delete getData().settings.remind; setSetting('rateAsked', -1); setSetting('rateAsked', 0); });
  const untouched = async (n: number, late = 0) => {
    await seed(n, late);
    await untouch();
  };
  test('there once the day is done; it opens Settings, turns nothing on, asks nothing, and never comes back', async () => {
    await untouched(1);
    await render(<Today />); await rest();
    expect(offered()).toBe(true);
    expect(screen.queryByLabelText('Colour a piece')).toBeNull();
    await press('Set a daily reminder');
    expect(mockNav).toEqual(['push /settings']);
    expect(saved()).toEqual({ on: false, at: 1140 });
    expect(offered()).toBe(false);
    expect(mockPhone.asked).toBe(0);
    expect(mockPhone.list).toEqual([]);
  });
  test('not while a piece is waiting, not once finished, not with the free pieces used, not once touched', async () => {
    await untouched(1, 1);
    await render(<Today />); await rest();
    expect(offered()).toBe(false);
    expect(screen.getByLabelText('Colour a piece')).toBeTruthy();
    await untouched(14); expect(offered()).toBe(false);
    await untouched(365); expect(offered()).toBe(false);
    await seed(1, 0, { on: false, at: 600 }); expect(offered()).toBe(false);
    await untouched(2); expect(offered()).toBe(true);
  });
  test('with Pro also after the fourteenth', async () => {
    mockPro.status = 'owned';
    await untouched(14);
    await render(<Today />); await rest();
    expect(offered()).toBe(true);
    await untouched(365);
    expect(screen.getByText('Finished')).toBeTruthy();
    expect(offered()).toBe(false);
  });
  test('not while days are still to come: that notice stands there', async () => {
    await untouched(1);
    const d = getData();
    await act(async () => { replaceYear({ ...d, started: { trellis: addDays(T, 40) }, pieces: { 'trellis:0': addDays(T, 40) } }); });
    await untouch();
    await render(<Today />); await rest();
    expect(screen.getByLabelText('Move them back')).toBeTruthy();
    expect(offered()).toBe(false);
  });
  test('a phone too full to note it says so and stays', async () => {
    await untouched(1);
    await render(<Today />); await rest();
    disk.full = true;
    await press('Set a daily reminder');
    expect(mockNav).toEqual([]);
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(offered()).toBe(true);
  });
  test('it sets off no rating request, and leaving for Settings drops one that was due', async () => {
    await untouched(2);
    const view = await render(<Today />); await rest();
    expect(ratingMoment).toHaveBeenCalledTimes(1); // the page coming to the front, as always
    dropRating.mockClear();
    await press('Set a daily reminder');
    expect(ratingMoment).toHaveBeenCalledTimes(1);
    await view.unmount(); // the page loses the front
    expect(dropRating).toHaveBeenCalled();
  });
});

describe('a tapped reminder', () => {
  const Root = () => { useReminderTap(); return null; };
  test.each([['/settings', true], ['/look', true], ['/pictures', true], ['/privacy', true], ['/pro', true], ['/colour', true], ['/', false], ['/welcome', false]])('on %s goes to Today: %s', async (path, moves) => {
    mockPath.now = path;
    await render(<Root />);
    await act(async () => mockPhone.tap!());
    expect(mockNav).toEqual(moves ? ['back to /'] : []);
  });
  test('it goes by the page that is open now', async () => {
    mockPath.now = '/settings';
    const view = await render(<Root />);
    mockPath.now = '/welcome';
    await view.rerender(<Root />);
    await act(async () => mockPhone.tap!());
    expect(mockNav).toEqual([]);
    await view.unmount();
    expect(mockPhone.tap).toBeNull();
  });
  test('nobody is pulled off something half done, and it counts each one', async () => {
    mockPath.now = '/settings';
    await render(<Root />);
    const [a, b] = [stay(), stay()];
    a(); a(); // letting go twice is letting go once
    await act(async () => mockPhone.tap!());
    expect(mockNav).toEqual([]);
    b();
    await act(async () => mockPhone.tap!());
    expect(mockNav).toEqual(['back to /']);
  });
});

test('the root layout starts the reminders and listens for a tapped one', () => {
  const layout = readFileSync(join(__dirname, '../../app/_layout.tsx'), 'utf8');
  expect(layout).toMatch(/^ {2}useReminderTap\(\);$/m);
  expect(layout).toMatch(/useEffect\(\(\) => \{[^}]*startReminders\(\);[^}]*\}, \[\]\)/);
});

test('the privacy page says exactly what the reminder does', async () => {
  await render(<Privacy />);
  expect(has("Petalday asks for one permission, and only if you turn on the daily reminder: to show notifications. The reminder is set on this phone, by the phone; nothing about it is sent to us or to any server. Turn it off in Petalday's Settings or in your iPhone's Settings. Petalday asks for no location and no photos. Restoring uses the phone's own file picker, which shows Petalday only the file you choose.")).toBe(true);
  expect(has(/your settings \(the time of the daily reminder too\) are saved in Petalday's own storage/)).toBe(true);
});
