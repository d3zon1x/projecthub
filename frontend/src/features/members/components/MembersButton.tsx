import { Users } from 'lucide-react';
import { useState } from 'react';

import { useCurrentProject } from '@/features/projects/hooks/useCurrentProject';

import { useMembers } from '../hooks/useMembers';
import { MembersDialog } from './MembersDialog';

export function MembersButton() {
  const project = useCurrentProject();
  const members = useMembers(project.id);
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
        className="flex h-7 w-full items-center gap-2 rounded-sm px-2 text-text-muted hover:bg-hover hover:text-text"
      >
        <Users aria-hidden className="size-4" />
        <span className="flex-1 text-left">Members</span>
        {members.isSuccess && (
          <span className="text-sm text-text-faint">{members.data.length}</span>
        )}
      </button>
      <MembersDialog project={project} open={open} onOpenChange={setOpen} />
    </>
  );
}
