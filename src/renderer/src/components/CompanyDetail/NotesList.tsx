// SPDX-License-Identifier: EUPL-1.2
/* Notes list component with title-based display */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Pencil, Trash2, Calendar, Plus } from 'lucide-react';
import {
  Button,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../ui';
import { logger } from '../../utils/logger';
import { contactClient } from '../../ipc/clients';
import { Note } from '../../types/entities';
import type { NoteData } from './AddNoteDialog';

interface NotesListProps {
  notes: Note[];
  isLoading: boolean;
  onNoteDeleted?: (noteId: string) => void;
  onAddNote?: () => void;
  onEditNote?: (note: NoteData) => void;
}

function formatNoteDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** Single note list item with edit/delete hover buttons */
const NoteListItem: React.FC<{
  note: Note;
  onEdit: (note: Note) => void;
  onDelete: (noteId: string) => void;
  t: (key: string) => string;
}> = ({ note, onEdit, onDelete, t }) => (
  <div
    role="listitem"
    tabIndex={0}
    className="group flex items-center justify-between gap-2 px-3 py-2.5 rounded-md hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors cursor-pointer"
    onClick={() => onEdit(note)}
    onKeyDown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onEdit(note);
      }
    }}
    data-testid={`note-item-${note.id}`}
  >
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <FileText
        className="h-4 w-4 text-muted-foreground flex-shrink-0"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">
          {note.title || t('notes.untitled')}
        </p>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Calendar className="h-3 w-3" aria-hidden="true" />
          <time dateTime={note.createdAt}>
            {formatNoteDate(note.updatedAt || note.createdAt)}
          </time>
          {note.updatedAt && note.updatedAt !== note.createdAt && (
            <span className="text-muted-foreground/70">
              ({t('notes.edited')})
            </span>
          )}
        </div>
      </div>
    </div>

    <div className="flex gap-1 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
      <Button
        variant="ghost"
        size="sm"
        className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
        onClick={(e) => {
          e.stopPropagation();
          onEdit(note);
        }}
        aria-label={t('notes.editNote')}
        data-testid={`note-edit-button-${note.id}`}
      >
        <Pencil className="h-3.5 w-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
        onClick={(e) => {
          e.stopPropagation();
          onDelete(note.id);
        }}
        aria-label={t('companies.notes.deleteNote')}
        data-testid={`note-delete-button-${note.id}`}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </div>
  </div>
);

export const NotesList: React.FC<NotesListProps> = ({
  notes,
  isLoading,
  onNoteDeleted,
  onAddNote,
  onEditNote,
}) => {
  const { t } = useTranslation();
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<string | null>(null);

  const handleEditClick = (note: Note) => {
    onEditNote?.({
      id: note.id,
      content: note.content,
      title: note.title,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
    });
  };

  const handleDeleteClick = (noteId: string) => {
    setNoteToDelete(noteId);
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!noteToDelete) return;

    try {
      const result = await contactClient.deleteNote({
        noteId: noteToDelete,
      });
      if (!result.success) {
        throw new Error(result.error || t('companies.notes.errorDeletingNote'));
      }
      onNoteDeleted?.(noteToDelete);
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Error deleting note', {
        noteId: noteToDelete,
        error: errorObj.message,
      });
    }
    setDeleteDialogOpen(false);
    setNoteToDelete(null);
  };

  if (isLoading) {
    return (
      <div
        className="flex items-center justify-center py-8"
        role="status"
        aria-live="polite"
      >
        <div className="text-sm text-muted-foreground">
          {t('common.loading')}
        </div>
      </div>
    );
  }

  if (notes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <FileText
          className="h-12 w-12 text-muted-foreground/50 mb-3"
          aria-hidden="true"
        />
        <p className="text-sm text-muted-foreground mb-2">
          {t('companies.notes.noNotes')}
        </p>
        <p className="text-xs text-muted-foreground mb-4">
          {t('companies.notes.addFirstNote')}
        </p>
        {onAddNote && (
          <Button
            variant="outline"
            size="sm"
            onClick={onAddNote}
            aria-label={t('companies.addNote')}
          >
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            {t('companies.addNote')}
          </Button>
        )}
      </div>
    );
  }

  return (
    <>
      <div
        className="space-y-1"
        role="list"
        aria-label={t('companies.notesTab')}
      >
        {notes.map((note) => (
          <NoteListItem
            key={note.id}
            note={note}
            onEdit={handleEditClick}
            onDelete={handleDeleteClick}
            t={t}
          />
        ))}
      </div>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent data-testid="note-delete-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('contacts.deleteNoteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('companies.notes.confirmDeleteNote')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setDeleteDialogOpen(false);
                setNoteToDelete(null);
              }}
              data-testid="note-delete-cancel"
            >
              {t('common.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="note-delete-confirm"
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
