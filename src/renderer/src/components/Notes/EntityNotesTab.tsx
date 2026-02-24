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
import { FileText, Plus } from 'lucide-react';
import { NoteCard } from './NoteCard';

interface Note {
  id: string;
  content: string;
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
  onNoteUpdated?: (noteId: string, content: string) => void;
  onNoteUpdateError?: (error: string) => void;
  t: (key: string) => string;
}

export const EntityNotesTab: React.FC<EntityNotesTabProps> = ({
  notes,
  isLoadingNotes,
  onOpenAddNoteDialog,
  onNoteDeleted,
  onNoteUpdated,
  onNoteUpdateError,
  t,
}) => {
  // Delete confirmation dialog state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<Note | null>(null);

  // Edit state - track which note is being edited
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);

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

  const handleDeleteCancel = () => {
    setDeleteDialogOpen(false);
    setNoteToDelete(null);
  };

  const handleEditSave = async (noteId: string, content: string) => {
    const result = await window.kg.invoke('entity:updateNote', {
      noteId,
      content,
    });
    if (result.success) {
      if (onNoteUpdated) {
        onNoteUpdated(noteId, content);
      }
    } else {
      // Notify parent of error so it can show a toast
      if (onNoteUpdateError) {
        onNoteUpdateError(result.error || t('notes.editError'));
      }
    }
    setEditingNoteId(null);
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
          <Button onClick={onOpenAddNoteDialog}>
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
        <Button onClick={onOpenAddNoteDialog} size="sm">
          <Plus className="mr-2 h-4 w-4" />
          {t('contacts.addNote')}
        </Button>
      </div>

      {notes.map((note) => (
        <NoteCard
          key={note.id}
          note={note}
          isEditing={editingNoteId === note.id}
          onEditStart={() => setEditingNoteId(note.id)}
          onEditCancel={() => setEditingNoteId(null)}
          onEditSave={(content) => handleEditSave(note.id, content)}
          onDeleteClick={() => handleDeleteClick(note)}
          editDisabled={editingNoteId !== null}
          t={t}
        />
      ))}

      {/* Delete Confirmation Dialog */}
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
              onClick={handleDeleteCancel}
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
