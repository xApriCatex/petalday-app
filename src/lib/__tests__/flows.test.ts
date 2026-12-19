// APP-CHECKLIST 43ge, 43at: the robot's flows are well formed, never close the app themselves, and are all run.
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const dir = join(__dirname, '../../../e2e/flows');
const flows = readdirSync(dir).filter(f => f.endsWith('.yaml'));
const read = (f: string) => readFileSync(join(dir, f), 'utf8');

test.each(flows)('%s names the app and leaves closing it to the Mac', f => {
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
