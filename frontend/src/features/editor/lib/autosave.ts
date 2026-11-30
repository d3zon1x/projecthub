import { ApiError, isApiError } from '@/api/ApiError';

/**
 * Autosave with optimistic locking, as a small state machine without React.
 *
 * - `edit()` records the latest draft and (re)starts a debounce timer.
 * - When the timer fires the draft is sent with the revision it is based on.
 * - Only one request is in flight; changes made meanwhile are sent right after it finishes.
 * - A `409` stops autosaving until the user resolves the conflict (`overwrite()` or `reset()`).
 * - A `403`/`404` means the page or project is gone for this user: saving stops for good (`lost`).
 * - Other failures wait for `retry()` or the next edit.
 * - Every unsaved draft is also written to a local backup, which is cleared once the server has it.
 */

export interface Draft {
  title: string;
  content: string;
}

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error' | 'lost';

export interface AutosaveState {
  status: SaveStatus;
  /** Revision the next save is based on. */
  revision: number;
  /** When the last save succeeded (epoch ms), or when the loaded page was last updated. */
  savedAt: number;
  /** The server's revision after a `409`. */
  conflictRevision: number | null;
  /** The last failure other than a conflict (for `lost`, the 403 or 404). */
  error: ApiError | null;
}

/** Sends a draft based on `revision`; resolves with the new revision. */
export type SaveFunction = (draft: Draft, revision: number) => Promise<number>;

export const AUTOSAVE_DELAY_MS = 1500;

/** Where unsaved drafts are kept in case the page is left or the save never succeeds. */
export interface DraftStore {
  write: (draft: Draft, baseRevision: number) => void;
  clear: () => void;
}

export interface AutosaveOptions {
  save: SaveFunction;
  /** The page as loaded from the server. */
  initial: Draft;
  revision: number;
  savedAt: number;
  backup: DraftStore;
  now?: () => number;
  delayMs?: number;
}

function sameDraft(a: Draft, b: Draft): boolean {
  return a.title === b.title && a.content === b.content;
}

export class AutosaveController {
  private state: AutosaveState;
  private saved: Draft;
  private current: Draft;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = false;
  /** The debounce fired (or a flush was asked for) while a request was in flight. */
  private queued = false;
  private readonly listeners = new Set<() => void>();
  private readonly save: SaveFunction;
  private readonly backup: DraftStore;
  private readonly now: () => number;
  private readonly delayMs: number;

  constructor(options: AutosaveOptions) {
    this.save = options.save;
    this.backup = options.backup;
    this.now = options.now ?? Date.now;
    this.delayMs = options.delayMs ?? AUTOSAVE_DELAY_MS;
    this.saved = options.initial;
    this.current = options.initial;
    this.state = {
      status: 'saved',
      revision: options.revision,
      savedAt: options.savedAt,
      conflictRevision: null,
      error: null,
    };
  }

  getState = (): AutosaveState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getDraft(): Draft {
    return this.current;
  }

  /** Local changes that the server does not have yet. */
  hasUnsavedChanges(): boolean {
    return this.inFlight || !sameDraft(this.current, this.saved);
  }

  edit(draft: Draft): void {
    this.current = draft;
    this.syncBackup();
    if (this.isStopped()) return;
    this.schedule();
    if (this.inFlight) return;
    if (sameDraft(draft, this.saved)) {
      this.clearTimer();
      this.update({ status: 'saved' });
    } else if (this.state.status !== 'error') {
      this.update({ status: 'dirty' });
    }
  }

  /** Save now (Ctrl+S, leaving the page). */
  flush(): void {
    if (this.isStopped()) return;
    this.clearTimer();
    if (this.inFlight) this.queued = true;
    else this.start();
  }

  retry(): void {
    this.flush();
  }

  /** Resolve a conflict by saving the local draft on top of the server's revision. */
  overwrite(): void {
    if (this.state.conflictRevision === null) return;
    this.update({ status: 'dirty', revision: this.state.conflictRevision, conflictRevision: null });
    this.syncBackup();
    this.start();
  }

  /**
   * Continue a draft recovered from the local backup. It keeps the revision it was based on, so if
   * the page changed on the server since, the next save reports a conflict instead of overwriting.
   */
  restoreDraft(draft: Draft, baseRevision: number): void {
    this.update({ revision: baseRevision });
    this.edit(draft);
  }

  /**
   * A newer version of the page reached the client from elsewhere (a rename in the tree, a restored
   * version). With nothing unsaved it replaces everything. With unsaved edits it is taken over only
   * if the server changed nothing but the title, which happens when the page is renamed in the
   * tree: the edits continue on top of the new revision. Any other change is left for the next
   * save to report as a conflict.
   */
  acceptServerVersion(
    server: Draft,
    revision: number,
    savedAt: number,
  ): 'replaced' | 'title' | 'ignored' {
    if (revision <= this.state.revision) return 'ignored';
    if (this.isIdle()) {
      this.reset(server, revision, savedAt);
      return 'replaced';
    }
    const titleOnly = server.content === this.saved.content;
    if (this.inFlight || this.isStopped() || !titleOnly) return 'ignored';
    this.saved = server;
    this.current = { ...this.current, title: server.title };
    this.update({ revision, savedAt });
    this.syncBackup();
    if (sameDraft(this.current, this.saved)) {
      this.clearTimer();
      this.update({ status: 'saved' });
    }
    return 'title';
  }

  /** Another request found the page or project inaccessible: stop saving, keep the draft. */
  markLost(error: ApiError): void {
    this.clearTimer();
    this.queued = false;
    this.update({ status: 'lost', error });
  }

  /** Drop local changes for good: nothing more is sent and the backup is removed. */
  discard(): void {
    this.reset(this.saved, this.state.revision, this.state.savedAt);
  }

  /** Replace everything with the server's version (initial load, "Reload latest", external changes). */
  reset(draft: Draft, revision: number, savedAt: number): void {
    this.clearTimer();
    this.queued = false;
    this.saved = draft;
    this.current = draft;
    this.backup.clear();
    this.update({ status: 'saved', revision, savedAt, conflictRevision: null, error: null });
  }

  /**
   * Save now and resolve once the server has everything; rejects if saving fails or conflicts.
   * Used before actions that read the page from the server, such as exporting it.
   */
  whenSaved(): Promise<void> {
    this.flush();
    return new Promise((resolve, reject) => {
      const check = () => {
        const { status } = this.state;
        if (status === 'saved' && !this.inFlight) {
          unsubscribe();
          resolve();
        } else if (status === 'conflict' || status === 'error' || status === 'lost') {
          unsubscribe();
          reject(this.state.error ?? new ApiError(409, 'Resolve the conflict first.'));
        }
      };
      const unsubscribe = this.subscribe(check);
      check();
    });
  }

  /** Whether the controller can accept a newer server version without losing anything. */
  isIdle(): boolean {
    return this.state.status === 'saved' && !this.inFlight;
  }

  /** Stop the pending debounce; a request already in flight still completes. */
  dispose(): void {
    this.clearTimer();
  }

  /** Conflicts wait for the user's decision; lost access never recovers. */
  private isStopped(): boolean {
    return this.state.status === 'conflict' || this.state.status === 'lost';
  }

  /** (Re)start the debounce; when it fires during a request, the save waits for that request. */
  private schedule(): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.inFlight) this.queued = true;
      else this.start();
    }, this.delayMs);
  }

  private start(): void {
    if (this.inFlight || sameDraft(this.current, this.saved)) {
      if (!this.inFlight) this.update({ status: 'saved' });
      return;
    }
    const draft = this.current;
    this.inFlight = true;
    this.queued = false;
    this.update({ status: 'saving', error: null });

    this.save(draft, this.state.revision).then(
      (revision) => {
        this.inFlight = false;
        this.saved = draft;
        this.update({ revision, savedAt: this.now() });
        this.syncBackup();
        this.afterRequest();
      },
      (error: unknown) => {
        this.inFlight = false;
        if (isApiError(error) && (error.status === 403 || error.status === 404)) {
          this.markLost(error);
          return;
        }
        if (isApiError(error) && error.status === 409 && error.currentRevision !== undefined) {
          this.clearTimer();
          this.queued = false;
          this.update({ status: 'conflict', conflictRevision: error.currentRevision });
          return;
        }
        const failure = isApiError(error) ? error : new ApiError(0, 'Saving failed.');
        this.update({ status: 'error', error: failure });
      },
    );
  }

  private afterRequest(): void {
    if (sameDraft(this.current, this.saved)) {
      this.clearTimer();
      this.queued = false;
      this.update({ status: 'saved' });
    } else if (this.queued) {
      this.start();
    } else {
      this.update({ status: 'dirty' });
      if (!this.timer) this.schedule();
    }
  }

  /** Keep the backup in step: the current draft while it differs from the server, nothing after. */
  private syncBackup(): void {
    if (sameDraft(this.current, this.saved) && !this.inFlight) this.backup.clear();
    else this.backup.write(this.current, this.state.revision);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private update(change: Partial<AutosaveState>): void {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => {
      listener();
    });
  }
}
