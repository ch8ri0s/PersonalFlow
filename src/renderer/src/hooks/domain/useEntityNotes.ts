// SPDX-License-Identifier: EUPL-1.2
/**
 * useEntityNotes Hook
 *
 * Manages note CRUD operations with optimistic updates for entity detail views.
 * Supports title, format flag, and updatedAt-descending sort order.
 * Provides editing state for NoteEditorDialog (create + edit modes).
 *
 * Story 17.1, Task 4.8 / 4.10 (enhanced from original)
 */
import { useState, useCallback } from 'react';
import { contactClient, entityInvokeClient } from '../../ipc/clients';

interface Note {
  id: string;
  content: string;
  title?: string;
  format?: 'plain' | 'markdown';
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
  /** @deprecated Use isNoteDialogOpen instead */
  isAddNoteDialogOpen: boolean;
  /** @deprecated Use openNoteDialog instead */
  openAddNoteDialog: () => void;
  /** @deprecated Use closeNoteDialog instead */
  closeAddNoteDialog: () => void;
  isNoteDialogOpen: boolean;
  editingNote: Note | null;
  openNoteDialog: () => void;
  openEditNoteDialog: (note: Note) => void;
  closeNoteDialog: () => void;
  handleNoteAdded: (note: Note) => void;
  handleNoteDeleted: (noteId: string) => void;
  handleNoteUpdated: (noteId: string, content: string, title?: string) => void;
  handleConvertToRichText: (noteId: string) => void;
  isUpdatingNote: boolean;
}

/**
 * Sort notes by updatedAt descending (most recent first).
 * Falls back to createdAt if updatedAt is not available.
 */
function sortNotesByRecent(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => {
    const dateA = new Date(a.updatedAt || a.createdAt).getTime();
    const dateB = new Date(b.updatedAt || b.createdAt).getTime();
    return dateB - dateA;
  });
}

export const useEntityNotes = ({
  entityId,
  onInteractionChanged,
}: UseEntityNotesProps): UseEntityNotesReturn => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [isNoteDialogOpen, setIsNoteDialogOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [isUpdatingNote, setIsUpdatingNote] = useState(false);

  const refreshNotes = useCallback(async () => {
    if (!entityId) return;

    setIsLoadingNotes(true);
    try {
      // Use contact:getNotes handler — handles relation query, batch fetch,
      // and content hydration from disk files in one IPC call
      const result = await contactClient.getNotes({
        contactId: entityId,
      });

      if (!result.success || !result.data || result.data.length === 0) {
        setNotes([]);
        return;
      }

      // Transform entities to Note format (contactClient transforms IPC
      // responses to camelCase, so snake_case fields are not present)
      const fetchedNotes: Note[] = result.data.map((entity: any) => ({
        id: entity.id,
        content: entity.data?.content || entity.properties?.content || '',
        title: entity.data?.title || entity.properties?.title || undefined,
        format: entity.data?.format || entity.properties?.format || 'plain',
        createdAt: entity.createdAt || new Date().toISOString(),
        updatedAt: entity.updatedAt,
      }));

      // Sort by updatedAt descending (most recent first) - AC #12
      setNotes(sortNotesByRecent(fetchedNotes));
    } catch (error) {
      // Error is non-critical - notes will show as empty
      if (process.env.NODE_ENV === 'development') {
        // eslint-disable-next-line no-console
        console.error('Failed to fetch notes:', error);
      }
      setNotes([]);
    } finally {
      setIsLoadingNotes(false);
    }
  }, [entityId]);

  const openNoteDialog = useCallback(() => {
    setEditingNote(null);
    setIsNoteDialogOpen(true);
  }, []);

  const openEditNoteDialog = useCallback((note: Note) => {
    setEditingNote(note);
    setIsNoteDialogOpen(true);
  }, []);

  const closeNoteDialog = useCallback(() => {
    setIsNoteDialogOpen(false);
    setEditingNote(null);
  }, []);

  const handleNoteAdded = useCallback(
    async (note: Note) => {
      // Optimistically add note to UI (prepend for most-recent-first)
      setNotes((prev) => [note, ...prev]);
      closeNoteDialog();
      // Refresh to ensure consistency with backend
      await refreshNotes();
      // Story 3-4, Task 5: Notify that interaction changed (for lastInteraction refresh)
      onInteractionChanged?.();
    },
    [closeNoteDialog, refreshNotes, onInteractionChanged]
  );

  const handleNoteDeleted = useCallback((noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  }, []);

  const handleNoteUpdated = useCallback(
    async (noteId: string, content: string, title?: string) => {
      setIsUpdatingNote(true);
      try {
        // Optimistically update note in UI
        setNotes((prev) =>
          sortNotesByRecent(
            prev.map((n) =>
              n.id === noteId
                ? {
                    ...n,
                    content,
                    title: title !== undefined ? title : n.title,
                    updatedAt: new Date().toISOString(),
                  }
                : n
            )
          )
        );
        closeNoteDialog();
        // Refresh to ensure consistency with backend
        await refreshNotes();
      } finally {
        setIsUpdatingNote(false);
      }
    },
    [refreshNotes, closeNoteDialog]
  );

  const handleConvertToRichText = useCallback(
    async (noteId: string) => {
      const note = notes.find((n) => n.id === noteId);
      if (!note || note.format === 'markdown') return;

      setIsUpdatingNote(true);
      try {
        await entityInvokeClient.updateNote({
          noteId,
          format: 'markdown',
        });

        setNotes((prev) =>
          prev.map((n) =>
            n.id === noteId
              ? {
                  ...n,
                  format: 'markdown' as const,
                  updatedAt: new Date().toISOString(),
                }
              : n
          )
        );

        await refreshNotes();
      } finally {
        setIsUpdatingNote(false);
      }
    },
    [notes, refreshNotes]
  );

  return {
    notes,
    isLoadingNotes,
    refreshNotes,
    // Backward-compatible aliases
    isAddNoteDialogOpen: isNoteDialogOpen,
    openAddNoteDialog: openNoteDialog,
    closeAddNoteDialog: closeNoteDialog,
    // New editing API
    isNoteDialogOpen,
    editingNote,
    openNoteDialog,
    openEditNoteDialog,
    closeNoteDialog,
    handleNoteAdded,
    handleNoteDeleted,
    handleNoteUpdated,
    handleConvertToRichText,
    isUpdatingNote,
  };
};
