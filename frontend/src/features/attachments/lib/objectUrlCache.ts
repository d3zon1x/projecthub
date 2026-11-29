interface Entry {
  promise: Promise<string>;
  users: number;
}

/**
 * Object URLs for downloaded attachments, shared by every image that shows the same file.
 * Each user `acquire`s and later `release`s an id; the URL is revoked when the last one lets go.
 */
export class ObjectUrlCache {
  private readonly entries = new Map<number, Entry>();

  constructor(
    private readonly load: (id: number) => Promise<Blob>,
    private readonly createUrl: (blob: Blob) => string = (blob) => URL.createObjectURL(blob),
    private readonly revokeUrl: (url: string) => void = (url) => {
      URL.revokeObjectURL(url);
    },
  ) {}

  acquire(id: number): Promise<string> {
    const existing = this.entries.get(id);
    if (existing) {
      existing.users += 1;
      return existing.promise;
    }
    const promise = this.load(id).then((blob) => this.createUrl(blob));
    const entry: Entry = { promise, users: 1 };
    this.entries.set(id, entry);
    promise.catch(() => {
      if (this.entries.get(id) === entry) this.entries.delete(id);
    });
    return promise;
  }

  release(id: number): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.users -= 1;
    if (entry.users > 0) return;
    this.entries.delete(id);
    entry.promise.then(this.revokeUrl, () => undefined);
  }
}
