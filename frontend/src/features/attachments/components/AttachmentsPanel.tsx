import {
  Download,
  FileText,
  Image,
  Paperclip,
  TextCursorInput,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';

import { errorMessage } from '@/api/ApiError';
import type { Attachment } from '@/api/types';
import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { IconButton } from '@/components/IconButton';
import { Skeleton } from '@/components/Skeleton';
import { toast } from '@/components/toastStore';
import { formatDateTime, formatRelativeTime } from '@/lib/time';

import {
  useAttachments,
  useDeleteAttachment,
  useDownloadAttachment,
} from '../hooks/useAttachments';
import { useFileUploads } from '../hooks/useFileUploads';
import { attachmentUrl } from '../lib/attachmentUrl';
import { ACCEPTED_EXTENSIONS, attachmentMarkdown, formatBytes, isImage } from '../lib/files';
import { UploadList } from './UploadList';

interface AttachmentsPanelProps {
  pageId: number;
  /** Insert Markdown that shows or links the file at the editor's cursor. */
  onInsert: (markdown: string) => void;
}

export function AttachmentsPanel({ pageId, onInsert }: AttachmentsPanelProps) {
  const attachments = useAttachments(pageId);
  const deleteAttachment = useDeleteAttachment(pageId);
  const download = useDownloadAttachment();
  const uploads = useFileUploads(pageId);
  const fileInput = useRef<HTMLInputElement>(null);
  const [toDelete, setToDelete] = useState<Attachment | null>(null);

  const handleDelete = () => {
    if (!toDelete) return;
    deleteAttachment.mutate(toDelete.id, {
      onSuccess: () => {
        toast.success(`${toDelete.filename} deleted`);
        setToDelete(null);
      },
      onError: (error) => {
        toast.error(errorMessage(error));
        setToDelete(null);
      },
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Button
          size="sm"
          onClick={() => {
            fileInput.current?.click();
          }}
        >
          <Upload aria-hidden className="size-3.5" />
          Upload files
        </Button>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={ACCEPTED_EXTENSIONS.join(',')}
          onChange={(event) => {
            uploads.uploadFiles([...(event.target.files ?? [])]);
            event.target.value = '';
          }}
        />
        <p className="text-sm text-text-faint">
          Images, PDF, text and Markdown. You can also paste or drop files into the editor.
        </p>
      </div>

      <UploadList items={uploads.items} onDismiss={uploads.dismiss} />

      {attachments.isPending && (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-10" />
          ))}
        </div>
      )}
      {attachments.isError && (
        <ErrorState
          message={errorMessage(attachments.error)}
          onRetry={() => void attachments.refetch()}
        />
      )}
      {attachments.isSuccess && attachments.data.length === 0 && (
        <EmptyState icon={Paperclip} title="No files attached" />
      )}
      {attachments.isSuccess && attachments.data.length > 0 && (
        <ul aria-label="Attachments" className="-mx-2 flex flex-col">
          {attachments.data.map((attachment) => {
            const Icon = isImage(attachment.content_type) ? Image : FileText;
            return (
              <li
                key={attachment.id}
                className="group flex items-center gap-2.5 rounded-sm px-2 py-1.5 hover:bg-hover"
              >
                <Icon aria-hidden className="size-4 shrink-0 text-text-faint" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-text">{attachment.filename}</p>
                  <p
                    className="text-sm text-text-faint"
                    title={formatDateTime(attachment.created_at)}
                  >
                    {formatBytes(attachment.size_bytes)} ·{' '}
                    {formatRelativeTime(attachment.created_at)}
                  </p>
                </div>
                <IconButton
                  icon={TextCursorInput}
                  label={`Insert ${attachment.filename} into the page`}
                  size="sm"
                  onClick={() => {
                    onInsert(attachmentMarkdown(attachment, attachmentUrl(attachment.id)));
                  }}
                />
                <IconButton
                  icon={Download}
                  label={`Download ${attachment.filename}`}
                  size="sm"
                  onClick={() => {
                    download.mutate({ attachmentId: attachment.id, filename: attachment.filename });
                  }}
                />
                <IconButton
                  icon={Trash2}
                  label={`Delete ${attachment.filename}`}
                  size="sm"
                  className="hover:text-danger"
                  onClick={() => {
                    setToDelete(attachment);
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) setToDelete(null);
        }}
        title="Delete file?"
        message={`${toDelete?.filename ?? ''} will be deleted. Images and links to it in the page will stop working.`}
        confirmLabel="Delete file"
        pending={deleteAttachment.isPending}
        onConfirm={handleDelete}
      />
    </div>
  );
}
