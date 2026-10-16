// SPDX-License-Identifier: EUPL-1.2
/**
 * NoteEditorDialog Component
 *
 * Large dialog for creating and editing notes with TipTap rich text editor.
 * Used by both Contact and Company detail views.
 *
 * Story 17.1
 */
import React, { useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Button,
  Label,
} from '../ui';
import { useToast } from '../../hooks/app/useToast';
import { logger } from '../../utils/logger';
import { NoteEditor } from '../Notes/NoteEditor';
import { entityInvokeClient, contactClient } from '../../ipc/clients';

export interface NoteData {
  id: string;
  content: string;
  title?: string;
  format?: 'plain' | 'markdown';
  createdAt: string;
  updatedAt?: string;
}

interface NoteEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityId: string;
  entityType: string;
  entityName?: string;
  /** Note to edit — if provided, dialog opens in edit mode */
  editNote?: NoteData | null;
  onNoteAdded?: (note: NoteData) => void;
  onNoteUpdated?: (noteId: string, content: string, title?: string) => void;
  /** Story 49.3 — lets the host choose where focus lands when the dialog closes. */
  onCloseAutoFocus?: (event: Event) => void;
  'data-testid'?: string;
}

/**
 * Auto-generate a title from the first line of markdown content.
 * Strips markdown syntax and truncates to 60 chars.
 */
function autoGenerateTitle(content: string): string {
  const firstLine = content.split('\n')[0] || '';
  const stripped = firstLine.replaceAll(/[#*_~`>[\]]/g, '').trim();
  if (!stripped) return '';
  return stripped.length > 60 ? stripped.substring(0, 60) + '...' : stripped;
}

function getDialogDescription(
  isEditMode: boolean,
  entityName: string | undefined,
  t: (key: string) => string
): string {
  const base = isEditMode
    ? t('notes.editNoteDescription')
    : t('companies.notes.addNoteDescription');
  return entityName ? `${base} — ${entityName}` : base;
}

interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
}

interface SubmitEditOptions {
  editNote: NoteData;
  content: string;
  noteTitle: string;
  onOpenChange: (open: boolean) => void;
  onNoteUpdated?: (noteId: string, content: string, title?: string) => void;
  t: (key: string) => string;
  toast: ToastApi;
}

async function submitEditNote(opts: SubmitEditOptions): Promise<void> {
  const result = await entityInvokeClient.updateNote({
    noteId: opts.editNote.id,
    content: opts.content.trim(),
    title: opts.noteTitle,
    format: 'markdown',
  });

  if (!result.success) {
    throw new Error(
      result.error || opts.t('companies.notes.errorUpdatingNote')
    );
  }

  opts.toast.success(opts.t('companies.notes.noteUpdated'));
  opts.onOpenChange(false);
  opts.onNoteUpdated?.(opts.editNote.id, opts.content.trim(), opts.noteTitle);
}

interface SubmitCreateOptions {
  entityId: string;
  content: string;
  noteTitle: string;
  onOpenChange: (open: boolean) => void;
  onNoteAdded?: (note: NoteData) => void;
  resetForm: () => void;
  t: (key: string) => string;
  toast: ToastApi;
}

async function submitCreateNote(opts: SubmitCreateOptions): Promise<void> {
  const result = await contactClient.addNote({
    contactId: opts.entityId,
    content: opts.content.trim(),
    title: opts.noteTitle,
  });

  if (!result.success) {
    throw new Error(
      result.error || opts.t('companies.notes.errorCreatingNote')
    );
  }

  opts.toast.success(opts.t('companies.notes.noteCreated'));
  opts.resetForm();
  opts.onOpenChange(false);

  if (opts.onNoteAdded) {
    const noteData = result.data as any;
    opts.onNoteAdded({
      id: noteData.id,
      content: noteData.properties?.content || opts.content.trim(),
      title: noteData.properties?.title || opts.noteTitle,
      format: 'markdown',
      createdAt: noteData.createdAt || new Date().toISOString(),
    });
  }
}

export const NoteEditorDialog: React.FC<NoteEditorDialogProps> = ({
  open,
  onOpenChange,
  entityId,
  entityType,
  entityName,
  editNote,
  onNoteAdded,
  onNoteUpdated,
  onCloseAutoFocus,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isEditMode = !!editNote;

  const resetForm = useCallback(() => {
    setContent('');
    setTitle('');
  }, []);

  useEffect(() => {
    if (open && editNote) {
      setTitle(editNote.title || '');
      setContent(editNote.content || '');
    } else if (open) {
      resetForm();
    }
  }, [open, editNote, resetForm]);

  const handleContentChange = useCallback((markdown: string) => {
    setContent(markdown);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) {
      toast.error(t('forms.fieldRequired'));
      return;
    }

    const noteTitle = title.trim() || autoGenerateTitle(content);

    try {
      setIsSubmitting(true);
      if (isEditMode && editNote) {
        await submitEditNote({
          editNote,
          content,
          noteTitle,
          onOpenChange,
          onNoteUpdated,
          t,
          toast,
        });
      } else {
        await submitCreateNote({
          entityId,
          content,
          noteTitle,
          onOpenChange,
          onNoteAdded,
          resetForm,
          t,
          toast,
        });
      }
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error(isEditMode ? 'Error updating note' : 'Error creating note', {
        entityId,
        entityType,
        error: errorObj.message,
      });
      toast.error(errorObj.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-4xl h-[80vh] flex flex-col"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle>
            {isEditMode
              ? t('notes.editNoteTitle')
              : t('companies.notes.addNoteTitle')}
          </DialogTitle>
          <DialogDescription>
            {getDialogDescription(isEditMode, entityName, t)}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col flex-1 min-h-0 gap-4"
        >
          <div className="grid gap-2">
            <Label htmlFor="note-title">{t('notes.noteTitle')}</Label>
            <input
              id="note-title"
              type="text"
              placeholder={t('notes.noteTitlePlaceholder')}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              disabled={isSubmitting}
              data-testid="note-title-input"
            />
          </div>

          <div className="flex flex-col flex-1 min-h-0 gap-2">
            <Label htmlFor="note-content">
              {t('companies.notes.noteContent')}
            </Label>
            <div className="flex-1 min-h-0 overflow-hidden">
              <NoteEditor
                content={content}
                onChange={handleContentChange}
                autoFocus={!isEditMode}
                className="h-full [&_.ProseMirror]:min-h-full [&_.ProseMirror]:h-full [&_.ProseMirror]:overflow-y-auto"
                data-testid="note-content-editor"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                resetForm();
                onOpenChange(false);
              }}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting || !content.trim()}>
              {isSubmitting ? t('contacts.saving') : t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

/**
 * Backward-compatible alias for existing imports.
 * @deprecated Use NoteEditorDialog instead.
 */
export const AddNoteDialog = NoteEditorDialog;
