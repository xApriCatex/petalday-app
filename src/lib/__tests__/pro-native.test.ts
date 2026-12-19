// The purchase on the phone, with a pretend App Store, keychain and file store (from Cratebox's own test).
const SKU_ = 'petalday.pro';
const mockFiles = new Map<string, string>();
const mockKeychain = { value: null as string | null, refuseWrites: false, refuseReads: false, hold: null as null | Promise<void>, readHold: null as null | Promise<void> };
const mockFileRefuse = { on: false };
const mockMoveRefuse = { on: false };
const mockTextHang = new Set<string>();
const mockIap = {
  ErrorCode: { DeferredPayment: 'deferred', Pending: 'pending', UserCancelled: 'cancelled' },
  initConnection: jest.fn(async () => true),
  getAvailablePurchases: jest.fn(async (): Promise<unknown[]> => []),
  finishTransaction: jest.fn(async () => undefined),
  purchaseUpdatedListener: jest.fn(() => ({ remove() {} })),
  purchaseErrorListener: jest.fn(() => ({ remove() {} })),
  fetchProducts: jest.fn(async (): Promise<unknown[]> => []),
  restorePurchases: jest.fn(async () => undefined),
  requestPurchase: jest.fn(async () => undefined),
};
jest.mock('expo-iap', () => mockIap);
jest.mock('react-native', () => ({ AppState: { addEventListener: jest.fn(), currentState: 'active' } }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async () => { if (mockKeychain.readHold) await mockKeychain.readHold; if (mockKeychain.refuseReads) throw new Error('keychain locked'); return mockKeychain.value; },
  setItemAsync: async (_k: string, v: string) => {
    if (mockKeychain.refuseWrites) throw new Error('keychain refused');
    const h = mockKeychain.hold;
    mockKeychain.hold = null;
    if (h) await h;
    mockKeychain.value = v;
  },
}));
jest.mock('expo-file-system', () => {
  class File {
    path: string;
    constructor(dir: { path: string } | string, name?: string) { this.path = typeof dir === 'string' ? dir : `${dir.path}/${name}`; }
    get exists() { return mockFiles.has(this.path); }
    create() { mockFiles.set(this.path, ''); }
    delete() { mockFiles.delete(this.path); }
    async write(s: string) { if (mockFileRefuse.on) throw new Error('disk refused'); mockFiles.set(this.path, s); }
    textSync() { return mockFiles.get(this.path) ?? ''; }
    async text() { if (mockTextHang.has(this.path)) return new Promise<string>(() => {}); return mockFiles.get(this.path) ?? ''; }
    async move(to: File, options?: { overwrite?: boolean }) {
      if (options?.overwrite) mockFiles.delete(to.path);
      if (mockMoveRefuse.on) throw new Error('move refused');
      mockFiles.set(to.path, mockFiles.get(this.path)!);
      mockFiles.delete(this.path);
      this.path = to.path;
    }
    get name() { return this.path.split('/').pop()!; }
  }
  class Directory { path = 'support'; exists = true; create() {} list() { return [...mockFiles.keys()].map(p => new File(p)); } }
  return { File, Directory };
});
jest.mock('../paths.native', () => {
  const { Directory } = jest.requireMock('expo-file-system');
  return { support: () => new Directory() };
});
// The offline launch schedules a retry a minute later; the tests end long before it, so it is not kept running (set
// again before each test: every spy is put back after each one, rule 43fj).
const realSetTimeout = global.setTimeout;
beforeEach(() => {
  jest.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) =>
    ((ms ?? 0) >= 60_000 ? 0 : realSetTimeout(fn, ms))) as unknown as typeof setTimeout);
});

type Pro = typeof import('../pro.native');
const load = (): Pro => { let m!: Pro; jest.isolateModules(() => { m = require('../pro.native'); }); return m; }; // eslint-disable-line @typescript-eslint/no-require-imports -- a fresh copy per launch
const owned = [{ productId: SKU_, purchaseState: 'purchased' }];
const settle = () => new Promise(r => realSetTimeout(r, 1300)); // the keychain's own retries wait up to ~0.9 s
beforeEach(() => {
  mockFiles.clear();
  Object.assign(mockKeychain, { value: null, refuseWrites: false, refuseReads: false, hold: null, readHold: null });
  mockFileRefuse.on = false; mockMoveRefuse.on = false;
  mockIap.initConnection.mockImplementation(async () => true);
  mockIap.getAvailablePurchases.mockImplementation(async () => []);
  mockIap.finishTransaction.mockClear().mockImplementation(async () => undefined);
  mockIap.requestPurchase.mockClear().mockImplementation(async () => undefined);
  mockIap.restorePurchases.mockImplementation(async () => undefined);
  mockIap.purchaseUpdatedListener.mockClear().mockImplementation(() => ({ remove() {} }));
  mockIap.purchaseErrorListener.mockImplementation(() => ({ remove() {} }));
  mockIap.fetchProducts.mockImplementation(async () => [{ id: SKU_, displayPrice: '$4.99' }]);
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
const reported = () => (mockIap.purchaseUpdatedListener.mock.calls as unknown as [(p: unknown) => Promise<void>][])[0][0];

test('a purchase is finished with Apple only once Pro is saved on the phone (43bq)', async () => {
  const p = load();
  await p.startPro();
  mockKeychain.refuseWrites = true; mockFileRefuse.on = true;
  await reported()(owned[0]);
  expect(p.isPro()).toBe(true);
  expect(mockIap.finishTransaction).not.toHaveBeenCalled();
  mockKeychain.refuseWrites = false; mockFileRefuse.on = false;
  mockIap.getAvailablePurchases.mockImplementation(async () => owned);
  await p.refresh();
  await settle();
  expect(mockIap.finishTransaction).toHaveBeenCalledTimes(1);
});

test('a bought Pro is on at an offline start, and a refund turns it off for good', async () => {
  mockIap.getAvailablePurchases.mockImplementation(async () => owned);
  const a = load();
  await a.startPro(); await settle();
  mockIap.initConnection.mockImplementation(async () => false);
  const b = load();
  await b.startPro();
  expect(b.isPro()).toBe(true);
  mockIap.initConnection.mockImplementation(async () => true);
  mockIap.getAvailablePurchases.mockImplementation(async () => []);
  const c = load();
  await c.startPro(); await settle();
  expect(c.isPro()).toBe(false);
  mockIap.initConnection.mockImplementation(async () => false);
  const d = load();
  await d.startPro();
  expect(d.isPro()).toBe(false);
});

test('a paid copy that was unreadable at launch is not undone by the same check that first reads it (43gm)', async () => {
  mockKeychain.value = '1 5'; mockKeychain.refuseReads = true;
  const p = load();
  await p.startPro();
  expect(p.isPro()).toBe(false);
  mockKeychain.refuseReads = false;
  await p.refresh();
  expect(p.isPro()).toBe(true);
  await p.refresh(); await settle();
  expect(p.isPro()).toBe(false); // Apple said "not owned" twice: a refund
});

test('no price, no purchase (43bj): a failed price check clears the old price and Buy opens nothing', async () => {
  const p = load();
  await p.startPro();
  expect(p._state().price).toBe('$4.99');
  mockIap.fetchProducts.mockImplementation(async () => { throw new Error('offline'); });
  await p.loadPrice();
  expect(p._state()).toMatchObject({ price: null, product: 'failed' });
  await p.buy();
  expect(mockIap.requestPurchase).not.toHaveBeenCalled();
  mockIap.fetchProducts.mockImplementation(async () => [{ id: SKU_, displayPrice: '$5.99' }]);
  await p.loadPrice();
  await p.buy();
  expect(mockIap.requestPurchase).toHaveBeenCalledTimes(1);
});

test('an Ask to Buy wait outlives every check until it is approved, or Restore finds nothing', async () => {
  const p = load();
  await p.startPro();
  await reported()({ ...owned[0], purchaseState: 'pending' });
  expect(p._state().status).toBe('waiting');
  await p.refresh(); await p.refresh(); // Apple's sheet closing, then coming back to the app: "not owned" both times
  expect(p._state()).toMatchObject({ status: 'waiting', error: expect.stringContaining('Waiting for approval') });
  await p.buy();
  expect(mockIap.requestPurchase).not.toHaveBeenCalled();
  expect(await p.restore()).toBe('none'); // declined: Buy works again
  expect(p._state().status).toBe('free');
  await p.buy();
  expect(mockIap.requestPurchase).toHaveBeenCalledTimes(1);
  await reported()({ ...owned[0], purchaseState: 'pending' });
  mockIap.getAvailablePurchases.mockImplementation(async () => owned);
  await p.refresh(); await settle();
  expect(p.isPro()).toBe(true);
});
