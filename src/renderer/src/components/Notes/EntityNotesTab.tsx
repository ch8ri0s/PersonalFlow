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
import { FileText, Plus, Trash2 } from 'lucide-react';

interface Note {
  id: string;
  content: string;
  createdAt: string;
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
  t: (key: string) => string;
}

export const EntityNotesTab: React.FC<EntityNotesTabProps> = ({
  notes,
  isLoadingNotes,
  onOpenAddNoteDialog,
  onNoteDeleted,
  t,
}) => {
  // Delete confirmation dialog state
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

  const handleDeleteCancel = () => {
    setDeleteDialogOpen(false);
    setNoteToDelete(null);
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
        <Card key={note.id} data-testid={`note-card-${note.id}`}>
          <CardContent className="p-4">
            <div className="flex justify-between items-start gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-sm whitespace-pre-wrap">{note.content}</p>
                <p className="text-xs text-muted-foreground mt-2">
                  {new Date(note.createdAt).toLocaleDateString()}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive flex-shrink-0"
                onClick={() => handleDeleteClick(note)}
                aria-label={t('contacts.deleteNote')}
                data-testid={`note-delete-button-${note.id}`}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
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
