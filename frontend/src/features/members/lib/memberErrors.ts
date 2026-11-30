import { errorMessage, isApiError } from '@/api/ApiError';

/** The field takes a login or an email address; an address is invited by email. */
export function isEmailAddress(value: string): boolean {
  return value.includes('@');
}

/** Explain why adding a member failed, in terms of the login or address the owner typed. */
export function addMemberErrorMessage(error: unknown, loginOrEmail: string): string {
  if (isApiError(error)) {
    if (error.status === 404 && !isEmailAddress(loginOrEmail)) {
      return `There is no user with the login “${loginOrEmail}”. To invite someone new, enter their email address.`;
    }
    if (error.status === 409) return `“${loginOrEmail}” is already a member of this project.`;
    if (error.status === 422) return 'Enter a valid email address, like name@example.com.';
  }
  return errorMessage(error);
}
