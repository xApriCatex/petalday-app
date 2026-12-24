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
  getAvailablePurchases: jest.fn(async (_options: { onlyIncludeActiveItemsIOS: boolean }): Promise<unknown[]> => []),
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

test('43bu: a keychain that cannot be read is never written over, and the copy on file still gives Pro', async () => {
  mockIap.getAvailablePurchases.mockImplementation(async () => owned);
  const a = load();
  await a.startPro(); await settle();
  const key = mockKeychain.value;
  expect(key).toMatch(/^1 /);
  mockIap.initConnection.mockImplementation(async () => false);
  mockKeychain.refuseReads = true;
  mockKeychain.value = '1 99999999999999'; // newer than the file: what must survive
  const b = load();
  await b.startPro(); await settle();
  expect(b.isPro()).toBe(true);
  expect(mockKeychain.value).toBe('1 99999999999999');
});

test('neither the saved copies nor Apple could say: free to look at, but not known; known again once either answers', async () => {
  mockKeychain.refuseReads = true;
  mockIap.initConnection.mockImplementation(async () => false);
  const a = load();
  expect(a.proSettled()).toBe(false);
  await a.startPro(); await settle();
  expect(a.isPro()).toBe(false);
  expect(a.proSettled()).toBe(false);
  mockIap.initConnection.mockImplementation(async () => true);
  await a.refresh(); await settle();
  expect(a.proSettled()).toBe(true); // Apple says: not bought
  expect(a.isPro()).toBe(false);
});

test('offline with a phone that never had Pro: known to be free', async () => {
  mockIap.initConnection.mockImplementation(async () => false);
  const a = load();
  await a.startPro(); await settle();
  expect(a.proSettled()).toBe(true);
});

test('43bu: a refund waiting in a keychain that could not be read at launch locks Pro at the next check, offline too', async () => {
  mockIap.getAvailablePurchases.mockImplementation(async () => owned);
  const a = load();
  await a.startPro(); await settle();
  mockIap.initConnection.mockImplementation(async () => false);
  mockKeychain.refuseReads = true;
  mockKeychain.value = '0 99999999999999';
  const b = load();
  await b.startPro(); await settle();
  expect(b.isPro()).toBe(true); // nothing says otherwise yet
  mockKeychain.refuseReads = false;
  await b.refresh();
  expect(b.isPro()).toBe(false);
});

test('43bu: a refund Apple told us about stands when saving it failed and the phone then goes offline', async () => {
  mockIap.getAvailablePurchases.mockImplementation(async () => owned);
  const a = load();
  await a.startPro(); await settle(); // both copies say Pro
  mockKeychain.refuseReads = true; mockKeychain.refuseWrites = true; mockFileRefuse.on = true;
  mockIap.getAvailablePurchases.mockImplementation(async () => []);
  const b = load();
  await b.startPro(); await settle();
  await b.refresh(); await settle();
  expect(b.isPro()).toBe(false);
  mockIap.initConnection.mockImplementation(async () => false);
  mockIap.getAvailablePurchases.mockImplementation(async () => { throw new Error('offline'); });
  await b.refresh(); await settle();
  expect(b.isPro()).toBe(false);
  mockKeychain.refuseReads = false;
  await b.refresh(); await settle();
  expect(b.isPro()).toBe(false);
}, 20_000);

test('43bu: what Apple says now beats an old "no" found later in the keychain, whatever its date', async () => {
  mockKeychain.refuseReads = true;
  mockKeychain.value = '0 99999999999999';
  mockFileRefuse.on = true; // nothing on file, so the keychain alone remembers
  mockKeychain.refuseWrites = true;
  mockIap.getAvailablePurchases.mockImplementation(async () => owned);
  const a = load();
  await a.startPro(); await settle();
  expect(a.isPro()).toBe(true);
  mockKeychain.refuseReads = false; mockKeychain.refuseWrites = false; mockFileRefuse.on = false;
  await a.refresh(); await settle();
  expect(a.isPro()).toBe(true);
  mockIap.initConnection.mockImplementation(async () => false);
  const b = load();
  await b.startPro();
  expect(b.isPro()).toBe(true);
});

test('43ch: "the App Store cannot be reached" goes once a price arrives', async () => {
  const p = load();
  await p.startPro();
  expect(p._state().price).toBe('$4.99');
  mockIap.requestPurchase.mockImplementation(async () => { throw Object.assign(new Error(''), { code: 'network-error' }); });
  await p.buy();
  expect(p._state().error).toMatch(/App Store/);
  await p.loadPrice();
  expect(p._state()).toMatchObject({ price: '$4.99', product: 'ready', error: null });
});

const bought = { ...owned[0], id: 'one' };
const refunded = { ...bought, revocationDateIOS: 1 };

test('43hu: a late notice unlocks immediately, then history can take it back', async () => {
  const p = load();
  await p.startPro();
  mockIap.getAvailablePurchases.mockImplementation(async o => o.onlyIncludeActiveItemsIOS ? [] : [refunded]);
  const notice = reported()(bought);
  expect(p.isPro()).toBe(true);
  await notice;
  expect(p.isPro()).toBe(false);
  expect(mockKeychain.value).toMatch(/^0 /);
});

test('43hu: a slow list, unrelated refund and failed history keep access until a matching refund', async () => {
  const p = load();
  await p.startPro();
  await reported()(bought);
  await p.refresh();
  expect(p.isPro()).toBe(true);
  mockIap.getAvailablePurchases.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('offline'));
  await p.refresh();
  expect(p.isPro()).toBe(true);
  let history = [{ ...refunded, id: 'old' }];
  mockIap.getAvailablePurchases.mockImplementation(async o => o.onlyIncludeActiveItemsIOS ? [] : history);
  await p.refresh();
  expect(p.isPro()).toBe(true);
  history = [refunded];
  await p.refresh();
  expect(p.isPro()).toBe(false);
});

test('43hu: only a synced Restore can clear a missing purchase, and a live refund ends protection', async () => {
  const p = load();
  await p.startPro();
  await reported()(bought);
  mockIap.restorePurchases.mockRejectedValueOnce(new Error('offline'));
  expect(await p.restore()).toBe('restored');
  expect(await p.restore()).toBe('none');
  expect(p.isPro()).toBe(false);
  await reported()(bought);
  await reported()(refunded);
  await p.refresh();
  expect(p.isPro()).toBe(false);
});

test('43hu: old history cannot undo a second purchase or free Restore', async () => {
  const p = load();
  await p.startPro();
  let answer!: (v: unknown[]) => void;
  mockIap.getAvailablePurchases.mockImplementationOnce(() => new Promise(r => { answer = r; }));
  const first = reported()(bought);
  let sync!: () => void;
  mockIap.restorePurchases.mockImplementationOnce(() => new Promise<undefined>(r => { sync = () => r(undefined); }));
  const restore = p.restore();
  await reported()({ ...bought, id: 'two' });
  expect(p._state().busy).toBe(true);
  answer([refunded]);
  await first;
  expect(p.isPro()).toBe(true);
  sync();
  await restore;
  expect(p.isPro()).toBe(true);
});

describe('43fc, 43fd: App Store calls that never answer, or answer late', () => {
  beforeEach(() => { jest.restoreAllMocks(); jest.spyOn(console, 'warn').mockImplementation(() => {}); jest.useFakeTimers(); });
  afterEach(() => jest.useRealTimers());
  const wait = (ms: number) => jest.advanceTimersByTimeAsync(ms);

  test('43hm: an unlabelled error after a timed-out request settled cannot free the next Buy', async () => {
    const p = load();
    void p.startPro(); await wait(3000);
    await p.buy(); await wait(p.BUY_MS);
    await p.buy();
    (mockIap.purchaseErrorListener.mock.calls as unknown as [(e: Error) => void][]).at(-1)![0](new Error('late'));
    expect(p._state()).toMatchObject({ busy: true, error: null });
  });

  test('a purchase that never answers frees the buttons, and still counts when it lands later', async () => {
    const p = load();
    void p.startPro(); await wait(3000);
    mockIap.requestPurchase.mockImplementation(() => new Promise(() => {}));
    void p.buy(); await wait(3000);
    expect(p._state().busy).toBe(true);
    await wait(p.BUY_MS);
    expect(p._state().busy).toBe(false);
    expect(p.isPro()).toBe(false);
    void reported()(owned[0]); await wait(3000);
    expect(p.isPro()).toBe(true);
  });

  test('the late failure of a purchase given up on does not end the one started after it', async () => {
    const p = load();
    void p.startPro(); await wait(3000);
    let fail!: (e: Error) => void;
    mockIap.requestPurchase.mockImplementationOnce(() => new Promise((_, no) => { fail = no; }));
    void p.buy(); await wait(3000 + p.BUY_MS);
    expect(p._state().busy).toBe(false);
    mockIap.requestPurchase.mockImplementationOnce(() => new Promise(() => {}));
    void p.buy(); await wait(3000);
    expect(mockIap.requestPurchase).toHaveBeenCalledTimes(2);
    const late = Object.assign(new Error('late'), { code: 'network' });
    (mockIap.purchaseErrorListener.mock.calls as unknown as [(e: Error) => void][]).at(-1)![0](late);
    fail(late); await wait(100);
    (mockIap.purchaseErrorListener.mock.calls as unknown as [(e: Error) => void][]).at(-1)![0](late);
    expect(p._state()).toMatchObject({ busy: true, error: null });
  });

  test('the late failure of a purchase given up on does not free the buttons of a Restore', async () => {
    const p = load();
    void p.startPro(); await wait(3000);
    let fail!: (e: Error) => void;
    mockIap.requestPurchase.mockImplementationOnce(() => new Promise((_, no) => { fail = no; }));
    void p.buy(); await wait(3000 + p.BUY_MS);
    mockIap.restorePurchases.mockImplementation(() => new Promise(() => {}));
    void p.restore(); await wait(1000);
    expect(p._state().busy).toBe(true);
    const late = Object.assign(new Error('late'), { code: 'network' });
    (mockIap.purchaseErrorListener.mock.calls as unknown as [(e: Error) => void][]).at(-1)![0](late);
    fail(late); await wait(100);
    expect(p._state()).toMatchObject({ busy: true, error: null });
  });

  test('a purchase whose error was reported before Restore began does not free the buttons of that Restore', async () => {
    const p = load();
    void p.startPro(); await wait(3000);
    let fail!: (e: Error) => void;
    mockIap.requestPurchase.mockImplementationOnce(() => new Promise((_, no) => { fail = no; }));
    void p.buy(); await wait(1000);
    const err = Object.assign(new Error('failed'), { code: 'network' });
    (mockIap.purchaseErrorListener.mock.calls as unknown as [(e: Error) => void][]).at(-1)![0](err);
    expect(p._state().busy).toBe(false);
    mockIap.restorePurchases.mockImplementationOnce(() => new Promise(() => {}));
    void p.restore(); await wait(100);
    fail(err); await wait(100);
    expect(p._state()).toMatchObject({ busy: true, error: null });
  });

  test('an Ask to Buy wait that begins during a Restore keeps that Restore busy, and outlives it', async () => {
    const p = load();
    void p.startPro(); await wait(3000);
    let synced!: () => void;
    mockIap.restorePurchases.mockImplementationOnce(() => new Promise(r => { synced = () => r(undefined); }));
    void p.restore(); await wait(100);
    const deferred = Object.assign(new Error('deferred'), { code: 'deferred' });
    (mockIap.purchaseErrorListener.mock.calls as unknown as [(e: Error) => void][]).at(-1)![0](deferred);
    expect(p._state()).toMatchObject({ status: 'waiting', busy: true });
    synced(); await wait(3000);
    expect(p._state()).toMatchObject({ status: 'waiting', busy: false });
  });

  test('a Restore that was given up on asks Apple nothing more when its late answer arrives', async () => {
    const p = load();
    void p.startPro(); await wait(3000);
    let sync!: () => void;
    mockIap.restorePurchases.mockImplementation(() => new Promise<undefined>(r => { sync = () => r(undefined); }));
    const r = p.restore();
    await wait(3000);
    expect(p._state().busy).toBe(true);
    await wait(90_000);
    await expect(r).resolves.toBe('failed');
    expect(p._state().busy).toBe(false);
    const asked = mockIap.getAvailablePurchases.mock.calls.length;
    sync(); await wait(3000);
    expect(mockIap.getAvailablePurchases.mock.calls.length).toBe(asked);
  });
});
