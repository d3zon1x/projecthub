import { hasErrors, validateRegistration, validateSignIn } from './validation';

const valid = { login: 'alice.dev', password: 'correct-horse', repeatPassword: 'correct-horse' };

describe('validateRegistration', () => {
  it('accepts values the backend accepts', () => {
    expect(hasErrors(validateRegistration(valid))).toBe(false);
    expect(hasErrors(validateRegistration({ ...valid, login: 'a_b' }))).toBe(false);
    expect(hasErrors(validateRegistration({ ...valid, login: 'x'.repeat(64) }))).toBe(false);
  });

  it.each([
    ['ab', 'Login must be 3–64 characters long.'],
    ['x'.repeat(65), 'Login must be 3–64 characters long.'],
    ['alice smith', 'Use only letters, digits, ".", "_" and "-".'],
    ['алиса', 'Use only letters, digits, ".", "_" and "-".'],
  ])('rejects the login %j', (login, message) => {
    expect(validateRegistration({ ...valid, login }).login).toBe(message);
  });

  it('checks password length and the repeated password', () => {
    expect(validateRegistration({ ...valid, password: 'short', repeatPassword: 'short' })).toEqual({
      password: 'Password must be 8–128 characters long.',
    });
    expect(validateRegistration({ ...valid, repeatPassword: 'different-one' })).toEqual({
      repeatPassword: 'Passwords do not match.',
    });
  });
});

describe('validateSignIn', () => {
  it('only requires both fields, like the login endpoint', () => {
    expect(validateSignIn({ login: 'a', password: 'b' })).toEqual({});
    expect(validateSignIn({ login: '', password: '' })).toEqual({
      login: 'Enter your login.',
      password: 'Enter your password.',
    });
  });
});
