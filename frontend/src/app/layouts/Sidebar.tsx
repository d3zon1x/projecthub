import { MembersButton } from '@/features/members/components/MembersButton';
import { ProjectSwitcher } from '@/features/projects/components/ProjectSwitcher';

export function Sidebar() {
  return (
    <nav
      aria-label="Project"
      className="flex h-full w-sidebar shrink-0 flex-col border-r border-border bg-sidebar"
    >
      <div className="p-2">
        <ProjectSwitcher />
      </div>
      <div className="min-h-0 flex-1" />
      <div className="border-t border-border p-2">
        <MembersButton />
      </div>
    </nav>
  );
}
