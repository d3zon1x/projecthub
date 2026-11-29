import { ObjectUrlCache } from './objectUrlCache';

function setup() {
  const load = vi.fn((id: number) => Promise.resolve(new Blob([`file ${id}`])));
  let counter = 0;
  const create = vi.fn(() => `blob:${++counter}`);
  const revoke = vi.fn();
  return { cache: new ObjectUrlCache(load, create, revoke), load, revoke };
}

describe('ObjectUrlCache', () => {
  it('downloads each attachment once while it is in use', async () => {
    const { cache, load } = setup();

    const [first, second] = await Promise.all([cache.acquire(5), cache.acquire(5)]);

    expect(first).toBe('blob:1');
    expect(second).toBe('blob:1');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('revokes the URL when the last user releases it', async () => {
    const { cache, revoke, load } = setup();
    await cache.acquire(5);
    await cache.acquire(5);

    cache.release(5);
    await Promise.resolve();
    expect(revoke).not.toHaveBeenCalled();

    cache.release(5);
    await vi.waitFor(() => {
      expect(revoke).toHaveBeenCalledWith('blob:1');
    });

    await cache.acquire(5);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('forgets failed downloads so they can be retried', async () => {
    const { cache, load } = setup();
    load.mockRejectedValueOnce(new Error('offline'));

    await expect(cache.acquire(9)).rejects.toThrow('offline');
    await expect(cache.acquire(9)).resolves.toBe('blob:1');
  });
});
