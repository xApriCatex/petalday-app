// A tapped reminder leads to Today, but not away from something half done: a piece being coloured, a backup file being chosen, or
// the question whether to replace everything (answered after its page had closed, "Restore" did nothing and said nothing).
let held = 0;

/** Keeps a tapped reminder from leaving this page, until the function it returns is called. */
export function stay(): () => void {
  let on = true;
  held++;
  return () => { if (on) { on = false; held--; } };
}
export const staying = () => held > 0;
