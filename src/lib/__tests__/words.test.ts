import { longDate, monthTitle } from '../dates';
import { say, setAmerican } from '../words';

afterEach(() => setAmerican(false));

test('dates follow the order the phone uses', () => {
  expect(longDate('2027-03-04', 'en-GB')).toBe('4 March 2027');
  expect(longDate('2027-03-04', 'en-US')).toBe('March 4, 2027');
  expect(longDate('2027-03-04', 'en-AU')).toBe('4 March 2027');
  expect(monthTitle('2027-12', 'en-US')).toBe('December 2027');
});
test('British words stay British off American phones', () => {
  setAmerican(false);
  expect(say('Colour a piece')).toBe('Colour a piece');
});
test('an American phone sees American spelling and dates', () => {
  setAmerican(true);
  expect(say('Colour it. 3 coloured, colouring')).toBe('Color it. 3 colored, coloring');
  expect(say(['Your first ', 14, ' coloured'])).toEqual(['Your first ', 14, ' colored']);
});
