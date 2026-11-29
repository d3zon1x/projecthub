import type { Member, Project } from '@/api/types';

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
