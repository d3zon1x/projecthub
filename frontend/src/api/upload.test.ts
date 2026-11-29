import { ApiError } from './ApiError';
import { authStorage } from './authStorage';
import { upload } from './client';
import { FakeXhr } from '@/test/fakeXhr';

import { abandonSession, isWaitingForSignIn, resumeSession } from './session';

const form = () => new FormData();
const lastRequest = () => FakeXhr.instances.at(-1);

beforeEach(() => {
  FakeXhr.instances = [];
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  authStorage.save({ token: 'token-1', login: 'alice' });
});

afterEach(() => {
  abandonSession();
  vi.unstubAllGlobals();
});

describe('upload', () => {
  it('sends the token, reports progress and returns the parsed body', async () => {
    const onProgress = vi.fn();
    const request = upload<{ id: number }>('/pages/7/attachments', form(), { onProgress });

    expect(lastRequest()?.url).toBe('/api/v1/pages/7/attachments');
    expect(lastRequest()?.headers.Authorization).toBe('Bearer token-1');
    expect(onProgress).toHaveBeenCalledWith(0.5);

    lastRequest()?.respond(201, { id: 3 });
    await expect(request).resolves.toEqual({ id: 3 });
  });

  it('turns size and type errors into ApiError', async () => {
    const request = upload('/pages/7/attachments', form());
    lastRequest()?.respond(413, { detail: 'File is larger than 10485760 bytes' });

    const error: unknown = await request.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 413, detail: 'File is larger than 10485760 bytes' });
  });

  it('waits for a new sign-in after a 401 and sends the upload again', async () => {
    const request = upload<{ id: number }>('/pages/7/attachments', form());
    lastRequest()?.respond(401, { detail: 'Token expired' });
    await vi.waitFor(() => {
      expect(isWaitingForSignIn()).toBe(true);
    });

    authStorage.save({ token: 'token-2', login: 'alice' });
    resumeSession();
    await vi.waitFor(() => {
      expect(FakeXhr.instances).toHaveLength(2);
    });
    expect(lastRequest()?.headers.Authorization).toBe('Bearer token-2');
    lastRequest()?.respond(201, { id: 4 });

    await expect(request).resolves.toEqual({ id: 4 });
  });
});
