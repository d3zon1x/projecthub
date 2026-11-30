import { createDraftBackup } from './draftBackup';

const draft = { title: 'Plan', content: 'Unsaved paragraph' };

describe('draft backup', () => {
  it('keeps one draft per user and page under its base revision', () => {
    const backup = createDraftBackup(1, 7, () => 5_000);

    backup.write(draft, 3);
    backup.write({ ...draft, content: 'Newer text' }, 4);

    expect(localStorage.getItem('projecthub.draft.1.7.3')).toBeNull();
    expect(JSON.parse(localStorage.getItem('projecthub.draft.1.7.4') ?? 'null')).toEqual({
      title: 'Plan',
      content: 'Newer text',
      baseRevision: 4,
      savedAt: 5_000,
    });
    expect(backup.read()).toMatchObject({ content: 'Newer text', baseRevision: 4 });
  });

  it('never shows one user the draft of another', () => {
    createDraftBackup(1, 7).write(draft, 3);

    expect(createDraftBackup(2, 7).read()).toBeNull();
    expect(createDraftBackup(1, 8).read()).toBeNull();
  });

  it('clears every revision of the page and ignores corrupt entries', () => {
    const backup = createDraftBackup(1, 7);
    backup.write(draft, 3);
    localStorage.setItem('projecthub.draft.1.7.9', '{not json');
    localStorage.setItem('projecthub.draft.1.70.2', JSON.stringify({ ...draft, baseRevision: 2 }));

    expect(backup.read()?.baseRevision).toBe(3);

    backup.clear();
    expect(backup.read()).toBeNull();
    expect(localStorage.getItem('projecthub.draft.1.70.2')).not.toBeNull();
  });
});
