// Saved years and backups name a piece by its number, so once 1.0 is out the pieces and their order can never change: a
// recut would show people other shapes coloured than the ones they did. A new cut ships as a new picture, with a new id.
import { createHash } from 'node:crypto';

import roses from '../../../assets/art/roses.json';
import trellis from '../../../assets/art/trellis.json';
import wreath from '../../../assets/art/wreath.json';

const mark = (a: { pieces: unknown[] }) => createHash('sha256')
  .update(JSON.stringify((a.pieces as { c: number[]; b: number[] }[]).map(p => [...p.c, ...p.b]))).digest('hex').slice(0, 16);

test('the pieces and their order are the ones people have saved', () => {
  expect({ trellis: mark(trellis), wreath: mark(wreath), roses: mark(roses) })
    .toEqual({ trellis: 'de83b6bbe5acdb08', wreath: 'e08ce0404c3a655f', roses: '6815fe5d2a401067' });
});
