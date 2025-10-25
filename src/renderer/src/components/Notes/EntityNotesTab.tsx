import React from 'react';
import { Card, CardContent, Button } from '../../ui';
import { FileText, Plus } from 'lucide-react';

interface Note {
  id: string;
  content: string;
  created_at: string;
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
  t,
}) => {
  if (isLoadingNotes) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-muted-foreground">{t('contacts.loadingNotes')}</div>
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
        <Card key={note.id}>
          <CardContent className="p-4">
            <p className="text-sm whitespace-pre-wrap">{note.content}</p>
            <p className="text-xs text-muted-foreground mt-2">
              {new Date(note.created_at).toLocaleDateString()}
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
};
