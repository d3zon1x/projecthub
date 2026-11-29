import { countWords, formatSavedAgo } from './stats';

describe('countWords', () => {
  it('counts words and ignores Markdown syntax', () => {
    expect(countWords('# Title\n\n- **bold** item, `code` and [a link](https://x.y)')).toBe(10);
  });

  it('handles empty text, apostrophes and other alphabets', () => {
    expect(countWords('')).toBe(0);
    expect(countWords("it's   fine")).toBe(2);
    expect(countWords('Привіт світ 2026')).toBe(3);
  });
});

describe('formatSavedAgo', () => {
  const now = 1_000_000_000;

  it.each([
    [now - 500, 'just now'],
    [now - 12_000, '12s ago'],
    [now - 5 * 60_000, '5m ago'],
    [now - 3 * 3_600_000, '3h ago'],
  ])('formats %d', (savedAt, expected) => {
    expect(formatSavedAgo(savedAt, now)).toBe(expected);
  });
});
