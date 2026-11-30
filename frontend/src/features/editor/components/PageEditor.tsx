import { hashKey, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Columns2, Eye, FileCode, History, Paperclip } from 'lucide-react';
import {
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type MouseEvent,
} from 'react';

import { errorMessage, type ApiError } from '@/api/ApiError';
import type { Page } from '@/api/types';
import { IconButton } from '@/components/IconButton';
import { SegmentedControl, type SegmentOption } from '@/components/SegmentedControl';
import { toast } from '@/components/toastStore';
import { AiButton } from '@/features/ai/components/AiButton';
import { useAiChecking } from '@/features/ai/hooks/useAiEnabled';
import { useEditorAssistant } from '@/features/ai/hooks/useEditorAssistant';
import { UploadList } from '@/features/attachments/components/UploadList';
import { useFileUploads, type UploadItem } from '@/features/attachments/hooks/useFileUploads';
import { attachmentUrl } from '@/features/attachments/lib/attachmentUrl';
import { attachmentMarkdown } from '@/features/attachments/lib/files';
import { useCurrentUser } from '@/features/auth/hooks/useAuth';
import { MemberAvatars } from '@/features/members/components/MemberAvatars';
import { Breadcrumb } from '@/features/pages/components/Breadcrumb';
import { useExportPage, useExportPdf } from '@/features/pages/hooks/useMarkdownFiles';
import { pageQuery } from '@/features/pages/hooks/usePages';
import { useCurrentProject } from '@/features/projects/hooks/useCurrentProject';
import { ShareButton } from '@/features/shares/components/ShareButton';
import { isModKey, isShortcutBlocked } from '@/lib/dom';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

import { useAutosave } from '../hooks/useAutosave';
import { useCopyDraft } from '../hooks/useCopyDraft';
import type { DraftBackupRecord } from '../lib/draftBackup';
import { scrollRatio, scrollTopForRatio } from '../lib/scrollSync';
import { readEditMode, rememberEditMode, type ViewMode } from '../lib/viewMode';
import { AccessLostDialog, PageGone } from './AccessLostDialog';
import { ConflictDialog } from './ConflictDialog';
import { ExportMenu } from './ExportMenu';
import { MarkdownEditor, type CursorPosition, type EditorHandle } from './MarkdownEditor';
import { MarkdownPreview } from './MarkdownPreview';
import { PageDrawer, type DrawerTab } from './PageDrawer';
import { RestoreDraftDialog } from './RestoreDraftDialog';
import { SaveStatus } from './SaveStatus';
import { StatusBar } from './StatusBar';
import { TitleInput } from './TitleInput';
import { UnsavedChangesGuard } from './UnsavedChangesGuard';

const VIEW_MODES: readonly SegmentOption<ViewMode>[] = [
  { value: 'source', label: 'Source', icon: FileCode },
  { value: 'split', label: 'Split', icon: Columns2 },
  { value: 'preview', label: 'Preview', icon: Eye },
];

interface PageEditorProps {
  page: Page;
  /** A page that was just created opens for editing with its title selected. */
  isNew: boolean;
  /** Set when loading the page or its project later answered 403/404. */
  accessError?: ApiError | null;
}

export function PageEditor({ page, isNew, accessError = null }: PageEditorProps) {
  const queryClient = useQueryClient();
  const { userId } = useCurrentUser();
  const { controller, state, backup } = useAutosave(page, userId);
  const copyDraft = useCopyDraft(() => controller.getDraft());
  /** A draft on this device that differs from the server's text, offered for restoring once. */
  const [unsavedDraft, setUnsavedDraft] = useState<DraftBackupRecord | null>(() => {
    const stored = backup.read();
    const differs =
      stored !== null && (stored.title !== page.title || stored.content !== page.content_md);
    return differs ? stored : null;
  });
  const editorRef = useRef<EditorHandle>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const syncingPreview = useRef(false);
  const focusEditorAfterRender = useRef(false);
  const [mode, setMode] = useState<ViewMode>(() => (isNew ? readEditMode() : 'preview'));
  const [title, setTitle] = useState(page.title);
  const [content, setContent] = useState(page.content_md);
  const [cursor, setCursor] = useState<CursorPosition>({ line: 1, column: 1 });
  const [reloading, setReloading] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab | null>(null);
  const assistant = useEditorAssistant(editorRef, {
    pageId: page.id,
    projectId: page.project_id,
    pageIsEmpty: content.trim() === '',
    openPanel: () => {
      openAiPanel();
    },
  });
  const aiChecking = useAiChecking();
  const uploads = useFileUploads(page.id);
  const exportPage = useExportPage();
  const exportPdf = useExportPdf();
  const previewContent = useDeferredValue(content);
  const project = useCurrentProject();
  useDocumentTitle(title.trim() || 'Untitled', project.name);

  const showDraft = (title: string, content: string) => {
    setTitle(title);
    setContent(content);
    editorRef.current?.setValue(content);
  };

  const restoreDraft = (draft: DraftBackupRecord) => {
    setUnsavedDraft(null);
    controller.restoreDraft({ title: draft.title, content: draft.content }, draft.baseRevision);
    showDraft(draft.title, draft.content);
  };

  const showServerVersion = (latest: Page) => {
    controller.reset(
      { title: latest.title, content: latest.content_md },
      latest.revision,
      Date.parse(latest.updated_at),
    );
    showDraft(latest.title, latest.content_md);
  };

  // Newer versions reach the cache from elsewhere (a rename in the tree, a restored version). The
  // controller decides whether to show them: always when nothing is unsaved, and only the new title
  // when the page was renamed while there are unsaved edits.
  const adoptServerVersion = useEffectEvent((latest: Page) => {
    const outcome = controller.acceptServerVersion(
      { title: latest.title, content: latest.content_md },
      latest.revision,
      Date.parse(latest.updated_at),
    );
    if (outcome === 'replaced') showDraft(latest.title, latest.content_md);
    if (outcome === 'title') setTitle(latest.title);
  });
  useEffect(() => {
    const { queryKey } = pageQuery(page.id);
    const pageHash = hashKey(queryKey);
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.query.queryHash !== pageHash) return;
      const latest = queryClient.getQueryData(queryKey);
      if (latest) adoptServerVersion(latest);
    });
  }, [queryClient, page.id]);

  useEffect(() => {
    if (accessError) controller.markLost(accessError);
  }, [accessError, controller]);

  const changeMode = (next: ViewMode) => {
    setMode(next);
    if (next !== 'preview') rememberEditMode(next);
  };

  /** AI works on the editor's text and selection, so the editor is shown next to the panel. */
  const openAiPanel = () => {
    setDrawerTab('ai');
    if (mode === 'preview') changeMode(readEditMode());
  };

  const startEditing = () => {
    focusEditorAfterRender.current = true;
    changeMode(readEditMode());
  };

  useEffect(() => {
    if (focusEditorAfterRender.current && mode !== 'preview') {
      focusEditorAfterRender.current = false;
      editorRef.current?.focus();
    }
  }, [mode]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isModKey(event) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        controller.flush();
        return;
      }
      const plainE = event.key.toLowerCase() === 'e' && !isModKey(event) && !event.altKey;
      if (plainE && mode === 'preview' && !isShortcutBlocked(event.target)) {
        event.preventDefault();
        focusEditorAfterRender.current = true;
        setMode(readEditMode());
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [controller, mode]);

  const changeContent = (value: string) => {
    setContent(value);
    controller.edit({ title: controller.getDraft().title, content: value });
  };

  const changeTitle = (value: string) => {
    setTitle(value);
    const trimmed = value.trim();
    if (trimmed) controller.edit({ title: trimmed, content: controller.getDraft().content });
  };

  const handlePreviewClick = (event: MouseEvent) => {
    if (mode !== 'preview') return;
    const target = event.target as Element;
    if (target.closest('a, button, input')) return;
    if (window.getSelection()?.toString()) return;
    startEditing();
  };

  const syncPreviewTo = (ratio: number) => {
    const preview = previewRef.current;
    if (mode !== 'split' || !preview) return;
    syncingPreview.current = true;
    preview.scrollTop = scrollTopForRatio(preview, ratio);
  };

  const handlePreviewScroll = () => {
    if (syncingPreview.current) {
      syncingPreview.current = false;
      return;
    }
    if (mode === 'split' && previewRef.current) {
      editorRef.current?.scrollToRatio(scrollRatio(previewRef.current));
    }
  };

  const reloadLatest = async () => {
    setReloading(true);
    try {
      const latest = await queryClient.query({ ...pageQuery(page.id), staleTime: 0 });
      showServerVersion(latest);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setReloading(false);
    }
  };

  /** Uploads show as a placeholder in the text until the file is stored, then become a link. */
  const uploadIntoText = (files: File[], position: number) => {
    let insertAt = position;
    const placeholder = (item: UploadItem) => `![Uploading ${item.name}… #${item.id}]()`;
    uploads.uploadFiles(files, {
      onStart: (item) => {
        insertAt = editorRef.current?.insertText(`${placeholder(item)}\n`, insertAt) ?? insertAt;
      },
      onDone: (item, attachment) => {
        const markdown = attachmentMarkdown(attachment, attachmentUrl(attachment.id));
        editorRef.current?.replaceText(placeholder(item), markdown);
      },
      onFail: (item) => {
        editorRef.current?.replaceText(`${placeholder(item)}\n`, '');
      },
    });
  };

  const changeDrawerTab = (tab: DrawerTab | null) => {
    if (drawerTab === 'ai' && tab === null) assistant.closePanel();
    setDrawerTab(tab);
  };

  const insertMarkdown = (markdown: string) => {
    setDrawerTab(null);
    focusEditorAfterRender.current = true;
    if (mode === 'preview') changeMode(readEditMode());
    editorRef.current?.insertText(markdown);
  };

  /** Exports come from the server, so local edits are saved first. */
  const exportAfterSaving = async (start: () => void) => {
    try {
      await controller.whenSaved();
      start();
    } catch {
      toast.error('Save your changes before exporting.');
    }
  };

  const titleInput = (
    <TitleInput
      value={title}
      autoFocus={isNew}
      onChange={changeTitle}
      onSubmit={() => {
        if (mode === 'preview') startEditing();
        else editorRef.current?.focus();
      }}
    />
  );

  // Lost access only blocks the screen when there is unsaved text to rescue.
  const textAtRisk = controller.hasUnsavedChanges();
  if (state.status === 'lost' && state.error && !textAtRisk)
    return <PageGone error={state.error} />;

  return (
    <>
      <header
        className={clsx(
          'flex h-11 shrink-0 items-center gap-3 border-b border-border px-4',
          drawerTab && 'lg:mr-sheet',
        )}
      >
        <div className="min-w-0 flex-1">
          <Breadcrumb projectId={page.project_id} pageId={page.id} title={title} />
        </div>
        <SaveStatus
          state={state}
          onRetry={controller.retry.bind(controller)}
          onCopy={() => void copyDraft()}
        />
        <MemberAvatars />
        <ShareButton pageId={page.id} pageTitle={title} />
        <SegmentedControl
          label="View mode"
          value={mode}
          options={VIEW_MODES}
          onChange={changeMode}
        />
        <AiButton
          enabled={assistant.aiEnabled}
          checking={aiChecking}
          active={drawerTab === 'ai'}
          onOpen={openAiPanel}
        />
        <div className="flex">
          <ExportMenu
            busy={exportPage.isPending || exportPdf.isPending}
            onMarkdown={() =>
              void exportAfterSaving(() => {
                exportPage.mutate(page.id);
              })
            }
            onPdf={(includeSubpages) =>
              void exportAfterSaving(() => {
                exportPdf.mutate({ pageId: page.id, includeSubpages });
              })
            }
          />
          <IconButton
            icon={Paperclip}
            label="Attachments"
            onClick={() => {
              setDrawerTab('attachments');
            }}
          />
          <IconButton
            icon={History}
            label="Version history"
            onClick={() => {
              setDrawerTab('history');
            }}
          />
        </div>
      </header>

      <div className={clsx('relative flex min-h-0 flex-1', drawerTab && 'lg:mr-sheet')}>
        <div className="absolute right-4 bottom-4 z-10 w-72 max-w-[calc(100%-32px)]">
          <UploadList items={uploads.items} onDismiss={uploads.dismiss} />
        </div>
        {assistant.overlay}
        <section
          aria-label="Source"
          className={clsx(
            'min-h-0 min-w-0 flex-col bg-sidebar',
            mode === 'preview' ? 'hidden' : 'flex',
            mode === 'split' ? 'w-1/2 border-r border-border' : 'flex-1',
          )}
        >
          {mode === 'source' && <div className="px-8 pt-6 pb-2">{titleInput}</div>}
          <div className="min-h-0 flex-1">
            <MarkdownEditor
              ref={editorRef}
              initialValue={page.content_md}
              onChange={changeContent}
              onCursorChange={setCursor}
              onScroll={syncPreviewTo}
              onFiles={uploadIntoText}
              {...assistant.editorProps}
            />
          </div>
        </section>

        {mode !== 'source' && (
          <section
            aria-label="Preview"
            ref={previewRef}
            onScroll={handlePreviewScroll}
            onClick={handlePreviewClick}
            className={clsx(
              'min-h-0 min-w-0 flex-1 overflow-y-auto',
              mode === 'preview' && 'cursor-text',
            )}
          >
            <div className="mx-auto max-w-3xl px-10 pt-8 pb-24">
              <div className="mb-6">{titleInput}</div>
              <MarkdownPreview content={previewContent} />
            </div>
          </section>
        )}
      </div>

      <div className={clsx('shrink-0', drawerTab && 'lg:mr-sheet')}>
        <StatusBar state={state} content={previewContent} cursor={cursor} />
      </div>

      <PageDrawer
        tab={drawerTab}
        onTabChange={changeDrawerTab}
        pageId={page.id}
        revision={state.revision}
        isSaved={state.status === 'saved'}
        onInsert={insertMarkdown}
        aiPanel={assistant.aiEnabled ? assistant.panel : null}
      />

      {unsavedDraft && (
        <RestoreDraftDialog
          draft={unsavedDraft}
          serverRevision={page.revision}
          onRestore={() => {
            restoreDraft(unsavedDraft);
          }}
          onDiscard={() => {
            setUnsavedDraft(null);
            backup.clear();
          }}
        />
      )}

      <UnsavedChangesGuard
        controller={controller}
        enabled={state.status !== 'lost'}
        onCopy={() => void copyDraft()}
      />

      {state.status === 'lost' && state.error && textAtRisk && (
        <AccessLostDialog error={state.error} onCopy={() => void copyDraft()} />
      )}

      <ConflictDialog
        open={state.status === 'conflict'}
        reloading={reloading}
        onCopy={() => void copyDraft()}
        onReload={() => void reloadLatest()}
        onOverwrite={() => {
          controller.overwrite();
        }}
      />
    </>
  );
}
