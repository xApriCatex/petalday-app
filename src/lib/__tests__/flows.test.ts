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

// The first piece brings the finished picture and no rating request; the second piece ever, in flow 06, brings the request.
test('the robot must see the finished picture after the first piece, and the rating asked about at the second piece only', () => {
  const run = readFileSync(join(dir, '../run.sh'), 'utf8');
  const after = (n: string) => new RegExp(`^ {4}${n}-\\*\\)\\n([\\s\\S]*?);;$`, 'm').exec(run)![1];
  expect(run).toMatch(/^ {2}case "\$F" in 01-\*\) if \[ -z "\$OLD_APP" \]; then photograph_glimpse &/m);
  expect(after('01')).toMatch(/check_glimpse\.py" "\$OUT\/glimpse" \|\| FAILED=1/);
  expect(after('01')).toContain('"1|0;" "$RATED" || FAILED=1');
  expect(after('06')).toContain('"1|1;" "$RATED" || FAILED=1');
  expect(flows.filter(f => read(f).includes('Not Now'))).toEqual(['06-another-picture.yaml']);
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
