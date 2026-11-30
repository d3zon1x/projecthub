import { useEffect, useRef, useState } from 'react';

import type { AiRequest } from '@/api/types';
import type { TextRange } from '@/features/editor/components/MarkdownEditor';

import { aiErrorMessage } from '../lib/aiRequests';
import { streamAiAction } from '../lib/streamAi';

/** One AI request and where its result goes in the editor. */
export interface AiJob {
  request: AiRequest;
  /** The text the result replaces (`replace`) or is written after (`after`); tracked while the AI writes. */
  range: TextRange;
  /** The text in `range` when the job started; the result is applied only if it is still the same. */
  original: string;
  /** `page`: the result is a new subpage and the editor's text is not changed. */
  placement: 'replace' | 'after' | 'page';
}

export type AiRun =
  | { status: 'idle' }
  | { status: 'writing'; job: AiJob; text: string }
  | { status: 'done'; job: AiJob; result: string }
  | { status: 'failed'; job: AiJob; message: string };

/** Runs AI jobs one at a time: a new job or `cancel` aborts the request in flight. */
export function useAiRun(pageId: number) {
  const [run, setRun] = useState<AiRun>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const start = (job: AiJob) => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setRun({ status: 'writing', job, text: '' });
    streamAiAction(pageId, job.request, {
      signal: current.signal,
      onDelta: (piece) => {
        setRun((previous) =>
          previous.status === 'writing' && previous.job === job
            ? { ...previous, text: previous.text + piece }
            : previous,
        );
      },
    }).then(
      (result) => {
        if (!current.signal.aborted) setRun({ status: 'done', job, result });
      },
      (error: unknown) => {
        if (!current.signal.aborted) {
          setRun({ status: 'failed', job, message: aiErrorMessage(error) });
        }
      },
    );
  };

  /** Stop the request (the server stops the model too) and close the panel. */
  const cancel = () => {
    controller.current?.abort();
    controller.current = null;
    setRun({ status: 'idle' });
  };

  return { run, start, cancel };
}
