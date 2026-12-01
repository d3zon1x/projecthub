import { useRef, useState, type RefObject } from 'react';
import { useNavigate } from 'react-router';

import type { AiRequest, FormatOptions } from '@/api/types';
import { toast } from '@/components/toastStore';
import type {
  EditorHandle,
  EditorSelection,
  ScreenPoint,
} from '@/features/editor/components/MarkdownEditor';
import { paddingAfter, paddingBefore } from '@/features/editor/lib/formatting';
import { useCreateDraftPage } from '@/features/pages/hooks/usePages';
import { pagePath } from '@/lib/paths';
import { modKeyLabel } from '@/lib/platform';

import { AiPanel, type InstructionTarget, type PageAction } from '../components/AiPanel';
import { AiResultPanel } from '../components/AiResultPanel';
import { EditorContextMenu, type EditorMenuActions } from '../components/EditorContextMenu';
import { FormatWithAiDialog } from '../components/FormatWithAiDialog';
import { SelectionToolbar } from '../components/SelectionToolbar';
import { CONTEXT_CHARS, splitPageDraft } from '../lib/aiRequests';
import { useAiEnabled } from './useAiEnabled';
import { useAiRun, type AiJob } from './useAiRun';

const TEXT_CHANGED =
  'The text changed while the AI was writing, so the result was not applied. Copy it, or select the text again and retry.';

const NO_SELECTION: EditorSelection = { from: 0, to: 0, text: '' };

interface AssistantOptions {
  pageId: number;
  projectId: number;
  pageIsEmpty: boolean;
  /** Open the page drawer on its AI tab. */
  openPanel: () => void;
}

/**
 * The editor's context menu and selection toolbar, and the AI tab of the page drawer. Returns the
 * handlers for `MarkdownEditor`, the elements to render over the editor and the AI tab's content.
 */
export function useEditorAssistant(
  editorRef: RefObject<EditorHandle | null>,
  { pageId, projectId, pageIsEmpty, openPanel }: AssistantOptions,
) {
  const aiEnabled = useAiEnabled();
  const navigate = useNavigate();
  const { run, start, cancel } = useAiRun(pageId);
  const createDraftPage = useCreateDraftPage(projectId);
  const [menu, setMenu] = useState<{ point: ScreenPoint; hasSelection: boolean } | null>(null);
  const [toolbarPoint, setToolbarPoint] = useState<ScreenPoint | null>(null);
  const [selection, setSelection] = useState<EditorSelection>(NO_SELECTION);
  const [target, setTarget] = useState<InstructionTarget>('auto');
  const [focusInstruction, setFocusInstruction] = useState(false);
  const [formatDialogOpen, setFormatDialogOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** Set when a menu entry moved focus to the AI panel, so closing the menu leaves it there. */
  const focusMovedToPanel = useRef(false);

  const editor = () => editorRef.current;

  const startJob = (job: AiJob) => {
    setNotice(null);
    editor()?.trackRange(job.placement === 'page' ? null : job.range);
    start(job);
    openPanel();
  };

  /** A request about the selected text, whose result replaces it. */
  const replaceSelection = (build: (text: string) => AiRequest) => {
    const current = editor()?.getSelection();
    if (!current || current.from === current.to) return;
    startJob({
      request: build(current.text),
      range: { from: current.from, to: current.to },
      original: current.text,
      placement: 'replace',
    });
  };

  /** A request about the whole page, whose result replaces it. */
  const replacePage = (build: (text: string) => AiRequest) => {
    const current = editor();
    if (!current) return;
    const range = { from: 0, to: current.getLength() };
    const original = current.getText(range.from, range.to);
    startJob({ request: build(original), range, original, placement: 'replace' });
  };

  /** A request for new text at `position`, with the text before it as context. */
  const writeAt = (position: number, build: (context: string) => AiRequest) => {
    const context = editor()?.getText(Math.max(0, position - CONTEXT_CHARS), position) ?? '';
    startJob({
      request: build(context),
      range: { from: position, to: position },
      original: '',
      placement: 'after',
    });
  };

  /** Continue after the cursor, or after the whole page when nothing comes before the cursor. */
  const continueWriting = () => {
    const current = editor();
    if (!current) return;
    if (current.getLength() === 0) {
      askForInstruction('cursor');
      return;
    }
    const { to } = current.getSelection();
    writeAt(to > 0 ? to : current.getLength(), (context) => ({
      action: 'continue',
      text: context,
    }));
  };

  const askForInstruction = (next: InstructionTarget) => {
    setTarget(next);
    setFocusInstruction(true);
    openPanel();
  };

  const runPageAction = (action: PageAction) => {
    const current = editor();
    if (!current) return;
    switch (action) {
      case 'continue':
        continueWriting();
        return;
      case 'summarize': {
        const text = current.getText(0, current.getLength());
        startJob({
          request: { action: 'summarize', text },
          range: { from: 0, to: 0 },
          original: '',
          placement: 'after',
        });
        return;
      }
      case 'format':
        setFormatDialogOpen(true);
        return;
      case 'fix_grammar':
        replacePage((text) => ({ action: 'fix_grammar', text }));
        return;
      case 'subpage':
        askForInstruction('subpage');
        return;
    }
  };

  const runFormat = (options: FormatOptions) => {
    setFormatDialogOpen(false);
    replacePage((text) => ({ action: 'format', text, options }));
  };

  /** The instruction box: a new subpage, text at the cursor, or a change to the selection or page. */
  const runInstruction = (instruction: string) => {
    const current = editor();
    if (!current) return;
    setTarget('auto');
    const { from, to } = current.getSelection();
    if (target === 'subpage') {
      startJob({
        request: {
          action: 'generate_page',
          instruction,
          text: current.getText(0, Math.min(current.getLength(), CONTEXT_CHARS)),
        },
        range: { from: 0, to: 0 },
        original: '',
        placement: 'page',
      });
    } else if (target === 'cursor' || (from === to && current.getLength() === 0)) {
      writeAt(to, (context) =>
        instruction
          ? { action: 'custom', text: context, instruction, options: { placement: 'insert' } }
          : { action: 'continue', text: context },
      );
    } else if (from !== to) {
      replaceSelection((text) => ({ action: 'custom', text, instruction }));
    } else {
      replacePage((text) => ({ action: 'custom', text, instruction }));
    }
  };

  /** Stop or put away the result and go back to writing. */
  const dismiss = () => {
    cancel();
    setNotice(null);
    editor()?.trackRange(null);
    editor()?.focus();
  };

  /** Apply the result as one edit (one undo step), unless the original text changed meanwhile. */
  const accept = () => {
    const current = editor();
    if (run.status !== 'done' || !current) return;
    const { job, result } = run;
    const range = current.trackedRange();
    if (!range || current.getText(range.from, range.to) !== job.original) {
      setNotice(TEXT_CHANGED);
      return;
    }
    if (job.placement === 'replace') {
      current.replaceRange(range.from, range.to, result);
    } else {
      const before = current.getText(Math.max(0, range.to - 2), range.to);
      const after = current.getText(range.to, Math.min(current.getLength(), range.to + 2));
      current.replaceRange(
        range.to,
        range.to,
        paddingBefore(before) + result + paddingAfter(after),
      );
    }
    dismiss();
  };

  const createPage = () => {
    if (run.status !== 'done') return;
    const draft = splitPageDraft(run.result);
    createDraftPage.mutate(
      { parentId: pageId, ...draft },
      {
        onSuccess: (page) => {
          cancel();
          void navigate(pagePath(projectId, page.id));
        },
      },
    );
  };

  const copyResult = async () => {
    if (run.status !== 'done') return;
    try {
      await navigator.clipboard.writeText(run.result);
      toast.success('Result copied');
    } catch {
      toast.error('Copying failed.');
    }
  };

  const copySelection = async (): Promise<boolean> => {
    const text = editor()?.getSelection().text ?? '';
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      toast.error(`The browser did not allow copying. Use ${modKeyLabel()}+C.`);
      return false;
    }
  };

  const menuActions: EditorMenuActions = {
    format: (command) => editor()?.applyFormat(command),
    insertBlock: (block) => editor()?.insertBlock(block),
    copy: () => void copySelection(),
    cut: () =>
      void copySelection().then((copied) => {
        if (copied) editor()?.insertText('');
      }),
    paste: () =>
      void navigator.clipboard.readText().then(
        (text) => editor()?.insertText(text),
        () => {
          toast.error(`The browser did not allow reading the clipboard. Use ${modKeyLabel()}+V.`);
        },
      ),
    rewrite: (action) => {
      replaceSelection((text) => ({ action, text }));
    },
    changeTone: (tone) => {
      replaceSelection((text) => ({ action: 'change_tone', text, options: { tone } }));
    },
    translate: (language) => {
      replaceSelection((text) => ({ action: 'translate', text, options: { language } }));
    },
    customInstruction: () => {
      focusMovedToPanel.current = true;
      askForInstruction('auto');
    },
    writeAtCursor: () => {
      focusMovedToPanel.current = true;
      askForInstruction('cursor');
    },
    continueWriting,
  };

  const openMenu = (point: ScreenPoint) => {
    setToolbarPoint(null);
    setMenu({ point, hasSelection: Boolean(editor()?.getSelection().text) });
  };

  const editorProps = {
    onContextMenu: openMenu,
    onSelectionChange: setSelection,
    onSelectionToolbar: setToolbarPoint,
    onAiLine: () => {
      if (!aiEnabled) return false;
      askForInstruction('cursor');
      return true;
    },
  };

  const overlay = (
    <>
      <EditorContextMenu
        point={menu?.point ?? null}
        hasSelection={menu?.hasSelection ?? false}
        aiEnabled={aiEnabled}
        actions={menuActions}
        onClose={() => {
          setMenu(null);
        }}
        onReturnFocus={() => {
          if (focusMovedToPanel.current) focusMovedToPanel.current = false;
          else editor()?.focus();
        }}
      />
      {toolbarPoint && !menu && (
        <SelectionToolbar
          point={toolbarPoint}
          aiEnabled={aiEnabled}
          onFormat={menuActions.format}
          onOpenMenu={openMenu}
        />
      )}
      <FormatWithAiDialog
        open={formatDialogOpen}
        onOpenChange={setFormatDialogOpen}
        onSubmit={runFormat}
      />
    </>
  );

  const panel = (
    <AiPanel
      selectedText={selection.text}
      pageIsEmpty={pageIsEmpty}
      target={target}
      focusInstruction={focusInstruction}
      onInstructionFocused={() => {
        setFocusInstruction(false);
      }}
      busy={run.status === 'writing' || createDraftPage.isPending}
      onPageAction={runPageAction}
      onRewrite={menuActions.rewrite}
      onChangeTone={menuActions.changeTone}
      onTranslate={menuActions.translate}
      onInstruction={runInstruction}
      onResetTarget={() => {
        setTarget('auto');
      }}
      result={
        run.status !== 'idle' && (
          <AiResultPanel
            run={run}
            notice={notice}
            onDismiss={dismiss}
            onAccept={accept}
            onRetry={() => {
              startJob({ ...run.job, range: editor()?.trackedRange() ?? run.job.range });
            }}
            onCopy={() => void copyResult()}
            onCreatePage={createPage}
            creatingPage={createDraftPage.isPending}
          />
        )
      }
    />
  );

  /** The drawer was closed: stop the request and forget the result. */
  const closePanel = () => {
    cancel();
    setNotice(null);
    setTarget('auto');
    setFocusInstruction(false);
    editor()?.trackRange(null);
  };

  return { aiEnabled, editorProps, overlay, panel, closePanel };
}
