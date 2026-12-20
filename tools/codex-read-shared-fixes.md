# Outside read: the shared fixes in Petalday and Stitchgrain (read only)

Two iPhone apps (Expo, React Native, TypeScript) share their purchase, storage and sharing code. This folder is Petalday; the other is
`../stitchgrain`. Do not edit anything. Read only these changes:

1. Petalday: `git diff b4e89e5` here (Stitchgrain's fixes carried over). Is anything lost or wrong in the move? `src/lib/pro.native.ts`,
   `db.native.ts`, `store.ts`, `share.native.ts`, `src/app/index.tsx`, `src/app/settings.tsx`, `src/components/ui.tsx`, `e2e/run.sh`.
2. Stitchgrain: `git -C ../stitchgrain diff 0b629e4 75e99d9`, which answers your read 5 (a refund kept in memory, damaged marks set aside
   as found, late purchase errors, proof that a screen was not blank). Is each one really closed?

For each finding: app, file and line, what the person does, what goes wrong, how sure you are, smallest fix. Most serious first. Only
real faults a person or the robot run could meet, no style. End with one verdict for each app: SHIP or FIX.
