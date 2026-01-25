import { useState, useCallback } from 'react';

interface Note {
  id: string;
  content: string;
  created_at: string;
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
  entityType: _entityType,
  autoLoad: _autoLoad = true,
}: UseEntityNotesProps): UseEntityNotesReturn => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [isAddNoteDialogOpen, setIsAddNoteDialogOpen] = useState(false);

  const refreshNotes = useCallback(async () => {
    if (!entityId) return;

    setIsLoadingNotes(true);
    try {
      // Fetch notes using relation query API
      const relations = await window.kg.relation.query({
        from_entity_id: entityId,
        relation_type: 'has_note',
      });

      if (!relations.success || !relations.data || relations.data.length === 0) {
        setNotes([]);
        return;
      }

      // Get note entities by querying for Note type
      // Extract note IDs from relations
      const noteIds = relations.data.map((rel: { to_entity_id: string }) => rel.to_entity_id);

      // Fetch each note entity individually
      const notePromises = noteIds.map(async (noteId: string) => {
        const result = await window.kg.entity.get({ id: noteId });
        return result.success && result.data ? result.data : null;
      });

      const noteEntities = await Promise.all(notePromises);
      const validNotes = noteEntities.filter((entity): entity is any => entity !== null);

      // Transform entities to Note format
      const fetchedNotes = validNotes.map((entity: any) => ({
        id: entity.id,
        content: entity.data?.content || '',
        created_at: entity.created_at,
      }));

      setNotes(fetchedNotes);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to fetch notes:', error);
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
    },
    [closeAddNoteDialog, refreshNotes]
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
