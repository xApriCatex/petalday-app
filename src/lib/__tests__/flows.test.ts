// APP-CHECKLIST 43ge, 43at: the robot's flows are well formed, never close the app themselves, and are all run.
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const dir = join(__dirname, '../../../e2e/flows');
const flows = readdirSync(dir).filter(f => f.endsWith('.yaml'));
const read = (f: string) => readFileSync(join(dir, f), 'utf8');
// Flows of their own for the version on the store, only while its screens differ from today's; 1.1.0 needs none.
const older = existsSync(join(dir, '../upgrade')) ? readdirSync(join(dir, '../upgrade')).map(f => `../upgrade/${f}`) : [];

test.each([...flows, ...older])('%s names the app and leaves closing it to the Mac', f => {
  const t = read(f);
  expect(t).toMatch(/^appId: app\.petalday$/m);
  expect(t).not.toMatch(/^- (stopApp|killApp|launchApp)\s*$/m);
  expect(t).not.toMatch(/clearState/);
  expect((t.match(/^- launchApp:\n {4}stopApp: false$/gm) ?? []).length).toBe(1);
  // Left to itself the robot answers iOS's question about notifications with Allow, so one that came at the wrong moment would pass.
  expect(t).toMatch(/^ {4}permissions:\n {6}notifications: unset$/m);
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
  for (const f of older) {
    const now = f.replace('../upgrade/', '');
    expect(flows).toContain(now);
    expect(pictures(f)).toEqual(expect.arrayContaining(pictures(now)));
  }
  expect(readFileSync(join(dir, '../run.sh'), 'utf8')).toContain('FLOW="$HERE/upgrade/$F.yaml"');
});

describe('the daily reminder', () => {
  const run = readFileSync(join(dir, '../run.sh'), 'utf8');
  const after = (n: string) => new RegExp(`^ {4}${n}-\\*\\)([\\s\\S]*?);;$`, 'm').exec(run)![1];
  const steps = (f: string) => [...read(f).matchAll(/^- .*(?:\n +.*)*/gm)].map(m => m[0]);
  const at = (f: string, what: RegExp) => { const i = steps(f).findIndex(s => what.test(s)); expect([f, String(what), i]).not.toEqual([f, String(what), -1]); return i; };
  test('the phone is proven to take notices from a bare test app before Petalday is put on it', () => {
    const proof = run.search(/^bash "\$HERE\/takes_notices\.sh" "\$UDID" \|\| \{ echo "ROBOT RUN FAILED"; exit 1; \}$/m);
    expect(proof).toBeGreaterThan(run.indexOf('simctl bootstatus "$UDID"'));
    expect(run.indexOf('xcrun simctl install "$UDID"')).toBeGreaterThan(proof);
    const prove = readFileSync(join(dir, '../takes_notices.sh'), 'utf8');
    expect(prove.match(/exit 0/g)).toHaveLength(1);
    expect(prove).toMatch(/grep -q "NOTICE TAKEN" "\$WORK\/said\.txt"; then\n[^\n]*uninstall[^\n]*\n[^\n]*\n\s+exit 0/);
    expect(prove).toMatch(/exit 1\n$/);
  });
  test('iOS’s own question must come up after the switch and nowhere else, and is answered with Allow', () => {
    const f = '02b-reminder-on.yaml';
    const asked = at(f, /extendedWaitUntil:\n +visible: "Allow"\n +timeout: 90000$/); // required: no `optional`
    expect(at(f, /id: "remind-switch"/)).toBeLessThan(asked);
    expect(at(f, /^- tapOn: "Allow"$/)).toBeGreaterThan(asked);
    expect(at(f, /visible: "Next: tomorrow at \.\*"/)).toBeGreaterThan(asked);
    expect(flows.filter(x => /"Allow"/.test(read(x)))).toEqual([f]);
  });
  test('the saved setting is read after each step, and an update brings none', () => {
    expect(after('02')).toContain('"0|;" "$REMIND" || FAILED=1');
    expect(after('02b')).toContain(String.raw`"1|{\"on\":true,\"at\":1140};" "$REMIND" || FAILED=1`);
    expect(after('02c')).toContain(String.raw`"1|{\"on\":false,\"at\":1140};" "$REMIND" || FAILED=1`);
    expect(after('07')).toContain(String.raw`"1|{\"on\":true,\"at\":$AT};" "$REMIND" || FAILED=1`);
  });
  test('the reminder that arrives is required, tapped where it stays, and leads from Settings to Today', () => {
    const f = '07-reminder-arrives.yaml';
    const seen = steps(f).findIndex(s => /Today\.s piece is ready/.test(s) && /^- extendedWaitUntil:\n +visible/.test(s) && !/optional/.test(s));
    expect(at(f, /^- pressKey: Home$/)).toBeGreaterThan(at(f, /visible: "Next: today at/));
    expect(seen).toBeGreaterThan(at(f, /^- pressKey: Home$/));
    expect(steps(f).slice(seen).join('\n')).toMatch(/- extendedWaitUntil:\n {4}visible: "Your first piece"\n {4}timeout: 30000\n- assertNotVisible: "Daily reminder"/);
    expect(run).toMatch(/case "\$F" in 07-\*\) arrange_reminder \|\| \{ FAILED=1/);
    // Started afresh by iOS it would open on Today anyway: the run says which of the two it saw.
    expect(run).toMatch(/note_processes & NOTES=\$!/);
    expect(after('07')).toContain('moved_or_restarted');
  });
  test('the journey: the clock is moved under the waiting reminder, the journey itself is proven, and the clock is put back', () => {
    const f = '08-after-a-journey.yaml';
    const picture = /takeScreenshot: (16-before-the-journey)$/m.exec(read(f))![1];
    expect(run).toContain(`-name '${picture}.png'`); // what run.sh waits for before it moves the clock
    expect(at(f, /^- pressKey: Home$/)).toBeGreaterThan(at(f, /takeScreenshot: 16/));
    const came = steps(f).findIndex(s => /Today\.s piece is ready/.test(s) && /^- extendedWaitUntil:\n +visible/.test(s) && !/optional/.test(s));
    expect(came).toBeGreaterThan(at(f, /^- pressKey: Home$/));
    expect(at(f, /^- extendedWaitUntil:\n +visible: "Next: tomorrow at \.\*"\n +timeout: \d+$/)).toBeGreaterThan(came);
    expect(run).toMatch(/mac_zone \$EAST && xcrun simctl spawn "\$UDID" notifyutil -p SignificantTimeChangeNotification && date /); // or iOS never looks again
    expect(after('08')).toMatch(/never travelled"; FAILED=1/);
    expect(run).toMatch(/\[ -z "\$TRAVELS" \] \|\| \{.*mac_zone "\$HOME_ZONE" \|\| FAILED=1; \}/);
    expect(run).toMatch(/\[ "\$\{RUNNER_ENVIRONMENT:-\}" = github-hosted \] \|\| \{ echo ".*"; return 0; \}/); // nobody's own Mac
    // The reminder comes 12 minutes ahead by the new clock, an hour later by the old one: the flow gives up in between.
    expect(run).toContain('LEAD=12 TZ=$EAST arrange_reminder');
    const wait = Number(/ready\.\*"\n +timeout: (\d+)\n +optional/.exec(read(f))![1]);
    expect(wait).toBeGreaterThan(12 * 60_000); expect(wait).toBeLessThan(45 * 60_000);
  });
  test('left out near midnight, it is reported as not run, never as passed', () => {
    expect(run).toMatch(/too_late_today; then\n\s+NOT_RUN="\$F"\n\s+echo "NOT RUN: /);
    expect(run).toContain('echo "ROBOT RUN PASSED${NOT_RUN:+, without $NOT_RUN (not run, see above)}"');
  });
});
