import { Share2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/Button';

import { ShareDialog } from './ShareDialog';

export function ShareButton({ pageId, pageTitle }: { pageId: number; pageTitle: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Share2 aria-hidden className="size-3.5" />
        Share
      </Button>
      {open && (
        <ShareDialog pageId={pageId} pageTitle={pageTitle} open={open} onOpenChange={setOpen} />
      )}
    </>
  );
}
