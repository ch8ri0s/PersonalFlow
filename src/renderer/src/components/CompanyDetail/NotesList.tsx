/* Notes list component with title-based display */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Pencil, Trash2, Calendar, Plus } from 'lucide-react';
import { Button } from '../ui';
import { toast } from 'react-hot-toast';
import { logger } from '../../utils/logger';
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

export const NotesList: React.FC<NotesListProps> = ({
  notes,
  isLoading,
  onNoteDeleted,
  onAddNote,
  onEditNote,
}) => {
  const { t } = useTranslation();

  const handleEditClick = (note: Note) => {
    if (onEditNote) {
      onEditNote({
        id: note.id,
        content: note.content,
        title: note.title,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
      });
    }
  };

  const handleDeleteClick = async (noteId: string) => {
    const confirmed = globalThis.confirm(
      t('companies.notes.confirmDeleteNote')
    );
    if (!confirmed) return;

    try {
      const result = await window.kg.invoke('contact:deleteNote', { noteId });
      if (!result.success) {
        throw new Error(result.error || t('companies.notes.errorDeletingNote'));
      }
      toast.success(t('companies.notes.noteDeleted'));
      if (onNoteDeleted) {
        onNoteDeleted(noteId);
      }
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Error deleting note', { noteId, error: errorObj.message });
      toast.error(errorObj.message);
    }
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
    <div className="space-y-1" role="list" aria-label={t('companies.notesTab')}>
      {notes.map((note) => (
        <div
          key={note.id}
          role="listitem"
          className="group flex items-center justify-between gap-2 px-3 py-2.5 rounded-md hover:bg-accent/50 transition-colors cursor-pointer"
          onClick={() => handleEditClick(note)}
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
                handleEditClick(note);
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
                handleDeleteClick(note.id);
              }}
              aria-label={t('companies.notes.deleteNote')}
              data-testid={`note-delete-button-${note.id}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
};
