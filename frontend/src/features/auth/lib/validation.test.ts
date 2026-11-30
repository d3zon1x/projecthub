import { ApiError } from '@/api/ApiError';

import {
  hasErrors,
  passwordRules,
  serverErrors,
  validateEmail,
  validateRegistration,
  validateSignIn,
  type RegistrationValues,
} from './validation';

const valid = {
  login: 'alice.dev',
  email: 'alice@example.com',
  password: 'correct-horse',
  repeatPassword: 'correct-horse',
};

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
      login: 'Enter your login or email address.',
      password: 'Enter your password.',
    });
  });
});

describe('validateEmail', () => {
  it.each([
    ['alice@example.com', undefined],
    ['  alice@example.com ', undefined],
    ['', 'Enter your email address.'],
    ['alice', 'Enter an email address like name@example.com.'],
    ['alice@example', 'Enter an email address like name@example.com.'],
  ])('checks %j', (email, message) => {
    expect(validateEmail(email)).toBe(message);
  });
});

describe('passwordRules', () => {
  it('follows the typed password and the repeated one', () => {
    expect(passwordRules('short').map((rule) => rule.met)).toEqual([false, true]);
    expect(passwordRules('long enough', 'long enough').map((rule) => rule.met)).toEqual([
      true,
      true,
      true,
    ]);
    expect(passwordRules('x'.repeat(129), 'other').map((rule) => rule.met)).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe('serverErrors', () => {
  const names = {
    login: 'login',
    email: 'email',
    password: 'password',
    repeat_password: 'repeatPassword',
  } as const satisfies Record<string, keyof RegistrationValues>;

  it('puts 422 issues next to their fields', () => {
    const error = new ApiError(422, 'Invalid', {
      detail: [
        {
          loc: ['body', 'email'],
          msg: 'value is not a valid email address: The part after the @-sign is a special-use or reserved name that cannot be used with email.',
        },
        { loc: ['body', 'repeat_password'], msg: 'String should have at least 8 characters' },
        { loc: ['body'], msg: 'Something else' },
      ],
    });

    expect(serverErrors<RegistrationValues>(error, names)).toEqual({
      fields: {
        email:
          'The part after the @-sign is a special-use or reserved name that cannot be used with email.',
        repeatPassword: 'String should have at least 8 characters',
      },
      message: 'Something else',
    });
  });

  it('puts a conflict on the field the server names', () => {
    const error = new ApiError(409, 'An account with this email address already exists', {
      field: 'email',
    });

    expect(serverErrors<RegistrationValues>(error, names)).toEqual({
      fields: { email: 'An account with this email address already exists' },
      message: null,
    });
    expect(serverErrors<RegistrationValues>(new ApiError(0, 'Offline'), names)).toEqual({
      fields: {},
      message: 'Offline',
    });
  });
});
