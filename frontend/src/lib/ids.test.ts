import { parseId } from './ids';

describe('parseId', () => {
  it('accepts positive database ids', () => {
    expect(parseId('1')).toBe(1);
    expect(parseId('2147483647')).toBe(2147483647);
  });

  it.each([undefined, '', '0', '-1', '01', '1.5', '1e3', 'abc', '2147483648'])(
    'rejects %j',
    (value) => {
      expect(parseId(value)).toBeNull();
    },
  );
});
