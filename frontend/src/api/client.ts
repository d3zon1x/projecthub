import { filenameFromContentDisposition } from '@/lib/contentDisposition';

import { ApiError, detailText } from './ApiError';
import { authStorage } from './authStorage';
import { isSessionTakenOver, waitForSignIn } from './session';

export const API_PREFIX = '/api/v1';

type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** A plain object is sent as JSON; `FormData` is sent as multipart. */
  body?: unknown;
  query?: Record<string, QueryValue>;
  signal?: AbortSignal;
  /** `false` for the auth endpoints, where `401` means wrong credentials rather than an expired session. */
  auth?: boolean;
}

export function apiUrl(path: string, query?: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  Object.entries(query ?? {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null) params.set(key, String(value));
  });
  const search = params.toString();
  return `${API_PREFIX}${path}${search ? `?${search}` : ''}`;
}

function buildInit(options: RequestOptions, token: string | null): RequestInit {
  const headers = new Headers({ Accept: 'application/json' });
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.body);
  }
  return { method: options.method ?? 'GET', headers, body, signal: options.signal ?? null };
}

function errorFromBody(status: number, statusText: string, text: string): ApiError {
  const fallback = statusText || `Request failed with status ${status}`;
  try {
    const body: unknown = JSON.parse(text);
    if (typeof body === 'object' && body !== null) {
      const record = body as Record<string, unknown>;
      return new ApiError(status, detailText(record.detail, fallback), record);
    }
  } catch {
    // The body was not JSON; the status text is the best description we have.
  }
  return new ApiError(status, fallback);
}

async function toApiError(response: Response): Promise<ApiError> {
  return errorFromBody(response.status, response.statusText, await response.text());
}

const UNREACHABLE = 'Cannot reach the server. Check your connection and try again.';
const SESSION_TAKEN_OVER = 'The session changed in another tab. Reload the page to continue.';

/** The token for the next request; refuses to hand out a token that belongs to another user. */
function currentToken(authenticated: boolean): string | null {
  if (!authenticated) return null;
  const token = authStorage.getToken();
  if (isSessionTakenOver(token)) throw new ApiError(401, SESSION_TAKEN_OVER);
  return token;
}

/**
 * Send a request and return the successful response.
 *
 * Errors become `ApiError`. A `401` on an authenticated request waits until the user signs in again
 * and then repeats the request with the new token, so callers never lose their state.
 */
export async function send(path: string, options: RequestOptions = {}): Promise<Response> {
  const authenticated = options.auth ?? true;

  for (;;) {
    const token = currentToken(authenticated);
    let response: Response;
    try {
      response = await fetch(apiUrl(path, options.query), buildInit(options, token));
    } catch (error) {
      if (options.signal?.aborted) throw error;
      throw new ApiError(0, UNREACHABLE);
    }

    if (response.status === 401 && authenticated) {
      if (authStorage.getToken() === token) await waitForSignIn();
      continue;
    }
    if (!response.ok) throw await toApiError(response);
    return response;
  }
}

export interface UploadOptions {
  /** Called with the fraction (0–1) of the request body sent so far. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

interface XhrResult {
  status: number;
  statusText: string;
  text: string;
}

/** `fetch` cannot report upload progress, so uploads use XMLHttpRequest. */
function sendWithProgress(
  url: string,
  body: FormData,
  token: string | null,
  { onProgress, signal }: UploadOptions,
): Promise<XhrResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Accept', 'application/json');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      resolve({ status: xhr.status, statusText: xhr.statusText, text: xhr.responseText });
    };
    xhr.onerror = () => {
      reject(new ApiError(0, UNREACHABLE));
    };
    xhr.onabort = () => {
      reject(new DOMException('The upload was cancelled.', 'AbortError'));
    };
    signal?.addEventListener('abort', () => {
      xhr.abort();
    });
    xhr.send(body);
  });
}

/** Upload a multipart form with progress; errors and expired sessions behave like `send`. */
export async function upload<T>(
  path: string,
  body: FormData,
  options: UploadOptions = {},
): Promise<T> {
  for (;;) {
    const token = currentToken(true);
    const result = await sendWithProgress(apiUrl(path), body, token, options);
    if (result.status === 401) {
      if (authStorage.getToken() === token) await waitForSignIn();
      continue;
    }
    if (result.status < 200 || result.status >= 300) {
      throw errorFromBody(result.status, result.statusText, result.text);
    }
    return JSON.parse(result.text) as T;
  }
}

export const http = {
  /** Send a request and parse its JSON response. */
  async json<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const response = await send(path, options);
    return (await response.json()) as T;
  },

  /** Download a file (attachments, exports) with the bearer token. */
  async blob(path: string, options: RequestOptions = {}): Promise<Blob> {
    const response = await send(path, options);
    return response.blob();
  },

  /** Download a file together with the name the server gives it. */
  async file(
    path: string,
    options: RequestOptions = {},
  ): Promise<{ blob: Blob; filename: string | null }> {
    const response = await send(path, options);
    const filename = filenameFromContentDisposition(response.headers.get('Content-Disposition'));
    return { blob: await response.blob(), filename };
  },

  /** Send a request whose response has no body (`204 No Content`). */
  async empty(path: string, options: RequestOptions = {}): Promise<void> {
    await send(path, options);
  },
};
