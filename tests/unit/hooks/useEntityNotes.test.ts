/**
 * Unit tests for useEntityNotes hook
 * Tests note fetching, adding, and deleting functionality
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
          entityType: 'Contact',
          autoLoad: false,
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
        createdAt: '2024-01-01T00:00:00Z',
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
          entityType: 'Contact',
          autoLoad: false,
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
          entityType: 'Contact',
          autoLoad: false,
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
          entityType: 'Contact',
          autoLoad: false,
        })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(mockRelationQuery).not.toHaveBeenCalled();
    });
  });

  describe('dialog state management', () => {
    it('should open and close add note dialog', () => {
      const { result } = renderHook(() =>
        useEntityNotes({
          entityId: mockEntityId,
          entityType: 'Contact',
          autoLoad: false,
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
          entityType: 'Contact',
          autoLoad: false,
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
  });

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
          entityType: 'Contact',
          autoLoad: false,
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
});
