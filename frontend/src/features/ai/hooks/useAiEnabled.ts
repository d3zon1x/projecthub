import { useFeatures } from '@/lib/useFeatures';

/** Whether the server has the AI assistant configured; AI entries stay hidden until it says so. */
export function useAiEnabled(): boolean {
  return useFeatures().ai;
}
