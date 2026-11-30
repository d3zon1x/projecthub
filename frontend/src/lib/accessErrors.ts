import { isApiError, type ApiError } from '@/api/ApiError';

/** A `403` or `404`: the resource is gone for this user (removed from the project, deleted). */
export function accessErrorOf(error: unknown): ApiError | null {
  return isApiError(error) && (error.status === 403 || error.status === 404) ? error : null;
}
