// Sharing a file: the button is freed as the sheet goes up, and the file stays until the sheet has closed.
import { pickText, shareBytes, shareText } from '../share.native';

const mockLog: string[] = [];
const mockSheet = { close: () => {} };
jest.mock('expo-document-picker', () => ({ getDocumentAsync: async () => ({ canceled: false, assets: [{ uri: 'file:///copy' }] }) }));
jest.mock('expo-sharing', () => ({ shareAsync: () => { mockLog.push('sheet'); return new Promise<void>(r => { mockSheet.close = r; }); } }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  Directory: class { exists = true; create() {} delete() { mockLog.push('deleted'); } },
  File: class {
    exists = true;
    delete() { mockLog.push('deleted'); }
    textSync() { mockLog.push('read'); return 'copy'; }
    uri = 'file:///x'; create() {} async write() { mockLog.push('written'); } },
}));
const tick = () => new Promise(r => setTimeout(r, 5));
beforeEach(() => { mockLog.length = 0; });

test.each([
  ['a backup', (free: () => void) => shareText('x', 'a.json', 'application/json', undefined, undefined, free)],
  ['a PDF', (free: () => void) => shareBytes(new Uint8Array([1]), 'a.pdf', 'application/pdf', 'com.adobe.pdf', free)],
])('%s: written, button freed, sheet, and deleted only once the sheet closes', async (_, share) => {
  const done = share(() => mockLog.push('freed'));
  await tick();
  expect(mockLog).toEqual(['written', 'freed', 'sheet']);
  mockSheet.close();
  await done;
  expect(mockLog).toEqual(['written', 'freed', 'sheet', 'deleted']);
});

test('one refused at the last moment opens no sheet, frees nothing early and leaves no file', async () => {
  await expect(shareText('x', 'a.json', 'application/json', () => false, 'Refused.', () => mockLog.push('freed'))).rejects.toThrow('Refused.');
  expect(mockLog).toEqual(['written', 'deleted']);
});

test('43hk: a late picker copy is deleted without opening it', async () => {
  await expect(pickText(() => false)).resolves.toBeNull();
  expect(mockLog).toEqual(['deleted']);
});
