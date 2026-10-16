// SPDX-License-Identifier: EUPL-1.2
import React, { useState } from 'react';
import {
  Card,
  CardContent,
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
import { FileText, Plus, Pencil, Trash2, Calendar } from 'lucide-react';
import type { NoteData } from '../CompanyDetail/AddNoteDialog';

interface Note {
  id: string;
  content: string;
  title?: string;
  format?: 'plain' | 'markdown';
  createdAt: string;
  updatedAt?: string;
}

interface EntityNotesTabProps {
  entityId: string;
  entityType: string;
  entityName: string;
  notes: Note[];
  isLoadingNotes: boolean;
  isAddNoteDialogOpen: boolean;
  onOpenAddNoteDialog: () => void;
  onCloseAddNoteDialog: () => void;
  onNoteAdded: (note: Note) => void;
  onNoteDeleted: (noteId: string) => void;
  onNoteUpdated?: (noteId: string, content: string, title?: string) => void;
  onNoteUpdateError?: (error: string) => void;
  onEditNote?: (note: NoteData) => void;
  t: (key: string) => string;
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
  onDelete: (note: Note) => void;
  t: (key: string) => string;
}> = ({ note, onEdit, onDelete, t }) => (
  <div
    role="listitem"
    className="group flex items-center justify-between gap-2 px-3 py-2.5 rounded-md hover:bg-accent/50 transition-colors cursor-pointer"
    onClick={() => onEdit(note)}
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
          onDelete(note);
        }}
        aria-label={t('contacts.deleteNote')}
        data-testid={`note-delete-button-${note.id}`}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </div>
  </div>
);

export const EntityNotesTab: React.FC<EntityNotesTabProps> = ({
  notes,
  isLoadingNotes,
  onOpenAddNoteDialog,
  onNoteDeleted,
  onEditNote,
  t,
}) => {
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<Note | null>(null);

  const handleDeleteClick = (note: Note) => {
    setNoteToDelete(note);
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = () => {
    if (noteToDelete) {
      onNoteDeleted(noteToDelete.id);
    }
    setDeleteDialogOpen(false);
    setNoteToDelete(null);
  };

  const handleEditClick = (note: Note) => {
    onEditNote?.({
      id: note.id,
      content: note.content,
      title: note.title,
      format: note.format,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
    });
  };

  if (isLoadingNotes) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-muted-foreground">
          {t('contacts.loadingNotes')}
        </div>
      </div>
    );
  }

  if (notes.length === 0) {
    return (
      <Card>
        <CardContent className="text-center py-12">
          <FileText className="h-12 w-12 mx-auto mb-3 text-muted-foreground/50" />
          <p className="text-muted-foreground mb-4">{t('contacts.noNotes')}</p>
          <Button
            onClick={onOpenAddNoteDialog}
            data-testid="entity-notes-add-button"
          >
            <Plus className="mr-2 h-4 w-4" />
            {t('contacts.addNote')}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="text-lg font-semibold">
          {t('contacts.notes')} ({notes.length})
        </h3>
        <Button
          onClick={onOpenAddNoteDialog}
          size="sm"
          data-testid="entity-notes-add-button"
        >
          <Plus className="mr-2 h-4 w-4" />
          {t('contacts.addNote')}
        </Button>
      </div>

      <div className="space-y-1" role="list" aria-label={t('contacts.notes')}>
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
              {t('contacts.deleteNoteConfirmation')}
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
    </div>
  );
};
