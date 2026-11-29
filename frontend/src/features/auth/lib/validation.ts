/** Client-side checks that mirror the backend's request schemas, so most mistakes never reach the server. */

export const LOGIN_MIN = 3;
export const LOGIN_MAX = 64;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
const LOGIN_PATTERN = /^[A-Za-z0-9_.-]+$/;

export interface SignInValues {
  login: string;
  password: string;
}

export interface RegistrationValues extends SignInValues {
  repeatPassword: string;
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

export function validateNewPassword(password: string): string | undefined {
  if (!password) return 'Enter a password.';
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    return `Password must be ${PASSWORD_MIN}–${PASSWORD_MAX} characters long.`;
  }
  return undefined;
}

/** Sign-in accepts any login and password the server could know; it only rejects empty or oversized input. */
export function validateSignIn({ login, password }: SignInValues): FormErrors<SignInValues> {
  const errors: FormErrors<SignInValues> = {};
  if (!login) errors.login = 'Enter your login.';
  else if (login.length > LOGIN_MAX)
    errors.login = `Login is at most ${LOGIN_MAX} characters long.`;
  if (!password) errors.password = 'Enter your password.';
  else if (password.length > PASSWORD_MAX) {
    errors.password = `Password is at most ${PASSWORD_MAX} characters long.`;
  }
  return errors;
}

export function validateRegistration(values: RegistrationValues): FormErrors<RegistrationValues> {
  const errors: FormErrors<RegistrationValues> = {};
  const login = validateNewLogin(values.login);
  const password = validateNewPassword(values.password);
  if (login) errors.login = login;
  if (password) errors.password = password;
  if (!values.repeatPassword) errors.repeatPassword = 'Repeat the password.';
  else if (values.repeatPassword !== values.password)
    errors.repeatPassword = 'Passwords do not match.';
  return errors;
}

export function hasErrors<T>(errors: FormErrors<T>): boolean {
  return Object.values(errors).some(Boolean);
}
