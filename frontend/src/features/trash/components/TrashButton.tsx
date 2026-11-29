import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { useCurrentProject } from '@/features/projects/hooks/useCurrentProject';

import { useTrash } from '../hooks/useTrash';
import { TrashDialog } from './TrashDialog';

export function TrashButton() {
  const project = useCurrentProject();
  const trash = useTrash(project.id);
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
        <Trash2 aria-hidden className="size-4" />
        <span className="flex-1 text-left">Trash</span>
        {trash.isSuccess && <span className="text-sm text-text-faint">{trash.data.length}</span>}
      </button>
      <TrashDialog projectId={project.id} open={open} onOpenChange={setOpen} />
    </>
  );
}
