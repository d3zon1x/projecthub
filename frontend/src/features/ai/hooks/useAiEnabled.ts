import { useFeatures, useFeaturesKnown } from '@/lib/useFeatures';

/** Whether the server has the AI assistant configured; AI entries stay hidden until it says so. */
export function useAiEnabled(): boolean {
  return useFeatures().ai;
}

/** Whether the server has answered yet; until then the AI button says it is checking. */
export function useAiChecking(): boolean {
  return !useFeaturesKnown();
}
