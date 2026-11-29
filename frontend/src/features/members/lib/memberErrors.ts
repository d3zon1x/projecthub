import { errorMessage, isApiError } from '@/api/ApiError';

/** Explain why adding a member failed, in terms of the login the owner typed. */
export function addMemberErrorMessage(error: unknown, login: string): string {
  if (isApiError(error)) {
    if (error.status === 404) return `There is no user with the login “${login}”.`;
    if (error.status === 409) return `“${login}” is already a member of this project.`;
  }
  return errorMessage(error);
}
