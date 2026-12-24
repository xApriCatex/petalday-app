import { act, fireEvent, render, screen } from '@testing-library/react-native';
import Settings from '../../app/settings';
import { blank } from '../../lib/model';
import { confirm, notify } from '../confirm';
import { staying } from '../stay';
import { readBackup } from '../../lib/backup';
import { pickText, shareText } from '../../lib/share';
import { getData } from '../../lib/store';

jest.mock('expo-router', () => ({ router: {} }));
jest.mock('../../lib/pro', () => ({ usePro: () => ({ pro: false }) }));
jest.mock('../../lib/share', () => ({ pickText: jest.fn(), shareText: jest.fn() }));
jest.mock('../../lib/backup', () => { const real = jest.requireActual('../../lib/backup'); return { ...real, readBackup: jest.fn(real.readBackup) }; });
jest.mock('../../lib/store', () => ({ getData: jest.fn(), yearUnreadable: () => false, leftOut: () => 2 }));
jest.mock('../reminder', () => { const { Text } = jest.requireActual('react-native'); return { Reminder: () => <Text>the reminder</Text> }; }); // tested in reminder.test.tsx
jest.mock('../confirm', () => ({ confirm: jest.fn(), notify: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getData).mockReturnValue(blank());
  let time = 0;
  jest.spyOn(performance, 'now').mockImplementation(() => time += 500); // separate taps
});
afterEach(() => { jest.restoreAllMocks(); });

test('43hk: stop waiting, try again and ignore the first file', async () => {
  let answer!: (text: string) => void;
  jest.mocked(pickText).mockImplementationOnce(() => new Promise(r => { answer = r; })).mockImplementation(() => new Promise(() => {}));
  await render(<Settings />);
  const start = () => fireEvent.press(screen.getByText('Restore from a backup'));
  await start();
  await fireEvent.press(screen.getByText(/Stop waiting/));
  await start();
  await act(async () => answer('damaged'));
  expect(notify).not.toHaveBeenCalled();
  expect(screen.getByText(/Stop waiting/)).toBeTruthy();
}, 20000);

test('the reminder comes first on the page, above Backup', async () => {
  const page = JSON.stringify((await render(<Settings />)).toJSON());
  expect(page.indexOf('the reminder')).toBeGreaterThan(-1);
  expect(page.indexOf('the reminder')).toBeLessThan(page.indexOf('"Backup"'));
});

test('43hs: a damaged empty year cannot be saved even if the person would agree', async () => {
  jest.mocked(confirm).mockResolvedValue(true);
  await render(<Settings />);
  await fireEvent.press(screen.getByText('Save a backup'));
  expect(shareText).not.toHaveBeenCalled();
  expect(notify).toHaveBeenCalled();
  jest.mocked(getData).mockReturnValue({ ...blank(), pieces: { 'trellis:0': '2026-01-01' } });
  await fireEvent.press(screen.getByText('Save a backup'));
  expect(confirm).toHaveBeenCalledWith(expect.anything(), expect.stringContaining('2 saved items'), expect.anything());
  expect(shareText).toHaveBeenCalledTimes(1);
});

test('while a backup is chosen or "Replace your pictures?" is up, a tapped reminder does not close the page; answered, it does again', async () => {
  let file!: (text: string | null) => void, answer!: (yes: boolean) => void;
  jest.mocked(pickText).mockImplementation(() => new Promise(r => { file = r; }));
  jest.mocked(confirm).mockImplementation(() => new Promise(r => { answer = r; }));
  const view = await render(<Settings />);
  expect(staying()).toBe(false);
  await fireEvent.press(screen.getByText('Restore from a backup'));
  expect(staying()).toBe(true);
  jest.mocked(readBackup).mockReturnValueOnce({ next: blank(), pieces: 3 } as never);
  await act(async () => file('a backup'));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(staying()).toBe(true);
  await act(async () => answer(false));
  expect(staying()).toBe(false);
  await fireEvent.press(screen.getByText('Restore from a backup'));
  await view.unmount(); // gone by the back button: nothing is held any more
  expect(staying()).toBe(false);
});
