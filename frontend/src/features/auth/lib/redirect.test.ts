import { appPath, googleErrorMessage, googleStartUrl, redirectTarget } from './redirect';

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

describe('Google sign-in helpers', () => {
  it('keeps app paths and replaces anything else with the project list', () => {
    expect(appPath('/projects/3/pages/8?view=split')).toBe('/projects/3/pages/8?view=split');
    expect(appPath('/invite?token=abc')).toBe('/invite?token=abc');
    expect(appPath('//evil.example.com')).toBe('/');
    expect(appPath('/login')).toBe('/');
  });

  it('builds the start URL and explains failures', () => {
    expect(googleStartUrl('/invite?token=a b')).toBe(
      '/api/v1/auth/google/start?redirect=%2Finvite%3Ftoken%3Da%20b',
    );
    expect(googleErrorMessage('cancelled')).toBe('Signing in with Google was cancelled.');
    expect(googleErrorMessage('something-new')).toMatch(/did not work/);
    expect(googleErrorMessage(null)).toBeNull();
  });
});
