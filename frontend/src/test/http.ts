import { authStorage } from '@/api/authStorage';

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** A JWT-shaped token for user `userId` that expires in an hour; the client reads `sub` and `exp`. */
export function fakeToken(id = 'token', userId = 1): string {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `header.${btoa(JSON.stringify({ sub: String(userId), exp }))}.${id}`;
}

export function signInAs(login: string, token = fakeToken()): void {
  authStorage.save({ token, login });
}

type Handler = (request: {
  method: string;
  url: string;
  body: unknown;
  token: string | null;
}) => Response | undefined;

/**
 * Replace `fetch` with a router of handlers; each handler returns a response or `undefined` to pass.
 * Unhandled requests fail the test loudly.
 */
export function mockApi(...handlers: Handler[]) {
  const fetchMock = vi.fn<typeof fetch>((input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? 'GET';
    const rawBody = init?.body;
    const body: unknown = typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody;
    const authorization = new Headers(init?.headers).get('Authorization');
    const token = authorization?.replace('Bearer ', '') ?? null;
    for (const handler of handlers) {
      const response = handler({ method, url, body, token });
      if (response) return Promise.resolve(response);
    }
    return Promise.reject(new Error(`Unhandled request: ${method} ${url}`));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export function route(
  method: string,
  url: string,
  respond: (body: unknown, token: string | null) => Response,
): Handler {
  return (request) =>
    request.method === method && request.url === url
      ? respond(request.body, request.token)
      : undefined;
}
