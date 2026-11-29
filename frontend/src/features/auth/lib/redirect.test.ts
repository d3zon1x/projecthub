import { redirectTarget } from './redirect';

describe('redirectTarget', () => {
  it('returns the page the user tried to open', () => {
    expect(redirectTarget({ from: { pathname: '/projects/3', search: '?page=1' } })).toBe(
      '/projects/3?page=1',
    );
  });

  it.each([
    undefined,
    null,
    {},
    { from: 'https://evil.example' },
    { from: { pathname: '//evil.example/path' } },
    { from: { pathname: 'relative' } },
    { from: { pathname: '/login' } },
  ])('falls back to the project list for %j', (state) => {
    expect(redirectTarget(state)).toBe('/');
  });
});
