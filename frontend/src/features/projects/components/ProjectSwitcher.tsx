import { Check, ChevronsUpDown, LayoutGrid } from 'lucide-react';
import { useNavigate } from 'react-router';

import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from '@/components/Menu';

import { useCurrentProject } from '../hooks/useCurrentProject';
import { useProjects } from '../hooks/useProjects';
import { ProjectInitial } from './ProjectInitial';

export function ProjectSwitcher() {
  const project = useCurrentProject();
  const projects = useProjects();
  const navigate = useNavigate();

  return (
    <Menu>
      <MenuTrigger
        aria-label={`Project: ${project.name}. Switch project`}
        className="flex h-9 w-full items-center gap-2 rounded-sm px-1.5 text-left hover:bg-hover"
      >
        <ProjectInitial name={project.name} />
        <span className="min-w-0 flex-1 truncate font-medium text-text-strong">{project.name}</span>
        <ChevronsUpDown aria-hidden className="size-3.5 shrink-0 text-text-faint" />
      </MenuTrigger>
      <MenuContent className="w-60">
        <MenuLabel>Projects</MenuLabel>
        {projects.data?.map((item) => (
          <MenuItem
            key={item.id}
            icon={item.id === project.id ? Check : undefined}
            onSelect={() => {
              void navigate(`/projects/${item.id}`);
            }}
          >
            <span className={item.id === project.id ? undefined : 'pl-6'}>{item.name}</span>
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem
          icon={LayoutGrid}
          onSelect={() => {
            void navigate('/');
          }}
        >
          All projects
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
