import * as Tabs from '@radix-ui/react-tabs';
import type { ReactNode } from 'react';

import { Modal } from '@/components/Modal';
import { AttachmentsPanel } from '@/features/attachments/components/AttachmentsPanel';
import { HistoryPanel } from '@/features/history/components/HistoryPanel';

export type DrawerTab = 'history' | 'attachments' | 'ai';

interface PageDrawerProps {
  tab: DrawerTab | null;
  onTabChange: (tab: DrawerTab | null) => void;
  pageId: number;
  revision: number;
  isSaved: boolean;
  onInsert: (markdown: string) => void;
  /** The AI tab's content, or `null` when the server has no AI. */
  aiPanel: ReactNode;
}

const TAB_TITLES: Record<DrawerTab, string> = {
  history: 'Version history',
  attachments: 'Attachments',
  ai: 'AI assistant',
};

const tabClasses =
  'h-8 border-b-2 border-transparent px-1 text-base text-text-muted hover:text-text data-[state=active]:border-accent data-[state=active]:text-text-strong';

/**
 * The right-hand sheet with the page's version history, attachments and AI assistant. It does not block
 * the editor, so text can be selected and edited while it is open.
 */
export function PageDrawer({
  tab,
  onTabChange,
  pageId,
  revision,
  isSaved,
  onInsert,
  aiPanel,
}: PageDrawerProps) {
  return (
    <Modal
      variant="sheet"
      modal={false}
      open={tab !== null}
      onOpenChange={(open) => {
        if (!open) onTabChange(null);
      }}
      title={tab ? TAB_TITLES[tab] : ''}
    >
      <Tabs.Root
        value={tab ?? 'history'}
        onValueChange={(value) => {
          onTabChange(value as DrawerTab);
        }}
      >
        <Tabs.List
          aria-label="Page panels"
          className="-mt-2 mb-4 flex gap-4 border-b border-border"
        >
          <Tabs.Trigger value="history" className={tabClasses}>
            History
          </Tabs.Trigger>
          <Tabs.Trigger value="attachments" className={tabClasses}>
            Attachments
          </Tabs.Trigger>
          {aiPanel && (
            <Tabs.Trigger value="ai" className={tabClasses}>
              AI
            </Tabs.Trigger>
          )}
        </Tabs.List>
        <Tabs.Content value="history" className="focus-visible:outline-none">
          <HistoryPanel pageId={pageId} revision={revision} isSaved={isSaved} />
        </Tabs.Content>
        <Tabs.Content value="attachments" className="focus-visible:outline-none">
          <AttachmentsPanel pageId={pageId} onInsert={onInsert} />
        </Tabs.Content>
        {aiPanel && (
          <Tabs.Content value="ai" className="focus-visible:outline-none">
            {aiPanel}
          </Tabs.Content>
        )}
      </Tabs.Root>
    </Modal>
  );
}
