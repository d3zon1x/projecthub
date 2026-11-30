import { ApiError } from '@/api/ApiError';
import { send } from '@/api/client';
import type { AiRequest } from '@/api/types';

import { ServerEventParser } from './sse';

const INTERRUPTED = 'The answer was interrupted. Try again.';

interface StreamOptions {
  signal: AbortSignal;
  /** Called with each piece of the answer while it is written. */
  onDelta: (text: string) => void;
}

interface EventData {
  text?: string;
  detail?: string;
}

/**
 * Run an AI action and resolve with the complete answer. Errors before the answer starts are normal
 * API errors; an `error` event or a stream that ends early rejects with an `ApiError` too.
 */
export async function streamAiAction(
  pageId: number,
  request: AiRequest,
  { signal, onDelta }: StreamOptions,
): Promise<string> {
  const response = await send(`/pages/${pageId}/ai`, { method: 'POST', body: request, signal });
  const reader = response.body?.getReader();
  if (!reader) throw new ApiError(0, INTERRUPTED);

  const decoder = new TextDecoder();
  const parser = new ServerEventParser();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    for (const event of parser.push(decoder.decode(value, { stream: true }))) {
      const data = JSON.parse(event.data) as EventData;
      if (event.event === 'delta') onDelta(data.text ?? '');
      if (event.event === 'done') return data.text ?? '';
      if (event.event === 'error') throw new ApiError(503, data.detail ?? INTERRUPTED);
    }
  }
  throw new ApiError(0, INTERRUPTED);
}
