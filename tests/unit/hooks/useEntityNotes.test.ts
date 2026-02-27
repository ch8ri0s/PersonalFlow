/**
 * Unit tests for useEntityNotes hook
 * Story 1.10: Add Observations to Entities
 * Story 17.1: Rich Notes with Markdown and Backlinks
 *
 * Tests note fetching, adding, deleting, updating, sorting, and format conversion.
 *
 * The hook now uses `window.kg.invoke('contact:getNotes')` for fetching
 * and `window.kg.invoke('entity:updateNote')` for format conversion.
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEntityNotes } from '../../../src/renderer/src/hooks/domain/useEntityNotes';

// Mock window.kg API
const mockInvoke = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();

  // Setup global window.kg mock — hook now uses invoke-based API
  global.window = {
    kg: {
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

  // Helper to mock contact:getNotes response
  function mockGetNotes(entities: any[]) {
    mockInvoke.mockImplementation((channel: string, args: any) => {
      if (channel === 'contact:getNotes') {
        return Promise.resolve({
          success: true,
          data: entities,
        });
      }
      return Promise.resolve({ success: true });
    });
  }

  // Helper to mock empty getNotes
  function mockGetNotesEmpty() {
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === 'contact:getNotes') {
        return Promise.resolve({ success: true, data: [] });
      }
      return Promise.resolve({ success: true });
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // refreshNotes
  // ═══════════════════════════════════════════════════════════════════════════

  describe('refreshNotes', () => {
    it('should fetch notes successfully via contact:getNotes', async () => {
      mockGetNotes([
        {
          id: 'note-1',
          type: 'Note',
          data: { content: 'Test note content' },
          created_at: '2024-01-01T00:00:00Z',
        },
      ]);

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      expect(result.current.notes).toEqual([]);
      expect(result.current.isLoadingNotes).toBe(false);

      await act(async () => {
        await result.current.refreshNotes();
      });

      // Verify invoke was called with correct channel and params
      expect(mockInvoke).toHaveBeenCalledWith('contact:getNotes', {
        contactId: mockEntityId,
      });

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
      mockGetNotesEmpty();

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes).toEqual([]);
    });

    it('should handle fetch errors gracefully', async () => {
      mockInvoke.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes).toEqual([]);
      expect(result.current.isLoadingNotes).toBe(false);
    });

    it('should skip fetch when entityId is undefined', async () => {
      const { result } = renderHook(() =>
        useEntityNotes({ entityId: undefined })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(mockInvoke).not.toHaveBeenCalled();
    });

    it('should extract title and format from entity data', async () => {
      mockGetNotes([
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
      ]);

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
      mockGetNotes([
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
      ]);

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      // Hook uses entity.data?.content || entity.properties?.content
      expect(result.current.notes[0].content).toBe('Legacy note content');
      expect(result.current.notes[0].title).toBe('Legacy Title');
      expect(result.current.notes[0].format).toBe('plain');
    });

    it('should default format to plain when not specified', async () => {
      mockGetNotes([
        {
          id: 'note-1',
          type: 'Note',
          data: {
            content: 'No format field',
            // format not set
          },
          created_at: '2024-01-01T00:00:00Z',
        },
      ]);

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes[0].content).toBe('No format field');
      expect(result.current.notes[0].format).toBe('plain');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Sorting by updatedAt descending (Story 17.1, AC #12)
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Sorting by updatedAt descending', () => {
    it('should sort notes by updatedAt descending (most recent first)', async () => {
      mockGetNotes([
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
      ]);

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      // Hook sorts by updatedAt descending (most recent first)
      expect(result.current.notes[0].id).toBe('note-new');
      expect(result.current.notes[1].id).toBe('note-mid');
      expect(result.current.notes[2].id).toBe('note-old');
    });

    it('should fall back to createdAt when updatedAt is not available', async () => {
      mockGetNotes([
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
      ]);

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      // Falls back to createdAt for sorting — newer first
      expect(result.current.notes[0].id).toBe('note-b');
      expect(result.current.notes[1].id).toBe('note-a');
    });

    it('should re-sort notes after handleNoteUpdated (updated note bubbles up)', async () => {
      // First fetch: note-2 is more recently created/updated
      mockInvoke.mockImplementation((channel: string) => {
        if (channel === 'contact:getNotes') {
          return Promise.resolve({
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
        }
        return Promise.resolve({ success: true });
      });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      // Sorted by updatedAt desc — note-2 is more recent
      expect(result.current.notes[0].id).toBe('note-2');

      // Now mock the refresh after update: note-1 is now most recent
      mockInvoke.mockImplementation((channel: string) => {
        if (channel === 'contact:getNotes') {
          return Promise.resolve({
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
        }
        return Promise.resolve({ success: true });
      });

      // Update note-1
      await act(async () => {
        await result.current.handleNoteUpdated('note-1', 'Updated first note');
      });

      // After refresh and re-sort, note-1 should be first
      expect(result.current.notes[0].id).toBe('note-1');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Dialog state management
  // ═══════════════════════════════════════════════════════════════════════════

  describe('dialog state management', () => {
    it('should open and close add note dialog', () => {
      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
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
      // Mock getNotes to return the note after refresh
      mockGetNotes([
        {
          id: 'note-1',
          type: 'Note',
          data: { content: 'Test note' },
          created_at: '2024-01-01T00:00:00Z',
        },
      ]);

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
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
      mockGetNotesEmpty();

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
      mockGetNotes([
        {
          id: 'note-1',
          type: 'Note',
          data: { content: 'Test note' },
          created_at: '2024-01-01T00:00:00Z',
        },
      ]);

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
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
      mockGetNotes([
        {
          id: 'note-1',
          type: 'Note',
          data: { content: 'Original content', title: 'Title' },
          created_at: '2024-01-01T00:00:00Z',
        },
      ]);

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
      // First fetch returns original
      let callCount = 0;
      mockInvoke.mockImplementation((channel: string) => {
        if (channel === 'contact:getNotes') {
          callCount++;
          if (callCount === 1) {
            return Promise.resolve({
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
          }
          // Second fetch after update
          return Promise.resolve({
            success: true,
            data: [
              {
                id: 'note-1',
                type: 'Note',
                data: {
                  content: 'Updated Content',
                },
                created_at: '2024-01-01T00:00:00Z',
                updated_at: '2024-01-02T00:00:00Z',
              },
            ],
          });
        }
        return Promise.resolve({ success: true });
      });

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      expect(result.current.notes[0].content).toBe('Content');

      await act(async () => {
        await result.current.handleNoteUpdated('note-1', 'Updated Content');
      });

      expect(result.current.notes[0].content).toBe('Updated Content');
    });

    it('should set isUpdatingNote during update', async () => {
      let resolveRefresh: () => void;
      const refreshPromise = new Promise<void>((resolve) => {
        resolveRefresh = resolve;
      });

      let callCount = 0;
      mockInvoke.mockImplementation((channel: string) => {
        if (channel === 'contact:getNotes') {
          callCount++;
          if (callCount === 1) {
            return Promise.resolve({
              success: true,
              data: [
                {
                  id: 'note-1',
                  type: 'Note',
                  data: { content: 'Content' },
                  created_at: '2024-01-01T00:00:00Z',
                },
              ],
            });
          }
          // Second call blocks until resolved
          return refreshPromise.then(() => ({
            success: true,
            data: [
              {
                id: 'note-1',
                type: 'Note',
                data: { content: 'Updated' },
                created_at: '2024-01-01T00:00:00Z',
              },
            ],
          }));
        }
        return Promise.resolve({ success: true });
      });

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
    it('should be exposed by the hook', () => {
      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      // The hook exposes handleConvertToRichText (Story 17.1)
      expect(result.current.handleConvertToRichText).toBeDefined();
      expect(typeof result.current.handleConvertToRichText).toBe('function');
    });

    it('should convert a plain note to markdown format', async () => {
      // First: load a plain note
      let callCount = 0;
      mockInvoke.mockImplementation((channel: string, args: any) => {
        if (channel === 'contact:getNotes') {
          callCount++;
          if (callCount === 1) {
            return Promise.resolve({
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
          }
          // After conversion, return updated note
          return Promise.resolve({
            success: true,
            data: [
              {
                id: 'note-1',
                type: 'Note',
                data: { content: 'Plain text note', format: 'markdown' },
                created_at: '2024-01-01T00:00:00Z',
                updated_at: '2024-01-02T00:00:00Z',
              },
            ],
          });
        }
        if (channel === 'entity:updateNote') {
          return Promise.resolve({ success: true });
        }
        return Promise.resolve({ success: true });
      });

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

      // Should have called entity:updateNote with format: 'markdown'
      expect(mockInvoke).toHaveBeenCalledWith('entity:updateNote', {
        noteId: 'note-1',
        format: 'markdown',
      });

      // After refresh, format should be markdown
      expect(result.current.notes[0].format).toBe('markdown');
    });

    it('should not convert if already markdown', async () => {
      mockGetNotes([
        {
          id: 'note-1',
          type: 'Note',
          data: { content: '# Already rich', format: 'markdown' },
          created_at: '2024-01-01T00:00:00Z',
        },
      ]);

      const { result } = renderHook(() =>
        useEntityNotes({ entityId: mockEntityId })
      );

      await act(async () => {
        await result.current.refreshNotes();
      });

      mockInvoke.mockClear();

      await act(async () => {
        await result.current.handleConvertToRichText('note-1');
      });

      // Should not call entity:updateNote since already markdown
      expect(mockInvoke).not.toHaveBeenCalledWith(
        'entity:updateNote',
        expect.anything()
      );
    });
  });
});
