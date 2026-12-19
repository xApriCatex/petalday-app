import { longDate } from '../dates';
import { say, setAmerican } from '../words';

afterEach(() => setAmerican(false));

test('British words stay British off American phones', () => {
  setAmerican(false);
  expect(say('Colour a piece')).toBe('Colour a piece');
  expect(longDate('2027-03-04')).toBe('4 March 2027');
});
test('an American phone sees American spelling and dates', () => {
  setAmerican(true);
  expect(say('Colour it. 3 coloured, colouring')).toBe('Color it. 3 colored, coloring');
  expect(say(['Your first ', 14, ' coloured'])).toEqual(['Your first ', 14, ' colored']);
  expect(longDate('2027-03-04')).toBe('March 4, 2027');
});
