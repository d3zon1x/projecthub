import { MembersButton } from '@/features/members/components/MembersButton';
import { PagesSection } from '@/features/pages/components/PagesSection';
import { ProjectSwitcher } from '@/features/projects/components/ProjectSwitcher';
import { SearchButton } from '@/features/search/components/SearchButton';
import { TrashButton } from '@/features/trash/components/TrashButton';

export function Sidebar() {
  return (
    <nav
      aria-label="Project"
      className="flex h-full w-sidebar shrink-0 flex-col border-r border-border bg-sidebar"
    >
      <div className="flex flex-col gap-2 p-2">
        <ProjectSwitcher />
        <SearchButton />
      </div>
      <PagesSection />
      <div className="border-t border-border p-2">
        <MembersButton />
        <TrashButton />
      </div>
    </nav>
  );
}
