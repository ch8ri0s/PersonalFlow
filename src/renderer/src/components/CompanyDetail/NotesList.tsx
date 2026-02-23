// SPDX-License-Identifier: EUPL-1.2
 
/* Notes list component with comprehensive note rendering */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Trash2, Calendar } from 'lucide-react';
import { Button, Badge } from '../ui';
import { Note } from '../../types/entities';
import { toast } from 'react-hot-toast';
import { logger } from '../../utils/logger';

interface NotesListProps {
  notes: Note[];
  isLoading: boolean;
  onNoteDeleted?: () => void;
  onAddNote?: () => void;
}

export const NotesList: React.FC<NotesListProps> = ({
  notes,
  isLoading,
  onNoteDeleted,
  onAddNote,
}) => {
  const { t } = useTranslation();

  const handleDeleteNote = async (noteId: string) => {
    const confirmed = window.confirm(t('companies.notes.confirmDeleteNote'));
    if (!confirmed) return;

    try {
      // Delete note entity
      const result = await window.kg.entity.delete({ id: noteId });

      if (!result.success) {
        throw new Error(result.error || t('companies.notes.errorDeletingNote'));
      }

      toast.success(t('companies.notes.noteDeleted'));

      if (onNoteDeleted) {
        onNoteDeleted();
      }
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Error deleting note', {
        noteId,
        error: errorObj.message,
      });
      toast.error(errorObj.message);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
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
            aria-label="Add your first note"
          >
            <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
            {t('companies.addNote')}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3" role="list" aria-label="Notes list">
      {notes.map((note) => (
        <div
          key={note.id}
          role="listitem"
          className="group relative p-4 rounded-lg border bg-card hover:bg-accent/50 transition-colors"
        >
          {/* Note Header */}
          <div className="flex items-start justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Calendar className="h-3 w-3" aria-hidden="true" />
              <time dateTime={note.createdAt}>
                {formatDate(note.createdAt)}
              </time>
              {note.updatedAt && note.updatedAt !== note.createdAt && (
                <Badge variant="secondary" className="text-xs">
                  Edited
                </Badge>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
              onClick={() => handleDeleteNote(note.id)}
              aria-label={`Delete note created on ${formatDate(note.createdAt)}`}
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
            </Button>
          </div>

          {/* Note Content */}
          <div className="text-sm whitespace-pre-wrap break-words">
            {note.content}
          </div>

          {/* Note Footer */}
          {note.source && (
            <div className="mt-2 pt-2 border-t">
              <span className="text-xs text-muted-foreground">
                Source: {note.source}
              </span>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
