/** Every TanStack Query key in one place, so invalidation can target a whole branch. */
export const queryKeys = {
  features: ['features'] as const,
  me: ['auth', 'me'] as const,
  /** Verifying is a one-time POST; a query deduplicates it (React runs effects twice in development). */
  emailVerification: (token: string) => ['auth', 'verify-email', token] as const,
  projects: ['projects'] as const,
  project: (projectId: number) => ['projects', projectId] as const,
  members: (projectId: number) => ['projects', projectId, 'members'] as const,
  invitations: (projectId: number) => ['projects', projectId, 'invitations'] as const,
  /** An invitation seen through its emailed link; not under `projects`, since the reader is no member yet. */
  invitationPreview: (token: string) => ['invitations', token] as const,
  pages: (projectId: number) => ['projects', projectId, 'pages'] as const,
  trash: (projectId: number) => ['projects', projectId, 'trash'] as const,
  search: (projectId: number, query: string) => ['projects', projectId, 'search', query] as const,
  page: (pageId: number) => ['pages', pageId] as const,
  attachments: (pageId: number) => ['pages', pageId, 'attachments'] as const,
  versions: (pageId: number) => ['pages', pageId, 'versions'] as const,
  version: (pageId: number, versionId: number) => ['pages', pageId, 'versions', versionId] as const,
  shareLinks: (pageId: number) => ['pages', pageId, 'shares'] as const,
  /** Pages opened through a share link, without signing in; `null` is the shared page itself. */
  sharedPage: (token: string, pageId: number | null) => ['shares', token, pageId] as const,
};
