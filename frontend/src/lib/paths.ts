export function projectPath(projectId: number): string {
  return `/projects/${projectId}`;
}

export function pagePath(projectId: number, pageId: number): string {
  return `/projects/${projectId}/pages/${pageId}`;
}
