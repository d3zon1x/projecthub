import { wordDiff, type DiffPart } from './wordDiff';

const textOf = (parts: DiffPart[], kinds: DiffPart['kind'][]) =>
  parts
    .filter((part) => kinds.includes(part.kind))
    .map((part) => part.text)
    .join('');

describe('wordDiff', () => {
  it('marks replaced, added and kept words', () => {
    const parts = wordDiff('The quick fox', 'The fast brown fox');

    expect(textOf(parts, ['same', 'removed'])).toBe('The quick fox');
    expect(textOf(parts, ['same', 'added'])).toBe('The fast brown fox');
    expect(textOf(parts, ['removed'])).toBe('quick');
    expect(textOf(parts, ['added']).replace(/\s+/g, '')).toBe('fastbrown');
  });

  it('shows new text as one addition', () => {
    expect(wordDiff('', 'New paragraph.')).toEqual([{ kind: 'added', text: 'New paragraph.' }]);
  });
});
