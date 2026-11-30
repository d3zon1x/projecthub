/** Client-side checks that mirror the backend's request schemas, so most mistakes never reach the server. */

import { errorMessage, isApiError } from '@/api/ApiError';

export const LOGIN_MIN = 3;
export const LOGIN_MAX = 64;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const EMAIL_MAX = 254;
const LOGIN_PATTERN = /^[A-Za-z0-9_.-]+$/;
/** A rough shape check; the server validates the address fully (domain rules included). */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface SignInValues {
  /** Login or email address. */
  login: string;
  password: string;
}

export interface NewPasswordValues {
  password: string;
  repeatPassword: string;
}

export interface RegistrationValues extends NewPasswordValues {
  login: string;
  email: string;
}

export type FormErrors<T> = Partial<Record<keyof T, string>>;

export function validateNewLogin(login: string): string | undefined {
  if (!login) return 'Enter a login.';
  if (login.length < LOGIN_MIN || login.length > LOGIN_MAX) {
    return `Login must be ${LOGIN_MIN}–${LOGIN_MAX} characters long.`;
  }
  if (!LOGIN_PATTERN.test(login)) return 'Use only letters, digits, ".", "_" and "-".';
  return undefined;
}

export function validateEmail(email: string): string | undefined {
  const trimmed = email.trim();
  if (!trimmed) return 'Enter your email address.';
  if (trimmed.length > EMAIL_MAX) return `Email address is at most ${EMAIL_MAX} characters long.`;
  if (!EMAIL_PATTERN.test(trimmed)) return 'Enter an email address like name@example.com.';
  return undefined;
}

export interface PasswordRule {
  label: string;
  met: boolean;
}

/**
 * The rules shown next to a new password as it is typed. They are exactly the server's rules
 * (length only), plus the match with the repeated password when there is one.
 */
export function passwordRules(password: string, repeatPassword?: string): PasswordRule[] {
  const rules = [
    { label: `At least ${PASSWORD_MIN} characters`, met: password.length >= PASSWORD_MIN },
    {
      label: `No more than ${PASSWORD_MAX} characters`,
      met: password.length > 0 && password.length <= PASSWORD_MAX,
    },
  ];
  if (repeatPassword !== undefined) {
    rules.push({
      label: 'Both passwords match',
      met: password.length > 0 && password === repeatPassword,
    });
  }
  return rules;
}

export function validateNewPassword(password: string): string | undefined {
  if (!password) return 'Enter a password.';
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    return `Password must be ${PASSWORD_MIN}–${PASSWORD_MAX} characters long.`;
  }
  return undefined;
}

export function validateNewPasswords(values: NewPasswordValues): FormErrors<NewPasswordValues> {
  const errors: FormErrors<NewPasswordValues> = {};
  const password = validateNewPassword(values.password);
  if (password) errors.password = password;
  if (!values.repeatPassword) errors.repeatPassword = 'Repeat the password.';
  else if (values.repeatPassword !== values.password)
    errors.repeatPassword = 'Passwords do not match.';
  return errors;
}

/** Sign-in accepts any login or email the server could know; it only rejects empty or oversized input. */
export function validateSignIn({ login, password }: SignInValues): FormErrors<SignInValues> {
  const errors: FormErrors<SignInValues> = {};
  if (!login.trim()) errors.login = 'Enter your login or email address.';
  else if (login.length > EMAIL_MAX)
    errors.login = `Login or email is at most ${EMAIL_MAX} characters long.`;
  if (!password) errors.password = 'Enter your password.';
  else if (password.length > PASSWORD_MAX) {
    errors.password = `Password is at most ${PASSWORD_MAX} characters long.`;
  }
  return errors;
}

export function validateRegistration(values: RegistrationValues): FormErrors<RegistrationValues> {
  const errors: FormErrors<RegistrationValues> = validateNewPasswords(values);
  const login = validateNewLogin(values.login);
  const email = validateEmail(values.email);
  if (login) errors.login = login;
  if (email) errors.email = email;
  return errors;
}

export function hasErrors<T>(errors: FormErrors<T>): boolean {
  return Object.values(errors).some(Boolean);
}

interface ValidationIssue {
  loc: unknown[];
  msg: string;
}

function isValidationIssue(value: unknown): value is ValidationIssue {
  if (typeof value !== 'object' || value === null) return false;
  const issue = value as Partial<ValidationIssue>;
  return Array.isArray(issue.loc) && typeof issue.msg === 'string';
}

/** Pydantic prefixes email errors with "value is not a valid email address: "; the rest is the reason. */
function readableIssue(message: string): string {
  const reason = message.replace(/^value is not a valid email address: /, '');
  return reason.charAt(0).toUpperCase() + reason.slice(1);
}

export interface ServerErrors<T> {
  fields: FormErrors<T>;
  /** What could not be tied to a field. */
  message: string | null;
}

/**
 * Turn a failed request into messages next to the fields they belong to: a `422` lists fields in
 * `loc` (request names such as `repeat_password`), a `409` names the taken field in `field`.
 * `names` maps the request's field names to the form's.
 */
export function serverErrors<T>(error: unknown, names: Record<string, keyof T>): ServerErrors<T> {
  const fields: FormErrors<T> = {};
  if (isApiError(error) && error.status === 422 && Array.isArray(error.body.detail)) {
    const unplaced: string[] = [];
    for (const issue of error.body.detail.filter(isValidationIssue)) {
      const name = names[String(issue.loc.at(-1))];
      if (name !== undefined) fields[name] ??= readableIssue(issue.msg);
      else unplaced.push(readableIssue(issue.msg));
    }
    return { fields, message: unplaced.length > 0 ? unplaced.join(' ') : null };
  }
  const field = isApiError(error) ? error.body.field : undefined;
  const name = typeof field === 'string' ? names[field] : undefined;
  if (name !== undefined) {
    fields[name] = errorMessage(error);
    return { fields, message: null };
  }
  return { fields, message: errorMessage(error) };
}
