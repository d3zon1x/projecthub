/** Every TanStack Query key in one place, so invalidation can target a whole branch. */
export const queryKeys = {
  projects: ['projects'] as const,
  project: (projectId: number) => ['projects', projectId] as const,
  members: (projectId: number) => ['projects', projectId, 'members'] as const,
};
