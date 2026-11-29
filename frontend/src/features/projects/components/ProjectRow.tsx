import { MoreHorizontal, Pencil, Trash2, Users } from 'lucide-react';
import { Link } from 'react-router';

import type { Project } from '@/api/types';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/Menu';
import { Tooltip } from '@/components/Tooltip';
import { formatDateTime, formatRelativeTime } from '@/lib/time';

import { ProjectInitial } from './ProjectInitial';
import { RoleBadge } from './RoleBadge';

export type ProjectAction = 'edit' | 'members' | 'delete';

interface ProjectRowProps {
  project: Project;
  onAction: (action: ProjectAction, project: Project) => void;
}

export function ProjectRow({ project, onAction }: ProjectRowProps) {
  return (
    <li className="group relative flex items-center gap-3 px-3 py-2.5 hover:bg-hover">
      <ProjectInitial name={project.name} />
      <div className="min-w-0 flex-1">
        <Link
          to={`/projects/${project.id}`}
          className="block truncate font-medium text-text-strong after:absolute after:inset-0 focus-visible:outline-none after:focus-visible:rounded-sm after:focus-visible:outline-2 after:focus-visible:outline-accent"
        >
          {project.name}
        </Link>
        <p className="truncate text-sm text-text-muted">
          {project.description || <span className="text-text-faint">No description</span>}
        </p>
      </div>
      <RoleBadge role={project.role} />
      <Tooltip content={formatDateTime(project.updated_at)}>
        <span className="relative hidden w-28 text-right text-sm text-text-faint sm:block">
          {formatRelativeTime(project.updated_at)}
        </span>
      </Tooltip>
      <Menu>
        <MenuTrigger
          aria-label={`Actions for ${project.name}`}
          className="relative flex size-7 items-center justify-center rounded-sm text-text-muted hover:bg-active hover:text-text"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem
            icon={Pencil}
            onSelect={() => {
              onAction('edit', project);
            }}
          >
            Edit
          </MenuItem>
          <MenuItem
            icon={Users}
            onSelect={() => {
              onAction('members', project);
            }}
          >
            Members
          </MenuItem>
          {project.role === 'owner' && (
            <>
              <MenuSeparator />
              <MenuItem
                icon={Trash2}
                tone="danger"
                onSelect={() => {
                  onAction('delete', project);
                }}
              >
                Delete
              </MenuItem>
            </>
          )}
        </MenuContent>
      </Menu>
    </li>
  );
}
