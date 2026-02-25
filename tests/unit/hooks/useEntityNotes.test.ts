/**
 * Unit tests for useEntityNotes hook
 * Story 1.10: Add Observations to Entities
 * Story 17.1: Rich Notes with Markdown and Backlinks
 *
 * Tests note fetching, adding, deleting, updating, sorting, and format conversion.
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEntityNotes } from '../../../src/renderer/src/hooks/domain/useEntityNotes';

// Mock window.kg API
const mockRelationQuery = vi.fn();
const mockEntityGet = vi.fn();
const mockEntityGetBatch = vi.fn();
const mockEntityCreate = vi.fn();
const mockRelationCreate = vi.fn();
const mockInvoke = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();

  // Setup global window.kg mock
  global.window = {
    kg: {
      relation: {
        query: mockRelationQuery,
        create: mockRelationCreate,
      },
      entity: {
        get: mockEntityGet,
        getBatch: mockEntityGetBatch,
        create: mockEntityCreate,
      },
      invoke: mockInvoke,
    },
  } as any;
});

describe('useEntityNotes', () => {
  const mockEntityId = 'contact-123';
  const mockNote = {
    id: 'note-1',
    content: 'Test note content',
    createdAt: '2024-01-01T00:00:00Z',
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // refreshNotes
  // ═══════════════════════════════════════════════════════════════════════════

  describe('refreshNotes', () => {
    it('should fetch notes successfully', async () => {
      // Mock relation query returning one has_note relation
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      // Mock entity getBatch returning the notes (new batch API)
      mockEntityGetBatch.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: {
              content: 'Test note content',
            },
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      });

      const { result } = renderHook(() =>
        useEntityNotes({
          entityId: mockEntityId,
        })
      );

      expect(result.current.notes).toEqual([]);
      expect(result.current.isLoadingNotes).toBe(false);

      // Trigger refresh
      await act(async () => {
        await result.current.refreshNotes();
      });

      // Verify API calls
      expect(mockRelationQuery).toHaveBeenCalledWith({
        from_entity_id: mockEntityId,
        relation_type: 'has_note',
      });
      expect(mockEntityGetBatch).toHaveBeenCalledWith({ ids: ['note-1'] });

      // Verify notes were loaded
      expect(result.current.notes).toHaveLength(1);
      expect(result.current.notes[0]).toEqual({
        id: 'note-1',
        content: 'Test note content',
        title: undefined,
        format: 'plain',
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: undefined,
      });
    });

    it('should handle no notes', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [],
      });

      const { result } = renderHook(() =>
        useEntityNotes({
          entityId: mockEntityId,
        })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes).toEqual([]);
      expect(mockEntityGetBatch).not.toHaveBeenCalled();
    });

    it('should handle fetch errors gracefully', async () => {
      mockRelationQuery.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() =>
        useEntityNotes({
          entityId: mockEntityId,
        })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes).toEqual([]);
      expect(result.current.isLoadingNotes).toBe(false);
    });

    it('should skip fetch when entityId is undefined', async () => {
      const { result } = renderHook(() =>
        useEntityNotes({
          entityId: undefined,
        })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(mockRelationQuery).not.toHaveBeenCalled();
    });

    it('should extract title and format from entity data', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      mockEntityGetBatch.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: {
              content: '# Rich note',
              title: 'My Meeting Notes',
              format: 'markdown',
            },
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-02T12:00:00Z',
          },
        ],
      });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes[0]).toEqual({
        id: 'note-1',
        content: '# Rich note',
        title: 'My Meeting Notes',
        format: 'markdown',
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-02T12:00:00Z',
      });
    });

    it('should fall back to properties field when data field is absent', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      // Legacy format uses "properties" instead of "data"
      mockEntityGetBatch.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            properties: {
              content: 'Legacy note content',
              title: 'Legacy Title',
              format: 'plain',
            },
            created_at: '2024-03-01T00:00:00Z',
          },
        ],
      });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes[0].content).toBe('Legacy note content');
      expect(result.current.notes[0].title).toBe('Legacy Title');
      expect(result.current.notes[0].format).toBe('plain');
    });

    it('should default format to plain when not specified', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      mockEntityGetBatch.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: {
              content: 'No format field',
              // format not set
            },
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes[0].format).toBe('plain');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Sorting by updatedAt descending (Story 17.1, AC #12)
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Sorting by updatedAt descending', () => {
    it('should sort notes by updatedAt descending (most recent first)', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-old',
            relation_type: 'has_note',
          },
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-mid',
            relation_type: 'has_note',
          },
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-new',
            relation_type: 'has_note',
          },
        ],
      });

      mockEntityGetBatch.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'note-old',
            type: 'Note',
            data: { content: 'Old note' },
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-05T00:00:00Z',
          },
          {
            id: 'note-mid',
            type: 'Note',
            data: { content: 'Mid note' },
            created_at: '2024-01-03T00:00:00Z',
            updated_at: '2024-01-10T00:00:00Z',
          },
          {
            id: 'note-new',
            type: 'Note',
            data: { content: 'New note' },
            created_at: '2024-01-02T00:00:00Z',
            updated_at: '2024-01-15T00:00:00Z',
          },
        ],
      });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      // Most recently updated should be first
      expect(result.current.notes[0].id).toBe('note-new');
      expect(result.current.notes[1].id).toBe('note-mid');
      expect(result.current.notes[2].id).toBe('note-old');
    });

    it('should fall back to createdAt when updatedAt is not available', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-a',
            relation_type: 'has_note',
          },
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-b',
            relation_type: 'has_note',
          },
        ],
      });

      mockEntityGetBatch.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'note-a',
            type: 'Note',
            data: { content: 'Older' },
            created_at: '2024-01-01T00:00:00Z',
            // no updated_at
          },
          {
            id: 'note-b',
            type: 'Note',
            data: { content: 'Newer' },
            created_at: '2024-02-01T00:00:00Z',
            // no updated_at
          },
        ],
      });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      // note-b has later createdAt, should be first
      expect(result.current.notes[0].id).toBe('note-b');
      expect(result.current.notes[1].id).toBe('note-a');
    });

    it('should re-sort notes after handleNoteUpdated (updated note bubbles up)', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-2',
            relation_type: 'has_note',
          },
        ],
      });

      // First fetch: note-2 is more recently updated
      mockEntityGetBatch.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: { content: 'First note' },
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-01T00:00:00Z',
          },
          {
            id: 'note-2',
            type: 'Note',
            data: { content: 'Second note' },
            created_at: '2024-02-01T00:00:00Z',
            updated_at: '2024-02-01T00:00:00Z',
          },
        ],
      });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      // note-2 is more recent, should be first
      expect(result.current.notes[0].id).toBe('note-2');

      // Second fetch after update: note-1 now has the most recent updated_at
      mockEntityGetBatch.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: { content: 'Updated first note' },
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2026-02-25T00:00:00Z',
          },
          {
            id: 'note-2',
            type: 'Note',
            data: { content: 'Second note' },
            created_at: '2024-02-01T00:00:00Z',
            updated_at: '2024-02-01T00:00:00Z',
          },
        ],
      });

      // Update note-1
      await act(async () => {
        await result.current.handleNoteUpdated('note-1', 'Updated first note');
      });

      // After refresh with updated data, note-1 should be first
      expect(result.current.notes[0].id).toBe('note-1');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Dialog state management
  // ═══════════════════════════════════════════════════════════════════════════

  describe('dialog state management', () => {
    it('should open and close add note dialog', () => {
      const { result } = renderHook(() =>
        useEntityNotes({
          entityId: mockEntityId,
        })
      );

      expect(result.current.isAddNoteDialogOpen).toBe(false);

      act(() => {
        result.current.openAddNoteDialog();
      });

      expect(result.current.isAddNoteDialogOpen).toBe(true);

      act(() => {
        result.current.closeAddNoteDialog();
      });

      expect(result.current.isAddNoteDialogOpen).toBe(false);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // handleNoteAdded
  // ═══════════════════════════════════════════════════════════════════════════

  describe('handleNoteAdded', () => {
    it('should add note optimistically and refresh', async () => {
      // Setup mock for refresh
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      mockEntityGetBatch.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: { content: 'Test note' },
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      });

      const { result } = renderHook(() =>
        useEntityNotes({
          entityId: mockEntityId,
        })
      );

      // Add note
      await act(async () => {
        await result.current.handleNoteAdded(mockNote);
      });

      // Should close dialog
      expect(result.current.isAddNoteDialogOpen).toBe(false);

      // Should have refreshed and loaded note
      expect(result.current.notes).toHaveLength(1);
    });

    it('should call onInteractionChanged after adding note', async () => {
      const onInteractionChanged = vi.fn();
      mockRelationQuery.mockResolvedValue({ success: true, data: [] });

      const { result } = renderHook(() =>
        useEntityNotes({
          entityId: mockEntityId,
          onInteractionChanged,
        })
      );

      await act(async () => {
        await result.current.handleNoteAdded(mockNote);
      });

      expect(onInteractionChanged).toHaveBeenCalled();
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // handleNoteDeleted
  // ═══════════════════════════════════════════════════════════════════════════

  describe('handleNoteDeleted', () => {
    it('should remove note from state', async () => {
      // Setup initial notes
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      mockEntityGetBatch.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: { content: 'Test note' },
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      });

      const { result } = renderHook(() =>
        useEntityNotes({
          entityId: mockEntityId,
        })
      );

      // Load notes
      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes).toHaveLength(1);

      // Delete note
      act(() => {
        result.current.handleNoteDeleted('note-1');
      });

      expect(result.current.notes).toHaveLength(0);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // handleNoteUpdated (Story 17.1)
  // ═══════════════════════════════════════════════════════════════════════════

  describe('handleNoteUpdated', () => {
    it('should optimistically update note content and refresh', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      mockEntityGetBatch.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: { content: 'Original content', title: 'Title' },
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      // Update the note
      await act(async () => {
        await result.current.handleNoteUpdated(
          'note-1',
          'Updated content',
          'New Title'
        );
      });

      // isUpdatingNote should be properly managed
      expect(result.current.isUpdatingNote).toBe(false);
    });

    it('should update title when provided', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      // First fetch returns original
      mockEntityGetBatch.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: {
              content: 'Content',
              title: 'Old Title',
              format: 'markdown',
            },
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes[0].title).toBe('Old Title');

      // Second fetch after update returns updated data
      mockEntityGetBatch.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: {
              content: 'Content',
              title: 'New Title',
              format: 'markdown',
            },
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-02T00:00:00Z',
          },
        ],
      });

      await act(async () => {
        await result.current.handleNoteUpdated(
          'note-1',
          'Content',
          'New Title'
        );
      });

      expect(result.current.notes[0].title).toBe('New Title');
    });

    it('should set isUpdatingNote during update', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      let resolveRefresh: () => void;
      const refreshPromise = new Promise<void>((resolve) => {
        resolveRefresh = resolve;
      });

      mockEntityGetBatch
        .mockResolvedValueOnce({
          success: true,
          data: [
            {
              id: 'note-1',
              type: 'Note',
              data: { content: 'Content' },
              created_at: '2024-01-01T00:00:00Z',
            },
          ],
        })
        .mockImplementationOnce(() =>
          refreshPromise.then(() => ({
            success: true,
            data: [
              {
                id: 'note-1',
                type: 'Note',
                data: { content: 'Updated' },
                created_at: '2024-01-01T00:00:00Z',
              },
            ],
          }))
        );

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      // Start update (don't await yet)
      let updatePromise: Promise<void>;
      act(() => {
        updatePromise = result.current.handleNoteUpdated('note-1', 'Updated');
      });

      // During update, isUpdatingNote should be true
      expect(result.current.isUpdatingNote).toBe(true);

      // Resolve and clean up
      await act(async () => {
        resolveRefresh!();
        await updatePromise!;
      });

      expect(result.current.isUpdatingNote).toBe(false);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // handleConvertToRichText (Story 17.1)
  // ═══════════════════════════════════════════════════════════════════════════

  describe('handleConvertToRichText', () => {
    it('should call entity:updateNote with format=markdown', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      mockEntityGetBatch.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: { content: 'Plain text note', format: 'plain' },
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      });

      mockInvoke.mockResolvedValue({ success: true, data: { id: 'note-1' } });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes[0].format).toBe('plain');

      await act(async () => {
        await result.current.handleConvertToRichText('note-1');
      });

      // Should call invoke with entity:updateNote
      expect(mockInvoke).toHaveBeenCalledWith('entity:updateNote', {
        noteId: 'note-1',
        format: 'markdown',
      });
    });

    it('should not convert a note that is already markdown', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      mockEntityGetBatch.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: { content: '# Markdown note', format: 'markdown' },
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      await act(async () => {
        await result.current.handleConvertToRichText('note-1');
      });

      // Should NOT call invoke because note is already markdown
      expect(mockInvoke).not.toHaveBeenCalled();
    });

    it('should not convert a note that does not exist', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [],
      });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      await act(async () => {
        await result.current.handleConvertToRichText('non-existent-note');
      });

      expect(mockInvoke).not.toHaveBeenCalled();
    });

    it('should optimistically update format to markdown in UI', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      // First call for initial load
      mockEntityGetBatch.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: { content: 'Plain note', format: 'plain' },
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      });

      // Second call after refresh
      mockEntityGetBatch.mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: { content: 'Plain note', format: 'markdown' },
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-02T00:00:00Z',
          },
        ],
      });

      mockInvoke.mockResolvedValue({ success: true, data: { id: 'note-1' } });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes[0].format).toBe('plain');

      await act(async () => {
        await result.current.handleConvertToRichText('note-1');
      });

      // After refresh, the note should be markdown
      expect(result.current.notes[0].format).toBe('markdown');
    });

    it('should set isUpdatingNote during conversion', async () => {
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: mockEntityId,
            to_entity_id: 'note-1',
            relation_type: 'has_note',
          },
        ],
      });

      let resolveInvoke: () => void;
      const invokePromise = new Promise<void>((resolve) => {
        resolveInvoke = resolve;
      });

      mockEntityGetBatch.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'note-1',
            type: 'Note',
            data: { content: 'Plain', format: 'plain' },
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      });

      mockInvoke.mockImplementation(() =>
        invokePromise.then(() => ({ success: true, data: { id: 'note-1' } }))
      );

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      // Start conversion
      let convertPromise: Promise<void>;
      act(() => {
        convertPromise = result.current.handleConvertToRichText('note-1');
      });

      expect(result.current.isUpdatingNote).toBe(true);

      await act(async () => {
        resolveInvoke!();
        await convertPromise!;
      });

      expect(result.current.isUpdatingNote).toBe(false);
    });
  });
});
