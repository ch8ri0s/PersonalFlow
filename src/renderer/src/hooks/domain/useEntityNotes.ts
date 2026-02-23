// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';

interface Note {
  id: string;
  content: string;
  createdAt: string;
  updatedAt?: string;
}

interface UseEntityNotesProps {
  entityId?: string;
  /** Story 3-4, Task 5: Callback when note is added/deleted (triggers lastInteraction refresh) */
  onInteractionChanged?: () => void;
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
  handleNoteUpdated: (noteId: string, content: string) => void;
  isUpdatingNote: boolean;
}

export const useEntityNotes = ({
  entityId,
  onInteractionChanged,
}: UseEntityNotesProps): UseEntityNotesReturn => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [isAddNoteDialogOpen, setIsAddNoteDialogOpen] = useState(false);
  const [isUpdatingNote, setIsUpdatingNote] = useState(false);

  const refreshNotes = useCallback(async () => {
    if (!entityId) return;

    setIsLoadingNotes(true);
    try {
      // Fetch notes using relation query API
      const relations = await window.kg.relation.query({
        from_entity_id: entityId,
        relation_type: 'has_note',
      });

      if (
        !relations.success ||
        !relations.data ||
        relations.data.length === 0
      ) {
        setNotes([]);
        return;
      }

      // Extract note IDs from relations for batch fetching
      const noteIds = relations.data.map(
        (rel: { to_entity_id: string }) => rel.to_entity_id
      );

      // Batch fetch all note entities in single IPC call (avoids N+1 query problem)
      const notesResult = await window.kg.entity.getBatch({ ids: noteIds });

      if (!notesResult.success || !notesResult.data) {
        setNotes([]);
        return;
      }

      const validNotes = notesResult.data;

      // Transform entities to Note format (snake_case → camelCase at IPC boundary)
      const fetchedNotes = validNotes.map((entity: any) => ({
        id: entity.id,
        content: entity.data?.content || '',
        createdAt:
          entity.created_at || entity.createdAt || new Date().toISOString(),
        updatedAt: entity.updated_at || entity.updatedAt,
      }));

      setNotes(fetchedNotes);
    } catch (error) {
      // Error is non-critical - notes will show as empty
      // Using console.error as this hook is renderer-only and logger may not be available
      if (process.env.NODE_ENV === 'development') {
        // eslint-disable-next-line no-console
        console.error('Failed to fetch notes:', error);
      }
      setNotes([]);
    } finally {
      setIsLoadingNotes(false);
    }
  }, [entityId]);

  const openAddNoteDialog = useCallback(() => {
    setIsAddNoteDialogOpen(true);
  }, []);

  const closeAddNoteDialog = useCallback(() => {
    setIsAddNoteDialogOpen(false);
  }, []);

  const handleNoteAdded = useCallback(
    async (note: Note) => {
      // Optimistically add note to UI
      setNotes((prev) => [note, ...prev]);
      closeAddNoteDialog();
      // Refresh to ensure consistency with backend
      await refreshNotes();
      // Story 3-4, Task 5: Notify that interaction changed (for lastInteraction refresh)
      onInteractionChanged?.();
    },
    [closeAddNoteDialog, refreshNotes, onInteractionChanged]
  );

  const handleNoteDeleted = useCallback((noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  }, []);

  const handleNoteUpdated = useCallback(
    async (noteId: string, content: string) => {
      setIsUpdatingNote(true);
      try {
        // Optimistically update note in UI
        setNotes((prev) =>
          prev.map((n) =>
            n.id === noteId
              ? { ...n, content, updatedAt: new Date().toISOString() }
              : n
          )
        );
        // Refresh to ensure consistency with backend
        await refreshNotes();
      } finally {
        setIsUpdatingNote(false);
      }
    },
    [refreshNotes]
  );

  return {
    notes,
    isLoadingNotes,
    refreshNotes,
    isAddNoteDialogOpen,
    openAddNoteDialog,
    closeAddNoteDialog,
    handleNoteAdded,
    handleNoteDeleted,
    handleNoteUpdated,
    isUpdatingNote,
  };
};
