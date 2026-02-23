// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';

interface Note {
  id: string;
  content: string;
  createdAt: string;
}

interface UseEntityNotesProps {
  entityId?: string;
  entityType: string;
  autoLoad?: boolean;
}

interface UseEntityNotesReturn {
  notes: Note[];
  isLoadingNotes: boolean;
  refreshNotes: () => Promise<void>;
  isAddNoteDialogOpen: boolean;
  openAddNoteDialog: () => void;
  closeAddNoteDialog: () => void;
  handleNoteAdded: (note: Note) => void;
  handleNoteDeleted: (noteId: string) => void;
}

export const useEntityNotes = ({
  entityId,
  entityType,
  autoLoad: _autoLoad = true,
}: UseEntityNotesProps): UseEntityNotesReturn => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [isAddNoteDialogOpen, setIsAddNoteDialogOpen] = useState(false);

  const refreshNotes = useCallback(async () => {
    if (!entityId) return;

    setIsLoadingNotes(true);
    try {
      // TODO: Fetch notes from backend
      // eslint-disable-next-line no-console
      console.log('Fetching notes for', { entityId, entityType });
      setNotes([]);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to fetch notes:', error);
    } finally {
      setIsLoadingNotes(false);
    }
  }, [entityId, entityType]);

  const openAddNoteDialog = useCallback(() => {
    setIsAddNoteDialogOpen(true);
  }, []);

  const closeAddNoteDialog = useCallback(() => {
    setIsAddNoteDialogOpen(false);
  }, []);

  const handleNoteAdded = useCallback(
    (note: Note) => {
      setNotes((prev) => [note, ...prev]);
      closeAddNoteDialog();
    },
    [closeAddNoteDialog]
  );

  const handleNoteDeleted = useCallback((noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  }, []);

  return {
    notes,
    isLoadingNotes,
    refreshNotes,
    isAddNoteDialogOpen,
    openAddNoteDialog,
    closeAddNoteDialog,
    handleNoteAdded,
    handleNoteDeleted,
  };
};
