import { errorMessage, isApiError } from '@/api/ApiError';
import type { AiRequest, AiTone } from '@/api/types';
import { PAGE_TITLE_MAX } from '@/features/pages/lib/limits';

export type RewriteAction = 'improve' | 'shorten' | 'expand' | 'fix_grammar';

export const REWRITE_LABELS: Record<RewriteAction, string> = {
  improve: 'Improve',
  shorten: 'Make shorter',
  expand: 'Make longer',
  fix_grammar: 'Fix grammar',
};

export const TONES: readonly { value: AiTone; label: string }[] = [
  { value: 'formal', label: 'Formal' },
  { value: 'casual', label: 'Casual' },
  { value: 'concise', label: 'Concise' },
];

export const LANGUAGES = ['English', 'Ukrainian', 'German', 'French', 'Spanish', 'Polish'] as const;

/** How much of the text before the cursor (or of the page, for a new subpage) is sent as context. */
export const CONTEXT_CHARS = 4000;

/** The server's limit for a custom instruction. */
export const INSTRUCTION_MAX = 500;

/** The heading of the result panel for a request. */
export function requestLabel(request: AiRequest): string {
  switch (request.action) {
    case 'change_tone':
      return `Tone: ${TONES.find((tone) => tone.value === request.options.tone)?.label ?? ''}`;
    case 'translate':
      return `Translate to ${request.options.language}`;
    case 'continue':
      return 'Continue writing';
    case 'summarize':
      return 'Summary';
    case 'custom':
      return request.instruction;
    case 'format':
      return 'Format this page';
    case 'generate_page':
      return 'New subpage';
    default:
      return REWRITE_LABELS[request.action];
  }
}

const TITLE_LINE = /^#[ \t]+(.+?)[ \t#]*$/;

/**
 * Split a generated page into its title (the first line, when it is a `#` heading) and its content.
 * Without a usable title the page is called "Untitled", as a new page from the tree would be.
 */
export function splitPageDraft(markdown: string): { title: string; content: string } {
  const text = markdown.trim();
  const newline = text.indexOf('\n');
  const firstLine = newline === -1 ? text : text.slice(0, newline);
  const title = TITLE_LINE.exec(firstLine)?.[1]?.trim();
  if (!title) return { title: 'Untitled', content: text };
  const content = newline === -1 ? '' : text.slice(newline + 1).trim();
  return { title: title.slice(0, PAGE_TITLE_MAX), content };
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
