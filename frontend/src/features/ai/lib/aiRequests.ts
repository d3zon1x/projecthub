import { errorMessage, isApiError } from '@/api/ApiError';
import type { AiRequest, AiTone } from '@/api/types';

export type RewriteAction = 'improve' | 'shorten' | 'expand' | 'fix_grammar';

export const REWRITE_LABELS: Record<RewriteAction, string> = {
  improve: 'Improve writing',
  shorten: 'Make shorter',
  expand: 'Make longer',
  fix_grammar: 'Fix spelling and grammar',
};

export const TONES: readonly { value: AiTone; label: string }[] = [
  { value: 'formal', label: 'Formal' },
  { value: 'casual', label: 'Casual' },
  { value: 'concise', label: 'Concise' },
];

export const LANGUAGES = ['English', 'Ukrainian', 'German', 'French', 'Spanish', 'Polish'] as const;

/** How much of the text before the cursor is sent as context for writing new text. */
export const CONTEXT_CHARS = 4000;

/** The heading of the result panel for a request. */
export function requestLabel(request: AiRequest): string {
  switch (request.action) {
    case 'change_tone':
      return `Tone: ${TONES.find((tone) => tone.value === request.options.tone)?.label ?? ''}`;
    case 'translate':
      return `Translate to ${request.options.language}`;
    case 'continue':
      return 'Continue writing';
    case 'custom':
      return request.options.instruction;
    case 'format':
      return 'Format with AI';
    default:
      return REWRITE_LABELS[request.action];
  }
}

/** New text written after existing text starts on a paragraph of its own. */
export function separatorBefore(textBefore: string): string {
  if (textBefore === '' || textBefore.endsWith('\n\n')) return '';
  return textBefore.endsWith('\n') ? '\n' : '\n\n';
}

/** What to tell the user when a request failed; the rate limit says how long to wait. */
export function aiErrorMessage(error: unknown): string {
  if (isApiError(error) && error.status === 429) {
    const seconds = error.body.retry_after_seconds;
    const wait = typeof seconds === 'number' ? `in ${seconds} s` : 'in a minute';
    return `You have used the AI assistant a lot in the last minute. Try again ${wait}.`;
  }
  return errorMessage(error);
}
