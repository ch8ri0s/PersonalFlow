/**
 * useContactBulkOperations Hook Tests
 * Story 1.13: Bulk Operations on Contacts
 */

import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock contactClient from IPC clients
const mockContactClient = vi.hoisted(() => ({
  bulkDelete: vi.fn(),
  bulkRestore: vi.fn(),
  bulkUpdateTags: vi.fn(),
  bulkExport: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  contactClient: mockContactClient,
}));

import {
  useContactBulkOperations,
  UNDO_WINDOW_MS,
} from '../../../src/renderer/src/hooks/domain/useContactBulkOperations';

describe('useContactBulkOperations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('initialization', () => {
    it('should initialize with default values', () => {
      const { result } = renderHook(() => useContactBulkOperations());

      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeNull();
      expect(result.current.canUndo).toBe(false);
      expect(result.current.undoTimeRemaining).toBe(0);
    });
  });

  describe('bulkDelete', () => {
    it('should set error when no contacts are selected', async () => {
      const { result } = renderHook(() => useContactBulkOperations());

      let deleteResult: any;
      await act(async () => {
        deleteResult = await result.current.bulkDelete([]);
      });

      expect(deleteResult).toBeNull();
      expect(result.current.error).toBe('No contacts selected');
    });

    it('should delete contacts and return result', async () => {
      mockContactClient.bulkDelete.mockResolvedValue({
        success: true,
        data: {
          total: 3,
          successful: 3,
          failed: 0,
          results: [
            { id: '1', success: true },
            { id: '2', success: true },
            { id: '3', success: true },
          ],
          snapshots: [
            {
              id: '1',
              data: { type: 'Contact', properties: { first_name: 'John' } },
            },
            {
              id: '2',
              data: { type: 'Contact', properties: { first_name: 'Jane' } },
            },
            {
              id: '3',
              data: { type: 'Contact', properties: { first_name: 'Bob' } },
            },
          ],
        },
      });

      const { result } = renderHook(() => useContactBulkOperations());

      let deleteResult: any;
      await act(async () => {
        deleteResult = await result.current.bulkDelete(['1', '2', '3']);
      });

      expect(mockContactClient.bulkDelete).toHaveBeenCalledWith({
        contactIds: ['1', '2', '3'],
      });
      expect(deleteResult.successful).toBe(3);
      expect(deleteResult.failed).toBe(0);
      expect(result.current.canUndo).toBe(true);
      expect(result.current.undoTimeRemaining).toBe(UNDO_WINDOW_MS);
    });

    it('should set isLoading during operation', async () => {
      let resolveDelete: (value: any) => void;
      const deletePromise = new Promise((resolve) => {
        resolveDelete = resolve;
      });
      mockContactClient.bulkDelete.mockReturnValue(deletePromise);

      const { result } = renderHook(() => useContactBulkOperations());

      // Start delete without waiting
      act(() => {
        result.current.bulkDelete(['1', '2']);
      });

      expect(result.current.isLoading).toBe(true);

      // Complete the delete
      await act(async () => {
        resolveDelete!({
          success: true,
          data: { total: 2, successful: 2, failed: 0, results: [] },
        });
      });

      expect(result.current.isLoading).toBe(false);
    });

    it('should return error on delete failure', async () => {
      mockContactClient.bulkDelete.mockResolvedValue({
        success: false,
        error: 'Delete failed',
      });

      const { result } = renderHook(() => useContactBulkOperations());

      let deleteResult: any;
      await act(async () => {
        deleteResult = await result.current.bulkDelete(['1']);
      });

      expect(deleteResult).toBeNull();
      expect(result.current.error).toBe('Delete failed');
      expect(result.current.canUndo).toBe(false);
    });

    it('should handle exception during delete', async () => {
      mockContactClient.bulkDelete.mockRejectedValue(
        new Error('Network error')
      );

      const { result } = renderHook(() => useContactBulkOperations());

      let deleteResult: any;
      await act(async () => {
        deleteResult = await result.current.bulkDelete(['1']);
      });

      expect(deleteResult).toBeNull();
      expect(result.current.error).toBe('Network error');
    });
  });

  describe('undoBulkDelete', () => {
    it('should return error when no delete operation to undo', async () => {
      const { result } = renderHook(() => useContactBulkOperations());

      let undoResult: any;
      await act(async () => {
        undoResult = await result.current.undoBulkDelete();
      });

      expect(undoResult).toBeNull();
      expect(result.current.error).toBe('No delete operation to undo');
    });

    it('should restore contacts from snapshots', async () => {
      // First delete
      mockContactClient.bulkDelete.mockResolvedValue({
        success: true,
        data: {
          total: 2,
          successful: 2,
          failed: 0,
          results: [
            { id: '1', success: true },
            { id: '2', success: true },
          ],
          snapshots: [
            {
              id: '1',
              data: { type: 'Contact', properties: { first_name: 'John' } },
            },
            {
              id: '2',
              data: { type: 'Contact', properties: { first_name: 'Jane' } },
            },
          ],
        },
      });

      mockContactClient.bulkRestore.mockResolvedValue({
        success: true,
        data: {
          total: 2,
          successful: 2,
          failed: 0,
          results: [
            { id: '1', success: true },
            { id: '2', success: true },
          ],
        },
      });

      const { result } = renderHook(() => useContactBulkOperations());

      // Delete first
      await act(async () => {
        await result.current.bulkDelete(['1', '2']);
      });

      expect(result.current.canUndo).toBe(true);

      // Then undo
      let undoResult: any;
      await act(async () => {
        undoResult = await result.current.undoBulkDelete();
      });

      expect(mockContactClient.bulkRestore).toHaveBeenCalledWith({
        snapshots: [
          {
            id: '1',
            data: { type: 'Contact', properties: { first_name: 'John' } },
          },
          {
            id: '2',
            data: { type: 'Contact', properties: { first_name: 'Jane' } },
          },
        ],
      });
      expect(undoResult.successful).toBe(2);
      expect(result.current.canUndo).toBe(false);
    });

    it('should return error if undo window expired', async () => {
      mockContactClient.bulkDelete.mockResolvedValue({
        success: true,
        data: {
          total: 1,
          successful: 1,
          failed: 0,
          results: [{ id: '1', success: true }],
          snapshots: [{ id: '1', data: { type: 'Contact', properties: {} } }],
        },
      });

      const { result } = renderHook(() => useContactBulkOperations());

      await act(async () => {
        await result.current.bulkDelete(['1']);
      });

      // Advance time past undo window (11 seconds > 10 seconds)
      // This triggers the timeout which clears the undo state
      await act(async () => {
        vi.advanceTimersByTime(11000);
      });

      // After timeout, canUndo should be false and state should be cleared
      expect(result.current.canUndo).toBe(false);

      let undoResult: any;
      await act(async () => {
        undoResult = await result.current.undoBulkDelete();
      });

      // Since state was cleared by timeout, we get "No delete operation to undo"
      expect(undoResult).toBeNull();
      expect(result.current.error).toBe('No delete operation to undo');
      expect(mockContactClient.bulkRestore).not.toHaveBeenCalled();
    });

    it('should handle restore failure', async () => {
      mockContactClient.bulkDelete.mockResolvedValue({
        success: true,
        data: {
          total: 1,
          successful: 1,
          failed: 0,
          results: [{ id: '1', success: true }],
          snapshots: [{ id: '1', data: { type: 'Contact', properties: {} } }],
        },
      });

      mockContactClient.bulkRestore.mockResolvedValue({
        success: false,
        error: 'Restore failed',
      });

      const { result } = renderHook(() => useContactBulkOperations());

      await act(async () => {
        await result.current.bulkDelete(['1']);
      });

      let undoResult: any;
      await act(async () => {
        undoResult = await result.current.undoBulkDelete();
      });

      expect(undoResult).toBeNull();
      expect(result.current.error).toBe('Restore failed');
    });
  });

  describe('bulkUpdateTags', () => {
    it('should set error when no contacts are selected', async () => {
      const { result } = renderHook(() => useContactBulkOperations());

      let updateResult: any;
      await act(async () => {
        updateResult = await result.current.bulkUpdateTags([], ['tag1'], 'add');
      });

      expect(updateResult).toBeNull();
      expect(result.current.error).toBe('No contacts selected');
    });

    it('should set error when no tags are specified', async () => {
      const { result } = renderHook(() => useContactBulkOperations());

      let updateResult: any;
      await act(async () => {
        updateResult = await result.current.bulkUpdateTags(['1'], [], 'add');
      });

      expect(updateResult).toBeNull();
      expect(result.current.error).toBe('No tags specified');
    });

    it('should update tags on contacts', async () => {
      mockContactClient.bulkUpdateTags.mockResolvedValue({
        success: true,
        data: {
          total: 2,
          successful: 2,
          failed: 0,
          results: [
            { id: '1', success: true },
            { id: '2', success: true },
          ],
        },
      });

      const { result } = renderHook(() => useContactBulkOperations());

      let updateResult: any;
      await act(async () => {
        updateResult = await result.current.bulkUpdateTags(
          ['1', '2'],
          ['vip', 'important'],
          'add'
        );
      });

      expect(mockContactClient.bulkUpdateTags).toHaveBeenCalledWith({
        contactIds: ['1', '2'],
        tags: ['vip', 'important'],
        operation: 'add',
      });
      expect(updateResult.successful).toBe(2);
    });

    it('should handle set operation', async () => {
      mockContactClient.bulkUpdateTags.mockResolvedValue({
        success: true,
        data: { total: 1, successful: 1, failed: 0, results: [] },
      });

      const { result } = renderHook(() => useContactBulkOperations());

      await act(async () => {
        await result.current.bulkUpdateTags(['1'], ['only-tag'], 'set');
      });

      expect(mockContactClient.bulkUpdateTags).toHaveBeenCalledWith({
        contactIds: ['1'],
        tags: ['only-tag'],
        operation: 'set',
      });
    });

    it('should handle remove operation', async () => {
      mockContactClient.bulkUpdateTags.mockResolvedValue({
        success: true,
        data: { total: 1, successful: 1, failed: 0, results: [] },
      });

      const { result } = renderHook(() => useContactBulkOperations());

      await act(async () => {
        await result.current.bulkUpdateTags(['1'], ['unwanted-tag'], 'remove');
      });

      expect(mockContactClient.bulkUpdateTags).toHaveBeenCalledWith({
        contactIds: ['1'],
        tags: ['unwanted-tag'],
        operation: 'remove',
      });
    });
  });

  describe('bulkExport', () => {
    it('should set error when no contacts are selected', async () => {
      const { result } = renderHook(() => useContactBulkOperations());

      let exportResult: any;
      await act(async () => {
        exportResult = await result.current.bulkExport([]);
      });

      expect(exportResult).toBeNull();
      expect(result.current.error).toBe('No contacts selected');
    });

    it('should export contacts in CSV format by default', async () => {
      mockContactClient.bulkExport.mockResolvedValue({
        success: true,
        data: {
          exportedCount: 2,
          requestedCount: 2,
          format: 'csv',
          headers: ['id', 'first_name', 'last_name'],
          rows: [
            ['1', 'John', 'Doe'],
            ['2', 'Jane', 'Smith'],
          ],
        },
      });

      const { result } = renderHook(() => useContactBulkOperations());

      let exportResult: any;
      await act(async () => {
        exportResult = await result.current.bulkExport(['1', '2']);
      });

      expect(mockContactClient.bulkExport).toHaveBeenCalledWith({
        contactIds: ['1', '2'],
        format: 'csv',
      });
      expect(exportResult.format).toBe('csv');
      expect(exportResult.exportedCount).toBe(2);
    });

    it('should export contacts in JSON format', async () => {
      mockContactClient.bulkExport.mockResolvedValue({
        success: true,
        data: {
          exportedCount: 1,
          requestedCount: 1,
          format: 'json',
          contacts: [{ id: '1', properties: { first_name: 'John' } }],
        },
      });

      const { result } = renderHook(() => useContactBulkOperations());

      let exportResult: any;
      await act(async () => {
        exportResult = await result.current.bulkExport(['1'], 'json');
      });

      expect(mockContactClient.bulkExport).toHaveBeenCalledWith({
        contactIds: ['1'],
        format: 'json',
      });
      expect(exportResult.format).toBe('json');
    });

    it('should export contacts in vCard format', async () => {
      mockContactClient.bulkExport.mockResolvedValue({
        success: true,
        data: {
          exportedCount: 1,
          requestedCount: 1,
          format: 'vcard',
          content: 'BEGIN:VCARD\nVERSION:3.0\nFN:John Doe\nEND:VCARD',
        },
      });

      const { result } = renderHook(() => useContactBulkOperations());

      let exportResult: any;
      await act(async () => {
        exportResult = await result.current.bulkExport(['1'], 'vcard');
      });

      expect(mockContactClient.bulkExport).toHaveBeenCalledWith({
        contactIds: ['1'],
        format: 'vcard',
      });
      expect(exportResult.format).toBe('vcard');
      expect(exportResult.content).toContain('BEGIN:VCARD');
    });
  });

  describe('clearError', () => {
    it('should clear error state', async () => {
      mockContactClient.bulkDelete.mockResolvedValue({
        success: false,
        error: 'Delete failed',
      });

      const { result } = renderHook(() => useContactBulkOperations());

      await act(async () => {
        await result.current.bulkDelete(['1']);
      });

      expect(result.current.error).toBe('Delete failed');

      act(() => {
        result.current.clearError();
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe('undo countdown', () => {
    it('should update undoTimeRemaining as time passes', async () => {
      mockContactClient.bulkDelete.mockResolvedValue({
        success: true,
        data: {
          total: 1,
          successful: 1,
          failed: 0,
          results: [{ id: '1', success: true }],
          snapshots: [{ id: '1', data: { type: 'Contact', properties: {} } }],
        },
      });

      const { result } = renderHook(() => useContactBulkOperations());

      await act(async () => {
        await result.current.bulkDelete(['1']);
      });

      expect(result.current.undoTimeRemaining).toBe(UNDO_WINDOW_MS);

      // Advance time by 5 seconds
      await act(async () => {
        vi.advanceTimersByTime(5000);
      });

      // Should have decreased (allowing for 100ms interval updates)
      expect(result.current.undoTimeRemaining).toBeLessThan(UNDO_WINDOW_MS);
      expect(result.current.undoTimeRemaining).toBeGreaterThan(0);
      expect(result.current.canUndo).toBe(true);
    });

    it('should reset canUndo to false when undo window expires', async () => {
      mockContactClient.bulkDelete.mockResolvedValue({
        success: true,
        data: {
          total: 1,
          successful: 1,
          failed: 0,
          results: [{ id: '1', success: true }],
          snapshots: [{ id: '1', data: { type: 'Contact', properties: {} } }],
        },
      });

      const { result } = renderHook(() => useContactBulkOperations());

      await act(async () => {
        await result.current.bulkDelete(['1']);
      });

      expect(result.current.canUndo).toBe(true);

      // Advance time past undo window
      await act(async () => {
        vi.advanceTimersByTime(11000);
      });

      expect(result.current.canUndo).toBe(false);
      expect(result.current.undoTimeRemaining).toBe(0);
    });

    it('should clear undo state after successful restore', async () => {
      mockContactClient.bulkDelete.mockResolvedValue({
        success: true,
        data: {
          total: 1,
          successful: 1,
          failed: 0,
          results: [{ id: '1', success: true }],
          snapshots: [{ id: '1', data: { type: 'Contact', properties: {} } }],
        },
      });

      mockContactClient.bulkRestore.mockResolvedValue({
        success: true,
        data: { total: 1, successful: 1, failed: 0, results: [] },
      });

      const { result } = renderHook(() => useContactBulkOperations());

      await act(async () => {
        await result.current.bulkDelete(['1']);
      });

      expect(result.current.canUndo).toBe(true);

      await act(async () => {
        await result.current.undoBulkDelete();
      });

      expect(result.current.canUndo).toBe(false);
      expect(result.current.undoTimeRemaining).toBe(0);
    });
  });
});
