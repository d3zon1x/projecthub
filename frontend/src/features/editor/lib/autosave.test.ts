import { ApiError } from '@/api/ApiError';

import { AUTOSAVE_DELAY_MS, AutosaveController, type Draft, type SaveFunction } from './autosave';

interface PendingSave {
  draft: Draft;
  revision: number;
  resolve: (revision: number) => void;
  reject: (error: unknown) => void;
}

/** A save function whose requests the test completes by hand. */
function manualSave() {
  const calls: PendingSave[] = [];
  const save: SaveFunction = (draft, revision) =>
    new Promise((resolve, reject) => {
      calls.push({ draft, revision, resolve, reject });
    });
  return { save, calls };
}

const initial = { title: 'Notes', content: 'Hello' };
const draft = (content: string): Draft => ({ title: 'Notes', content });

function fakeBackup() {
  return { write: vi.fn<(draft: Draft, revision: number) => void>(), clear: vi.fn() };
}

function create(save: SaveFunction, backup = fakeBackup()) {
  return new AutosaveController({
    save,
    initial,
    revision: 3,
    savedAt: 0,
    backup,
    now: () => 1_000,
  });
}

/** Let promise callbacks run. */
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AutosaveController', () => {
  it('debounces edits and saves the latest draft once', async () => {
    const { save, calls } = manualSave();
    const controller = create(save);

    controller.edit(draft('Hello w'));
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS - 1);
    controller.edit(draft('Hello world'));
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS - 1);

    expect(calls).toHaveLength(0);
    expect(controller.getState().status).toBe('dirty');

    vi.advanceTimersByTime(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ draft: draft('Hello world'), revision: 3 });
    expect(controller.getState().status).toBe('saving');

    calls[0]?.resolve(4);
    await settle();

    expect(controller.getState()).toMatchObject({ status: 'saved', revision: 4, savedAt: 1_000 });
    expect(controller.hasUnsavedChanges()).toBe(false);
  });

  it('goes back to saved without a request when the text is restored', () => {
    const { save, calls } = manualSave();
    const controller = create(save);

    controller.edit(draft('changed'));
    controller.edit(draft('Hello'));
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS * 2);

    expect(calls).toHaveLength(0);
    expect(controller.getState().status).toBe('saved');
  });

  it('never overlaps requests and sends changes made meanwhile with the new revision', async () => {
    const { save, calls } = manualSave();
    const controller = create(save);

    controller.edit(draft('first'));
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
    controller.edit(draft('second'));
    controller.edit(draft('third'));
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS * 3);

    expect(calls).toHaveLength(1);
    expect(controller.hasUnsavedChanges()).toBe(true);

    calls[0]?.resolve(4);
    await settle();

    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ draft: draft('third'), revision: 4 });

    calls[1]?.resolve(5);
    await settle();
    expect(controller.getState()).toMatchObject({ status: 'saved', revision: 5 });
  });

  it('waits for the debounce when the request finishes before it', async () => {
    const { save, calls } = manualSave();
    const controller = create(save);

    controller.edit(draft('first'));
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
    controller.edit(draft('second'));
    calls[0]?.resolve(4);
    await settle();

    expect(controller.getState().status).toBe('dirty');
    expect(calls).toHaveLength(1);

    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
    expect(calls[1]).toMatchObject({ draft: draft('second'), revision: 4 });
  });

  it('saves at once on flush and queues a flush during a request', async () => {
    const { save, calls } = manualSave();
    const controller = create(save);

    controller.edit(draft('first'));
    controller.flush();
    expect(calls).toHaveLength(1);

    controller.edit(draft('second'));
    controller.flush();
    expect(calls).toHaveLength(1);

    calls[0]?.resolve(4);
    await settle();
    expect(calls[1]?.draft).toEqual(draft('second'));
  });

  it('stops on a 409 and overwrites on top of the server revision when asked', async () => {
    const { save, calls } = manualSave();
    const controller = create(save);

    controller.edit(draft('mine'));
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
    calls[0]?.reject(new ApiError(409, 'Revision conflict', { current_revision: 7 }));
    await settle();

    expect(controller.getState()).toMatchObject({ status: 'conflict', conflictRevision: 7 });

    controller.edit(draft('mine, edited'));
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS * 2);
    expect(calls).toHaveLength(1);
    expect(controller.getState().status).toBe('conflict');

    controller.overwrite();
    expect(calls[1]).toMatchObject({ draft: draft('mine, edited'), revision: 7 });

    calls[1]?.resolve(8);
    await settle();
    expect(controller.getState()).toMatchObject({
      status: 'saved',
      revision: 8,
      conflictRevision: null,
    });
  });

  it('discards local changes when reset to the latest server version', async () => {
    const { save, calls } = manualSave();
    const controller = create(save);

    controller.edit(draft('mine'));
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
    calls[0]?.reject(new ApiError(409, 'Revision conflict', { current_revision: 7 }));
    await settle();

    controller.reset(draft('theirs'), 7, 2_000);

    expect(controller.getDraft()).toEqual(draft('theirs'));
    expect(controller.getState()).toMatchObject({ status: 'saved', revision: 7 });
    expect(controller.hasUnsavedChanges()).toBe(false);
  });

  it('reports other failures, keeps the draft and retries on demand', async () => {
    const { save, calls } = manualSave();
    const controller = create(save);

    controller.edit(draft('offline text'));
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
    calls[0]?.reject(new ApiError(0, 'Cannot reach the server.'));
    await settle();

    expect(controller.getState()).toMatchObject({ status: 'error', revision: 3 });
    expect(controller.getState().error?.status).toBe(0);
    expect(controller.hasUnsavedChanges()).toBe(true);

    controller.retry();
    expect(calls[1]).toMatchObject({ draft: draft('offline text'), revision: 3 });
    calls[1]?.resolve(4);
    await settle();
    expect(controller.getState()).toMatchObject({ status: 'saved', error: null });
  });

  it('retries automatically on the next edit after a failure', async () => {
    const { save, calls } = manualSave();
    const controller = create(save);

    controller.edit(draft('a'));
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
    calls[0]?.reject(new ApiError(500, 'Internal Server Error'));
    await settle();

    controller.edit(draft('ab'));
    expect(controller.getState().status).toBe('error');
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);

    expect(calls[1]?.draft).toEqual(draft('ab'));
  });

  it('resolves whenSaved once pending edits reach the server', async () => {
    const { save, calls } = manualSave();
    const controller = create(save);
    const done = vi.fn();

    controller.edit(draft('pending'));
    void controller.whenSaved().then(done);
    expect(calls).toHaveLength(1);
    await settle();
    expect(done).not.toHaveBeenCalled();

    calls[0]?.resolve(4);
    await settle();
    expect(done).toHaveBeenCalled();
    await expect(controller.whenSaved()).resolves.toBeUndefined();
  });

  it('rejects whenSaved when saving fails', async () => {
    const { save, calls } = manualSave();
    const controller = create(save);

    controller.edit(draft('pending'));
    const saved = controller.whenSaved();
    calls[0]?.reject(new ApiError(500, 'Internal Server Error'));

    await expect(saved).rejects.toMatchObject({ status: 500 });
  });

  it('backs up every change and clears the backup once the server has it', async () => {
    const { save, calls } = manualSave();
    const backup = fakeBackup();
    const controller = create(save, backup);

    controller.edit(draft('first'));
    expect(backup.write).toHaveBeenLastCalledWith(draft('first'), 3);

    controller.flush();
    controller.edit(draft('second'));
    expect(backup.write).toHaveBeenLastCalledWith(draft('second'), 3);

    calls[0]?.resolve(4);
    await settle();
    expect(backup.write).toHaveBeenLastCalledWith(draft('second'), 4);
    expect(backup.clear).not.toHaveBeenCalled();

    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
    calls[1]?.resolve(5);
    await settle();
    expect(backup.clear).toHaveBeenCalledTimes(1);
  });

  it('keeps the backup when saving fails or conflicts', async () => {
    const { save, calls } = manualSave();
    const backup = fakeBackup();
    const controller = create(save, backup);

    controller.edit(draft('offline'));
    controller.flush();
    calls[0]?.reject(new ApiError(0, 'Cannot reach the server.'));
    await settle();

    expect(controller.getState().status).toBe('error');
    expect(backup.clear).not.toHaveBeenCalled();
  });

  it('restores a draft on top of the revision it was based on, so a newer server text conflicts', async () => {
    const { save, calls } = manualSave();
    const controller = create(save);

    controller.restoreDraft(draft('from yesterday'), 2);
    expect(controller.getState()).toMatchObject({ status: 'dirty', revision: 2 });

    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
    expect(calls[0]).toMatchObject({ draft: draft('from yesterday'), revision: 2 });
    calls[0]?.reject(new ApiError(409, 'Revision conflict', { current_revision: 3 }));
    await settle();

    expect(controller.getState()).toMatchObject({ status: 'conflict', conflictRevision: 3 });
  });

  it('discards local changes without saving them and drops the backup', () => {
    const { save, calls } = manualSave();
    const backup = fakeBackup();
    const controller = create(save, backup);

    controller.edit(draft('throw away'));
    controller.discard();
    controller.flush();

    expect(calls).toHaveLength(0);
    expect(controller.getDraft()).toEqual(initial);
    expect(controller.hasUnsavedChanges()).toBe(false);
    expect(backup.clear).toHaveBeenCalled();
  });

  it.each([403, 404])(
    'stops autosaving after a %d and keeps the draft backed up',
    async (status) => {
      const { save, calls } = manualSave();
      const backup = fakeBackup();
      const controller = create(save, backup);

      controller.edit(draft('mine'));
      controller.flush();
      calls[0]?.reject(new ApiError(status, 'User has no access to this project'));
      await settle();

      expect(controller.getState()).toMatchObject({ status: 'lost' });
      expect(controller.getState().error?.status).toBe(status);

      controller.edit(draft('mine, more'));
      controller.retry();
      vi.advanceTimersByTime(AUTOSAVE_DELAY_MS * 2);
      expect(calls).toHaveLength(1);
      expect(backup.write).toHaveBeenLastCalledWith(draft('mine, more'), 3);
      await expect(controller.whenSaved()).rejects.toMatchObject({ status });
    },
  );

  it('can be told that access was lost by another request', () => {
    const { save, calls } = manualSave();
    const controller = create(save);

    controller.edit(draft('typing'));
    controller.markLost(new ApiError(404, 'Page not found'));
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);

    expect(calls).toHaveLength(0);
    expect(controller.getState().status).toBe('lost');
    expect(controller.isIdle()).toBe(false);
  });

  describe('acceptServerVersion', () => {
    it('replaces everything while nothing is unsaved', () => {
      const { save } = manualSave();
      const controller = create(save);

      expect(controller.acceptServerVersion({ title: 'New', content: 'Theirs' }, 5, 9)).toBe(
        'replaced',
      );
      expect(controller.getDraft()).toEqual({ title: 'New', content: 'Theirs' });
      expect(controller.getState()).toMatchObject({ status: 'saved', revision: 5, savedAt: 9 });
    });

    it('takes over a title-only change and keeps unsaved text', async () => {
      const { save, calls } = manualSave();
      const backup = fakeBackup();
      const controller = create(save, backup);
      controller.edit(draft('Hello, more text'));

      expect(controller.acceptServerVersion({ title: 'Renamed', content: 'Hello' }, 4, 9)).toBe(
        'title',
      );
      expect(controller.getDraft()).toEqual({ title: 'Renamed', content: 'Hello, more text' });
      expect(controller.getState()).toMatchObject({ status: 'dirty', revision: 4 });
      expect(backup.write).toHaveBeenLastCalledWith(
        { title: 'Renamed', content: 'Hello, more text' },
        4,
      );

      vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
      expect(calls[0]).toMatchObject({
        draft: { title: 'Renamed', content: 'Hello, more text' },
        revision: 4,
      });
      calls[0]?.resolve(5);
      await settle();
      expect(controller.getState()).toMatchObject({ status: 'saved', revision: 5 });
    });

    it('is saved again when the rename was the only local change', () => {
      const { save, calls } = manualSave();
      const controller = create(save);
      controller.edit({ title: 'Local title', content: 'Hello' });

      expect(controller.acceptServerVersion({ title: 'Tree title', content: 'Hello' }, 4, 9)).toBe(
        'title',
      );
      vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);

      expect(controller.getState()).toMatchObject({ status: 'saved', revision: 4 });
      expect(calls).toHaveLength(0);
    });

    it('ignores a server change to the text while there are local edits', () => {
      const { save } = manualSave();
      const controller = create(save);
      controller.edit(draft('mine'));

      expect(controller.acceptServerVersion({ title: 'Notes', content: 'theirs' }, 4, 9)).toBe(
        'ignored',
      );
      expect(controller.getDraft()).toEqual(draft('mine'));
      expect(controller.getState().revision).toBe(3);
    });

    it('ignores older revisions, requests in flight and conflicts', async () => {
      const { save, calls } = manualSave();
      const controller = create(save);
      const renamed = { title: 'Renamed', content: 'Hello' };

      expect(controller.acceptServerVersion(renamed, 3, 9)).toBe('ignored');

      controller.edit(draft('typing'));
      controller.flush();
      expect(controller.acceptServerVersion(renamed, 4, 9)).toBe('ignored');

      calls[0]?.reject(new ApiError(409, 'Revision conflict', { current_revision: 4 }));
      await settle();
      expect(controller.acceptServerVersion(renamed, 4, 9)).toBe('ignored');
      expect(controller.getState().status).toBe('conflict');
    });
  });

  it('notifies subscribers about state changes', () => {
    const { save } = manualSave();
    const controller = create(save);
    const listener = vi.fn();
    controller.subscribe(listener);

    controller.edit(draft('changed'));

    expect(listener).toHaveBeenCalled();
    expect(controller.getState().status).toBe('dirty');
  });
});
