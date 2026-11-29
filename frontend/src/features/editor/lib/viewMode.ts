import { readStored, writeStored } from '@/lib/localStore';

export type ViewMode = 'source' | 'split' | 'preview';
export type EditMode = Exclude<ViewMode, 'preview'>;

const STORAGE_KEY = 'projecthub.editMode';

function isEditMode(value: unknown): value is EditMode {
  return value === 'source' || value === 'split';
}

/** The editing layout the user chose last; pages open in Preview and switch to it for editing. */
export function readEditMode(): EditMode {
  return readStored(STORAGE_KEY, isEditMode, 'split');
}

export function rememberEditMode(mode: EditMode): void {
  writeStored(STORAGE_KEY, mode);
}
