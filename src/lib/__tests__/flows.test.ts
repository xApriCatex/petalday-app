// APP-CHECKLIST 43ge, 43at: the robot's flows are well formed, never close the app themselves, and are all run.
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const dir = join(__dirname, '../../../e2e/flows');
const flows = readdirSync(dir).filter(f => f.endsWith('.yaml'));
const read = (f: string) => readFileSync(join(dir, f), 'utf8');
const older = readdirSync(join(dir, '../upgrade')).map(f => `../upgrade/${f}`);

test.each([...flows, ...older])('%s names the app and leaves closing it to the Mac', f => {
  const t = read(f);
  expect(t).toMatch(/^appId: app\.petalday$/m);
  expect(t).not.toMatch(/^- (stopApp|killApp|launchApp)\s*$/m);
  expect(t).not.toMatch(/clearState/);
  expect((t.match(/^- launchApp:\n {4}stopApp: false$/gm) ?? []).length).toBe(1);
  expect(t).not.toMatch(/\t/);
});

test('run.sh runs every flow, in order', () => {
  const list = /^FLOWS="([^"]+)"$/m.exec(readFileSync(join(dir, '../run.sh'), 'utf8'))![1].split(' ');
  expect(list).toEqual(flows.map(f => f.replace('.yaml', '')).sort());
});

test('a flow for the version on the store stands in for one of the same name, and takes every picture that one must take', () => {
  const pictures = (f: string) => [...read(f).matchAll(/^- takeScreenshot: (\S+)$/gm)].map(m => m[1]);
  expect(older.length).toBeGreaterThan(0);
  for (const f of older) {
    const now = f.replace('../upgrade/', '');
    expect(flows).toContain(now);
    expect(pictures(f)).toEqual(expect.arrayContaining(pictures(now)));
  }
  expect(readFileSync(join(dir, '../run.sh'), 'utf8')).toContain('FLOW="$HERE/upgrade/$F.yaml"');
});
