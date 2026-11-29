import { ApiError } from './ApiError';
import { authStorage } from './authStorage';
import { http } from './client';
import { abandonSession, isWaitingForSignIn, onSessionExpired, resumeSession } from './session';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const fetchMock = vi.fn<typeof fetch>();

function authorizationOf(call: number): string | null {
  const init = fetchMock.mock.calls[call]?.[1];
  return new Headers(init?.headers).get('Authorization');
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  authStorage.save({ token: 'token-1', login: 'alice' });
});

afterEach(() => {
  abandonSession();
  vi.unstubAllGlobals();
});

describe('http client', () => {
  it('sends JSON with the bearer token under /api/v1', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(201, { id: 7 }));

    const result = await http.json<{ id: number }>('/projects', {
      method: 'POST',
      body: { name: 'Docs' },
      query: { q: 'notes', empty: undefined },
    });

    expect(result).toEqual({ id: 7 });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/v1/projects?q=notes');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{"name":"Docs"}');
    expect(authorizationOf(0)).toBe('Bearer token-1');
  });

  it('parses the error body into an ApiError that keeps status and extra fields', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(409, {
        detail: 'Revision conflict: the content was changed by someone else',
        current_revision: 5,
      }),
    );

    const error = await http
      .json('/pages/1', { method: 'PATCH', body: {} })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      detail: 'Revision conflict: the content was changed by someone else',
      currentRevision: 5,
    });
  });

  it('joins FastAPI validation issues into one message', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(422, { detail: [{ msg: 'Field required' }, { msg: 'Too short' }] }),
    );

    await expect(http.json('/projects')).rejects.toMatchObject({
      status: 422,
      detail: 'Field required; Too short',
    });
  });

  it('reports an unreachable server as status 0', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(http.json('/projects')).rejects.toMatchObject({ status: 0 });
  });

  it('does not treat 401 from the auth endpoints as an expired session', async () => {
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { detail: 'Invalid login or password' }));

    await expect(
      http.json('/auth/login', { method: 'POST', body: {}, auth: false }),
    ).rejects.toMatchObject({ status: 401, detail: 'Invalid login or password' });

    expect(listener).not.toHaveBeenCalled();
    expect(authorizationOf(0)).toBeNull();
    unsubscribe();
  });

  it('emits one session-expired event for parallel 401s and retries them with the new token', async () => {
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { detail: 'Token expired' }))
      .mockResolvedValueOnce(jsonResponse(401, { detail: 'Token expired' }))
      .mockResolvedValueOnce(jsonResponse(200, { name: 'first' }))
      .mockResolvedValueOnce(jsonResponse(200, { name: 'second' }));

    const first = http.json('/projects/1');
    const second = http.json('/projects/2');
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    await vi.waitFor(() => {
      expect(isWaitingForSignIn()).toBe(true);
    });

    authStorage.save({ token: 'token-2', login: 'alice' });
    resumeSession();

    await expect(Promise.all([first, second])).resolves.toEqual([
      { name: 'first' },
      { name: 'second' },
    ]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect([authorizationOf(2), authorizationOf(3)]).toEqual(['Bearer token-2', 'Bearer token-2']);
    unsubscribe();
  });

  it('fails waiting requests when the user signs out instead', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { detail: 'Token expired' }));

    const request = http.json('/projects');
    await vi.waitFor(() => {
      expect(isWaitingForSignIn()).toBe(true);
    });
    abandonSession();

    await expect(request).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
