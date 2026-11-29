import type { Member, Page, PageSummary, Project } from '@/api/types';

export function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 1,
    name: 'Team handbook',
    description: 'How we work',
    role: 'owner',
    created_at: '2026-11-01T10:00:00Z',
    updated_at: '2026-11-20T10:00:00Z',
    ...overrides,
  };
}

export function makeMember(
  login: string,
  role: Member['role'] = 'participant',
  projectId = 1,
): Member {
  return { project_id: projectId, login, role };
}

export function makePage(
  id: number,
  parentId: number | null,
  position: number,
  title: string,
  overrides: Partial<PageSummary> = {},
): PageSummary {
  return {
    id,
    project_id: 1,
    parent_id: parentId,
    title,
    position,
    revision: 1,
    created_at: '2026-11-01T10:00:00Z',
    updated_at: '2026-11-01T10:00:00Z',
    ...overrides,
  };
}

export function withContent(page: PageSummary, content = ''): Page {
  return { ...page, content_md: content, created_by: 1, updated_by: 1 };
}
