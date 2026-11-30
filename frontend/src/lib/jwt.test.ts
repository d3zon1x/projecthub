import { tokenExpiresAt, tokenUserId } from './jwt';

function tokenWith(claims: object): string {
  const payload = btoa(JSON.stringify(claims))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `header.${payload}.signature`;
}

describe('tokenExpiresAt', () => {
  it('reads the exp claim in milliseconds', () => {
    expect(tokenExpiresAt(tokenWith({ sub: '1', exp: 1_800_000_000 }))).toBe(1_800_000_000_000);
  });

  it('returns null for tokens it cannot read', () => {
    expect(tokenExpiresAt('not-a-jwt')).toBeNull();
    expect(tokenExpiresAt('a.%%%.c')).toBeNull();
    expect(tokenExpiresAt(tokenWith({ sub: '1' }))).toBeNull();
  });
});

describe('tokenUserId', () => {
  it('reads the numeric user id from sub', () => {
    expect(tokenUserId(tokenWith({ sub: '42', exp: 1 }))).toBe(42);
  });

  it('returns null for missing or malformed subjects', () => {
    expect(tokenUserId(tokenWith({ exp: 1 }))).toBeNull();
    expect(tokenUserId(tokenWith({ sub: 'alice' }))).toBeNull();
    expect(tokenUserId('not-a-jwt')).toBeNull();
  });
});
