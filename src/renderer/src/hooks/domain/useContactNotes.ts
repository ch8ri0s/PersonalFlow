// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactNotes Hook (Feature: 006-contact-details-page)
 *
 * Manages contact notes with CRUD operations:
 * - Fetch notes for a contact
 * - Add new notes
 * - Delete notes
 *
 * Uses native React state management pattern (matching project conventions).
 */
import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../app/useToast';
import type { ContactNote } from '../../types/domain/contact';
import { logger } from '../../utils/logger';

/**
 * Note response from IPC
 */
interface NoteResponse {
  success: boolean;
  data?: ContactNote | ContactNote[];
  error?: string;
}

/**
 * Hook options
 */
interface UseContactNotesOptions {
  /** Enable the query (default: true) */
  enabled?: boolean;
}

/**
 * Hook return type
 */
interface UseContactNotesResult {
  /** Notes for the contact */
  notes: ContactNote[];
  /** Loading state */
  isLoading: boolean;
  /** Error state */
  error: Error | null;
  /** Refetch notes */
  refetch: () => void;
  /** Add a new note */
  addNote: (content: string, title?: string) => Promise<void>;
  /** Delete a note */
  deleteNote: (noteId: string) => Promise<void>;
  /** Add note in progress */
  isAddingNote: boolean;
  /** Delete note in progress */
  isDeletingNote: boolean;
}

/**
 * Query keys for contact notes (for external cache invalidation)
 */
export const contactNotesKeys = {
  all: ['contact-notes'] as const,
  list: (contactId: string) => [...contactNotesKeys.all, contactId] as const,
};

/**
 * Transform backend note to frontend format
 */
function transformNote(note: Record<string, unknown>): ContactNote {
  const props = (note.properties as Record<string, unknown>) || {};
  return {
    id: note.id as string,
    contactId: (note.contact_id as string) || (note.contactId as string) || '',
    content: (props.content as string) || (note.content as string) || '',
    title: (props.title as string) || (note.title as string) || undefined,
    createdAt:
      (note.created_at as string) ||
      (note.createdAt as string) ||
      new Date().toISOString(),
    updatedAt: (note.updated_at as string) || (note.updatedAt as string),
  };
}

/**
 * useContactNotes - Fetch and manage contact notes
 *
 * @param contactId - Contact UUID
 * @param options - Hook options
 * @returns Notes data and operations
 *
 * @example
 * ```tsx
 * const { notes, addNote, deleteNote, isLoading } = useContactNotes(contactId);
 *
 * const handleAddNote = async () => {
 *   await addNote('Meeting went well', 'Follow-up');
 * };
 * ```
 */
export function useContactNotes(
  contactId: string | undefined,
  options: UseContactNotesOptions = {}
): UseContactNotesResult {
  const { t } = useTranslation();
  const toast = useToast();
  const { enabled = true } = options;

  // State
  const [notes, setNotes] = useState<ContactNote[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [isDeletingNote, setIsDeletingNote] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  /**
   * Fetch notes for contact
   */
  const loadNotes = useCallback(async () => {
    if (!contactId || !enabled) {
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const result = (await window.kg.invoke('contact:getNotes', {
        contactId,
      })) as NoteResponse;

      if (!result.success) {
        throw new Error(result.error || 'Failed to fetch notes');
      }

      const rawNotes = Array.isArray(result.data) ? result.data : [];

      // Transform and sort by created date (newest first)
      const transformedNotes = rawNotes
        .map((note) =>
          transformNote(note as unknown as Record<string, unknown>)
        )
        .sort((a, b) => {
          const dateA = new Date(a.createdAt).getTime();
          const dateB = new Date(b.createdAt).getTime();
          return dateB - dateA;
        });

      setNotes(transformedNotes);
      logger.debug('Contact notes loaded', {
        contactId,
        noteCount: transformedNotes.length,
      });
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Failed to load notes', {
        contactId,
        error: errorObj.message,
      });
      setError(errorObj);
    } finally {
      setIsLoading(false);
    }
  }, [contactId, enabled]);

  /**
   * Add a new note
   */
  const addNote = useCallback(
    async (content: string, title?: string) => {
      if (!contactId) {
        throw new Error('No contact ID');
      }

      setIsAddingNote(true);

      try {
        const result = (await window.kg.invoke('contact:addNote', {
          contactId,
          content,
          title,
        })) as NoteResponse;

        if (!result.success) {
          throw new Error(result.error || 'Failed to add note');
        }

        // Refetch notes to get the new one
        await loadNotes();

        toast.success(t('notes.addSuccess', 'Note added successfully'));
        logger.debug('Note added', { contactId, hasTitle: !!title });
      } catch (err) {
        const errorObj = err instanceof Error ? err : new Error(String(err));
        logger.error('Failed to add note', {
          contactId,
          error: errorObj.message,
        });
        toast.error(
          errorObj.message || t('notes.addError', 'Failed to add note')
        );
        throw errorObj;
      } finally {
        setIsAddingNote(false);
      }
    },
    [contactId, loadNotes, t, toast]
  );

  /**
   * Delete a note
   */
  const deleteNote = useCallback(
    async (noteId: string) => {
      setIsDeletingNote(true);

      try {
        const result = (await window.kg.invoke('contact:deleteNote', {
          noteId,
        })) as NoteResponse;

        if (!result.success) {
          throw new Error(result.error || 'Failed to delete note');
        }

        // Update local state
        setNotes((prev) => prev.filter((n) => n.id !== noteId));

        toast.success(t('notes.deleteSuccess', 'Note deleted successfully'));
        logger.debug('Note deleted', { noteId });
      } catch (err) {
        const errorObj = err instanceof Error ? err : new Error(String(err));
        logger.error('Failed to delete note', {
          noteId,
          error: errorObj.message,
        });
        toast.error(
          errorObj.message || t('notes.deleteError', 'Failed to delete note')
        );
        throw errorObj;
      } finally {
        setIsDeletingNote(false);
      }
    },
    [t, toast]
  );

  // Load notes on mount and when contactId changes
  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  return {
    notes,
    isLoading,
    error,
    refetch: loadNotes,
    addNote,
    deleteNote,
    isAddingNote,
    isDeletingNote,
  };
}
