/** An HTTP error from the API, with the parsed `{"detail": ...}` body. Status 0 means the request never got a response. */
export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;
  /** The whole error body, including extra fields such as `current_revision`. */
  readonly body: Readonly<Record<string, unknown>>;

  constructor(status: number, detail: string, body: Record<string, unknown> = {}) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.body = body;
  }

  /** The page's revision on the server, sent with a `409` revision conflict. */
  get currentRevision(): number | undefined {
    const value = this.body.current_revision;
    return typeof value === 'number' ? value : undefined;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** A message that can be shown to the user for any thrown value. */
export function errorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  return isApiError(error) ? error.detail : fallback;
}

interface ValidationIssue {
  msg: string;
}

function isValidationIssue(value: unknown): value is ValidationIssue {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ValidationIssue).msg === 'string'
  );
}

/** Turn FastAPI's `detail` (a string, or a list of validation issues for `422`) into one sentence. */
export function detailText(detail: unknown, fallback: string): string {
  if (typeof detail === 'string' && detail) return detail;
  if (Array.isArray(detail)) {
    const messages = detail.filter(isValidationIssue).map((issue) => issue.msg);
    if (messages.length > 0) return messages.join('; ');
  }
  return fallback;
}
