// The app comes back in another time zone: its JavaScript starts afresh, once, and never under something half done.
/* eslint-disable @typescript-eslint/no-require-imports -- a fresh start of the app per test, which only require() inside isolateModules gives */
import { readFileSync } from 'fs';
import { join } from 'path';

const mockZone = { is: 'Europe/London' };
const mockReload = jest.fn();
jest.mock('../../lib/zone', () => ({ zone: () => mockZone.is }));
jest.mock('expo', () => ({ ...jest.requireActual('expo'), reloadAppAsync: (why: string) => mockReload(why) }));

let toApp: ((s: string) => void)[];
function open() {
  let stay!: typeof import('../stay').stay;
  toApp = [];
  jest.isolateModules(() => {
    const RN = require('react-native');
    jest.spyOn(RN.AppState, 'addEventListener').mockImplementation((...a: unknown[]) => { toApp.push(a[1] as (s: string) => void); return { remove() {} }; });
    stay = require('../stay').stay;
    require('../zone-watch').watchZone();
  });
  return stay;
}
const back = async (ms = 5000) => { toApp.forEach(f => f('active')); await jest.advanceTimersByTimeAsync(ms); };
beforeEach(() => { jest.useFakeTimers(); mockZone.is = 'Europe/London'; mockReload.mockReset().mockResolvedValue(undefined); jest.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { jest.useRealTimers(); });

test('the same time zone: nothing; another one: once', async () => {
  open();
  await back(); await back();
  expect(mockReload).not.toHaveBeenCalled();
  mockZone.is = 'America/New_York';
  toApp.forEach(f => f('background')); await jest.advanceTimersByTimeAsync(5000);
  expect(mockReload).not.toHaveBeenCalled(); // only on the way back
  await back(); await back();
  expect(mockReload).toHaveBeenCalledTimes(1);
});
test('iOS tells of it a moment after the app is back', async () => {
  open();
  await back(200);
  mockZone.is = 'Asia/Tokyo';
  await jest.advanceTimersByTimeAsync(5000);
  expect(mockReload).toHaveBeenCalledTimes(1);
});
test('a piece under way or a question on the screen is left alone until the next return', async () => {
  const done = open()();
  mockZone.is = 'Asia/Tokyo';
  await back();
  expect(mockReload).not.toHaveBeenCalled();
  done(); await back();
  expect(mockReload).toHaveBeenCalledTimes(1);
});
test('a phone that does not say where it is, at the start or later, is left alone', async () => {
  mockZone.is = ''; open();
  mockZone.is = 'Asia/Tokyo'; await back();
  open(); mockZone.is = ''; await back();
  expect(mockReload).not.toHaveBeenCalled();
});
test('it failed: logged, and tried again', async () => {
  mockReload.mockRejectedValue(new Error('no'));
  open(); mockZone.is = 'Asia/Tokyo';
  await back(1000);
  expect(console.warn).toHaveBeenCalledTimes(1);
  await back();
  expect(mockReload.mock.calls.length).toBeGreaterThan(1);
});
test('the root layout starts it', () => {
  expect(readFileSync(join(__dirname, '../../app/_layout.tsx'), 'utf8')).toMatch(/useEffect\(\(\) => \{[^}]*watchZone\(\);[^}]*\}, \[\]\)/);
});
