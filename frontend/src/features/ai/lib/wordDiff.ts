import { diffWordsWithSpace } from 'diff';

export interface DiffPart {
  kind: 'same' | 'added' | 'removed';
  text: string;
}

/** Word-level differences between the original text and the AI's result, in reading order. */
export function wordDiff(original: string, result: string): DiffPart[] {
  return diffWordsWithSpace(original, result).map((change) => ({
    kind: change.added ? 'added' : change.removed ? 'removed' : 'same',
    text: change.value,
  }));
}
