import { ApiError, isApiError } from '@/api/ApiError';

/**
 * Autosave with optimistic locking, as a small state machine without React.
 *
 * - `edit()` records the latest draft and (re)starts a debounce timer.
 * - When the timer fires the draft is sent with the revision it is based on.
 * - Only one request is in flight; changes made meanwhile are sent right after it finishes.
 * - A `409` stops autosaving until the user resolves the conflict (`overwrite()` or `reset()`).
 * - Other failures wait for `retry()` or the next edit.
 */

export interface Draft {
  title: string;
  content: string;
}

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error';

export interface AutosaveState {
  status: SaveStatus;
  /** Revision the next save is based on. */
  revision: number;
  /** When the last save succeeded (epoch ms), or when the loaded page was last updated. */
  savedAt: number;
  /** The server's revision after a `409`. */
  conflictRevision: number | null;
  /** The last failure other than a conflict. */
  error: ApiError | null;
}

/** Sends a draft based on `revision`; resolves with the new revision. */
export type SaveFunction = (draft: Draft, revision: number) => Promise<number>;

export const AUTOSAVE_DELAY_MS = 1500;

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

  constructor(
    private readonly save: SaveFunction,
    initial: Draft,
    revision: number,
    savedAt: number,
    private readonly now: () => number = Date.now,
    private readonly delayMs: number = AUTOSAVE_DELAY_MS,
  ) {
    this.saved = initial;
    this.current = initial;
    this.state = { status: 'saved', revision, savedAt, conflictRevision: null, error: null };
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
    if (this.state.status === 'conflict') return;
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
    if (this.state.status === 'conflict') return;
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
    this.start();
  }

  /** Replace everything with the server's version (initial load, "Reload latest", external changes). */
  reset(draft: Draft, revision: number, savedAt: number): void {
    this.clearTimer();
    this.queued = false;
    this.saved = draft;
    this.current = draft;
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
        } else if (status === 'conflict' || status === 'error') {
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
        this.afterRequest();
      },
      (error: unknown) => {
        this.inFlight = false;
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
