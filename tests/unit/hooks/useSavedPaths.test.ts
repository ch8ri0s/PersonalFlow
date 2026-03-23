/**
 * useSavedPaths Hook Tests
 *
 * Story 3.9: Save Relationship Paths
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor, cleanup } from '@testing-library/react';

// Use vi.hoisted for stable references that prevent infinite re-renders
const { mockT, mockToastApi } = vi.hoisted(() => ({
  mockT: (key: string) => key,
  mockToastApi: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
    promise: vi.fn(),
    custom: vi.fn(),
    successWithUndo: vi.fn(),
  },
}));

// Mock react-i18next — must return stable t reference
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: mockT,
  }),
}));

// Mock useToast with local mock to avoid cross-test contamination
vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mockToastApi,
}));

import { useSavedPaths } from '../../../src/renderer/src/hooks/domain/useSavedPaths';

// Mock window.kg.bookmark API
const mockBookmarkAPI = {
  getPaths: vi.fn(),
  savePath: vi.fn(),
  getPath: vi.fn(),
  deletePath: vi.fn(),
  validatePath: vi.fn(),
  updatePath: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  cleanup();

  // Setup window.kg mock
  (window as any).kg = {
    bookmark: mockBookmarkAPI,
  };

  // Default mock implementations
  mockBookmarkAPI.getPaths.mockResolvedValue({
    success: true,
    data: [],
  });
});

afterEach(() => {
  cleanup();
});

describe('useSavedPaths', () => {
  describe('Initial Load', () => {
    it('should fetch saved paths on mount', async () => {
      const mockPaths = [
        {
          id: 'path-1',
          name: 'Path to CEO',
          path: ['id1', 'id2', 'id3'],
          startEntityId: 'id1',
          endEntityId: 'id3',
          savedAt: '2024-01-15T10:00:00Z',
          isValid: true,
        },
      ];

      mockBookmarkAPI.getPaths.mockResolvedValue({
        success: true,
        data: mockPaths,
      });

      const { result } = renderHook(() => useSavedPaths());

      // Initially loading
      expect(result.current.isLoading).toBe(true);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.savedPaths).toEqual(mockPaths);
      expect(mockBookmarkAPI.getPaths).toHaveBeenCalled();
    });

    it('should set error on fetch failure', async () => {
      mockBookmarkAPI.getPaths.mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // The hook uses the error from response or falls back to translation key
      expect(result.current.error).toBe('Database error');
      expect(result.current.savedPaths).toEqual([]);
    });
  });

  describe('savePath', () => {
    it('should save a path successfully', async () => {
      // API returns full detail format (SavedPath)
      const newPathDetail = {
        id: 'new-path-1',
        name: 'New Path',
        path: ['id1', 'id2'],
        pathLength: 1,
        startEntity: { id: 'id1', type: 'Contact', name: 'John Doe' },
        endEntity: { id: 'id2', type: 'Company', name: 'Acme Inc' },
        savedAt: '2024-01-15T10:00:00Z',
        isValid: true,
      };

      // Expected summary format returned by hook
      const expectedSummary = {
        id: 'new-path-1',
        name: 'New Path',
        pathLength: 1,
        startEntityName: 'John Doe',
        startEntityType: 'Contact',
        endEntityName: 'Acme Inc',
        endEntityType: 'Company',
        savedAt: '2024-01-15T10:00:00Z',
        isValid: true,
      };

      mockBookmarkAPI.savePath.mockResolvedValue({
        success: true,
        data: newPathDetail,
      });

      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let savedPath: any;
      await act(async () => {
        savedPath = await result.current.savePath(['id1', 'id2'], {
          name: 'New Path',
        });
      });

      expect(savedPath).toEqual(expectedSummary);
      expect(result.current.savedPaths).toContainEqual(expectedSummary);
      expect(mockToastApi.success).toHaveBeenCalledWith('savedPaths.saved');
    });

    it('should not save a path with less than 2 entities', async () => {
      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let savedPath: any;
      await act(async () => {
        savedPath = await result.current.savePath(['single-id']);
      });

      expect(savedPath).toBeNull();
      expect(mockToastApi.error).toHaveBeenCalledWith(
        'savedPaths.errors.pathTooShort'
      );
      expect(mockBookmarkAPI.savePath).not.toHaveBeenCalled();
    });

    it('should show error toast on save failure', async () => {
      mockBookmarkAPI.savePath.mockResolvedValue({
        success: false,
        error: 'Save failed',
      });

      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let savedPath: any;
      await act(async () => {
        savedPath = await result.current.savePath(['id1', 'id2']);
      });

      expect(savedPath).toBeNull();
      expect(mockToastApi.error).toHaveBeenCalledWith('Save failed');
    });
  });

  describe('deletePath', () => {
    it('should delete a path successfully', async () => {
      const mockPaths = [
        {
          id: 'path-1',
          path: ['id1', 'id2'],
          startEntityId: 'id1',
          endEntityId: 'id2',
          savedAt: '2024-01-15T10:00:00Z',
          isValid: true,
        },
      ];

      mockBookmarkAPI.getPaths.mockResolvedValue({
        success: true,
        data: mockPaths,
      });

      mockBookmarkAPI.deletePath.mockResolvedValue({
        success: true,
      });

      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.savedPaths).toHaveLength(1);

      let deleted: boolean;
      await act(async () => {
        deleted = await result.current.deletePath('path-1');
      });

      expect(deleted!).toBe(true);
      expect(result.current.savedPaths).toHaveLength(0);
      expect(mockToastApi.success).toHaveBeenCalledWith('savedPaths.deleted');
    });

    it('should show error toast on delete failure', async () => {
      mockBookmarkAPI.deletePath.mockResolvedValue({
        success: false,
        error: 'Delete failed',
      });

      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let deleted: boolean;
      await act(async () => {
        deleted = await result.current.deletePath('path-1');
      });

      expect(deleted!).toBe(false);
      expect(mockToastApi.error).toHaveBeenCalledWith('Delete failed');
    });
  });

  describe('validatePath', () => {
    it('should return true for valid path', async () => {
      mockBookmarkAPI.validatePath.mockResolvedValue({
        success: true,
        data: { isValid: true },
      });

      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let isValid: boolean;
      await act(async () => {
        isValid = await result.current.validatePath('path-1');
      });

      expect(isValid!).toBe(true);
    });

    it('should return false for invalid path', async () => {
      mockBookmarkAPI.validatePath.mockResolvedValue({
        success: true,
        data: { isValid: false, brokenEntityIds: ['id2'] },
      });

      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let isValid: boolean;
      await act(async () => {
        isValid = await result.current.validatePath('path-1');
      });

      expect(isValid!).toBe(false);
    });

    it('should return false on validation error', async () => {
      mockBookmarkAPI.validatePath.mockRejectedValue(
        new Error('Network error')
      );

      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let isValid: boolean;
      await act(async () => {
        isValid = await result.current.validatePath('path-1');
      });

      expect(isValid!).toBe(false);
    });
  });

  describe('updatePath', () => {
    it('should update a path successfully', async () => {
      // getPaths returns summary format
      const existingSummary = {
        id: 'path-1',
        name: 'Old Name',
        pathLength: 1,
        startEntityName: 'John Doe',
        startEntityType: 'Contact',
        endEntityName: 'Acme Inc',
        endEntityType: 'Company',
        savedAt: '2024-01-15T10:00:00Z',
        isValid: true,
      };

      // updatePath API returns full detail format
      const updatedDetail = {
        id: 'path-1',
        name: 'New Name',
        notes: 'Updated notes',
        path: ['id1', 'id2'],
        pathLength: 1,
        startEntity: { id: 'id1', type: 'Contact', name: 'John Doe' },
        endEntity: { id: 'id2', type: 'Company', name: 'Acme Inc' },
        savedAt: '2024-01-15T10:00:00Z',
        isValid: true,
      };

      // Expected summary format returned by hook
      const expectedSummary = {
        id: 'path-1',
        name: 'New Name',
        pathLength: 1,
        startEntityName: 'John Doe',
        startEntityType: 'Contact',
        endEntityName: 'Acme Inc',
        endEntityType: 'Company',
        savedAt: '2024-01-15T10:00:00Z',
        isValid: true,
      };

      mockBookmarkAPI.getPaths.mockResolvedValue({
        success: true,
        data: [existingSummary],
      });

      mockBookmarkAPI.updatePath.mockResolvedValue({
        success: true,
        data: updatedDetail,
      });

      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let updated: any;
      await act(async () => {
        updated = await result.current.updatePath('path-1', {
          name: 'New Name',
          notes: 'Updated notes',
        });
      });

      expect(updated).toEqual(expectedSummary);
      expect(result.current.savedPaths[0].name).toBe('New Name');
      expect(mockToastApi.success).toHaveBeenCalledWith('savedPaths.updated');
    });
  });

  describe('isPathSaved', () => {
    it('should return true for paths saved in current session', async () => {
      // API returns detail format with startEntity/endEntity
      const savedPathDetail = {
        id: 'path-1',
        name: 'Test Path',
        path: ['id1', 'id2', 'id3'],
        pathLength: 2,
        startEntity: { id: 'id1', type: 'Contact', name: 'John' },
        endEntity: { id: 'id3', type: 'Contact', name: 'Jane' },
        savedAt: '2024-01-15T10:00:00Z',
        isValid: true,
      };

      mockBookmarkAPI.savePath.mockResolvedValue({
        success: true,
        data: savedPathDetail,
      });

      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Before saving, isPathSaved returns false
      expect(result.current.isPathSaved(['id1', 'id2', 'id3'])).toBe(false);

      // Save the path
      await act(async () => {
        await result.current.savePath(['id1', 'id2', 'id3']);
      });

      // After saving in current session, isPathSaved returns true
      expect(result.current.isPathSaved(['id1', 'id2', 'id3'])).toBe(true);
    });

    it('should return false for paths not saved in current session', async () => {
      // Note: getPaths returns summaries without path arrays,
      // so isPathSaved can only detect paths saved during current session
      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.isPathSaved(['id4', 'id5'])).toBe(false);
    });

    it('should return false for paths with less than 2 entities', async () => {
      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.isPathSaved(['single-id'])).toBe(false);
      expect(result.current.isPathSaved([])).toBe(false);
    });
  });

  describe('refresh', () => {
    it('should refetch saved paths', async () => {
      mockBookmarkAPI.getPaths.mockResolvedValue({
        success: true,
        data: [],
      });

      const { result } = renderHook(() => useSavedPaths());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      const initialCallCount = mockBookmarkAPI.getPaths.mock.calls.length;

      const newPaths = [
        {
          id: 'new-path',
          path: ['a', 'b'],
          startEntityId: 'a',
          endEntityId: 'b',
          savedAt: '2024-01-15T10:00:00Z',
          isValid: true,
        },
      ];

      mockBookmarkAPI.getPaths.mockResolvedValue({
        success: true,
        data: newPaths,
      });

      await act(async () => {
        await result.current.refresh();
      });

      expect(mockBookmarkAPI.getPaths.mock.calls.length).toBeGreaterThan(
        initialCallCount
      );
      expect(result.current.savedPaths).toEqual(newPaths);
    });
  });
});
