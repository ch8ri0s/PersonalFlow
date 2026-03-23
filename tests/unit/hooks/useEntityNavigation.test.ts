import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock react-router-dom before importing the hook
const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

import { useEntityNavigation } from '../../../src/renderer/src/hooks/domain/useEntityNavigation';
import { logger } from '../../../src/renderer/src/utils/logger';

// Type for the mock window.kg
interface MockKgEntity {
  navigation: ReturnType<typeof vi.fn>;
}

describe('useEntityNavigation', () => {
  let mockNavigation: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();

    // Setup window.kg mocks
    mockNavigation = vi.fn();

    if (!window.kg) {
      (window as any).kg = {};
    }
    (window as any).kg.entity = {
      navigation: mockNavigation,
    } as MockKgEntity;

    // Default mock implementations — navigation now returns position info too
    mockNavigation.mockResolvedValue({
      success: true,
      data: {
        previousId: 'prev-id',
        nextId: 'next-id',
        currentPosition: 2,
        totalItems: 3,
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Factory function for default props
  const createDefaultProps = (
    overrides: Partial<{
      entityType: string;
      currentEntityId: string;
      basePath: string;
    }> = {}
  ) => ({
    entityType: 'Contact',
    currentEntityId: 'entity-2',
    basePath: '/contacts',
    ...overrides,
  });

  describe('initialization', () => {
    it('should initialize with default state', () => {
      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      expect(result.current.navigateToPrevious).toBeDefined();
      expect(result.current.navigateToNext).toBeDefined();
      expect(typeof result.current.hasPrevious).toBe('boolean');
      expect(typeof result.current.hasNext).toBe('boolean');
      expect(typeof result.current.isLoading).toBe('boolean');
    });

    it('should expose all required methods and properties', () => {
      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      expect(result.current).toHaveProperty('navigateToPrevious');
      expect(result.current).toHaveProperty('navigateToNext');
      expect(result.current).toHaveProperty('hasPrevious');
      expect(result.current).toHaveProperty('hasNext');
      expect(result.current).toHaveProperty('isLoading');
      expect(result.current).toHaveProperty('currentPosition');
      expect(result.current).toHaveProperty('totalItems');
    });
  });

  describe('navigation info fetching', () => {
    it('should fetch navigation info on mount', async () => {
      const props = createDefaultProps();
      renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(mockNavigation).toHaveBeenCalledWith({
          currentId: 'entity-2',
          type: 'Contact',
        });
      });
    });

    it('should set hasPrevious and hasNext based on API response', async () => {
      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasPrevious).toBe(true);
        expect(result.current.hasNext).toBe(true);
      });
    });

    it('should set hasPrevious false when no previousId', async () => {
      mockNavigation.mockResolvedValue({
        success: true,
        data: {
          previousId: undefined,
          nextId: 'next-id',
        },
      });

      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasPrevious).toBe(false);
        expect(result.current.hasNext).toBe(true);
      });
    });

    it('should set hasNext false when no nextId', async () => {
      mockNavigation.mockResolvedValue({
        success: true,
        data: {
          previousId: 'prev-id',
          nextId: undefined,
        },
      });

      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasPrevious).toBe(true);
        expect(result.current.hasNext).toBe(false);
      });
    });

    it('should not fetch when entityType is empty', async () => {
      const props = createDefaultProps({ entityType: '' });
      renderHook(() => useEntityNavigation(props));

      // Give time for any async calls to occur
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(mockNavigation).not.toHaveBeenCalled();
    });

    it('should not fetch when currentEntityId is undefined', async () => {
      const props = createDefaultProps({ currentEntityId: undefined });
      renderHook(() => useEntityNavigation(props));

      // Give time for any async calls to occur
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(mockNavigation).not.toHaveBeenCalled();
    });

    it('should refetch when currentEntityId changes', async () => {
      const props = createDefaultProps();
      const { rerender } = renderHook((p) => useEntityNavigation(p), {
        initialProps: props,
      });

      await waitFor(() => {
        expect(mockNavigation).toHaveBeenCalledWith({
          currentId: 'entity-2',
          type: 'Contact',
        });
      });

      // Change the entity ID
      rerender({ ...props, currentEntityId: 'entity-3' });

      await waitFor(() => {
        expect(mockNavigation).toHaveBeenCalledWith({
          currentId: 'entity-3',
          type: 'Contact',
        });
      });
    });

    it('should refetch when entityType changes', async () => {
      const props = createDefaultProps();
      const { rerender } = renderHook((p) => useEntityNavigation(p), {
        initialProps: props,
      });

      await waitFor(() => {
        expect(mockNavigation).toHaveBeenCalledWith({
          currentId: 'entity-2',
          type: 'Contact',
        });
      });

      // Change the entity type
      rerender({ ...props, entityType: 'Company' });

      await waitFor(() => {
        expect(mockNavigation).toHaveBeenCalledWith({
          currentId: 'entity-2',
          type: 'Company',
        });
      });
    });
  });

  describe('isLoading state', () => {
    it('should set isLoading true during navigation fetch', async () => {
      // Create a delayed response to capture loading state
      let resolveNavigation: ((value: any) => void) | undefined;
      mockNavigation.mockReturnValue(
        new Promise((resolve) => {
          resolveNavigation = resolve;
        })
      );

      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      // Initially loading should be true during fetch
      await waitFor(() => {
        expect(result.current.isLoading).toBe(true);
      });

      // Resolve the navigation call
      resolveNavigation!({
        success: true,
        data: { previousId: 'prev-id', nextId: 'next-id' },
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });

    it('should set isLoading false after successful fetch', async () => {
      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.hasPrevious).toBe(true);
      });
    });

    it('should set isLoading false after failed fetch', async () => {
      mockNavigation.mockRejectedValue(new Error('Network error'));

      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });
  });

  describe('error handling', () => {
    it('should clear navigation info on API failure response', async () => {
      mockNavigation.mockResolvedValue({
        success: false,
        error: 'Not found',
        code: 'ENTITY_NOT_FOUND',
      });

      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasPrevious).toBe(false);
        expect(result.current.hasNext).toBe(false);
      });
    });

    it('should log error on API failure response', async () => {
      mockNavigation.mockResolvedValue({
        success: false,
        error: 'Not found',
        code: 'ENTITY_NOT_FOUND',
      });

      const props = createDefaultProps();
      renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(logger.error).toHaveBeenCalledWith(
          'Failed to fetch navigation info:',
          {
            error: 'Not found',
            code: 'ENTITY_NOT_FOUND',
          }
        );
      });
    });

    it('should clear navigation info on API exception', async () => {
      mockNavigation.mockRejectedValue(new Error('Network error'));

      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasPrevious).toBe(false);
        expect(result.current.hasNext).toBe(false);
      });
    });

    it('should log error on API exception', async () => {
      const networkError = new Error('Network error');
      mockNavigation.mockRejectedValue(networkError);

      const props = createDefaultProps();
      renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(logger.error).toHaveBeenCalledWith(
          'Error fetching entity navigation:',
          { error: networkError }
        );
      });
    });
  });

  describe('navigateToPrevious', () => {
    it('should navigate to previous entity when available', async () => {
      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasPrevious).toBe(true);
      });

      act(() => {
        result.current.navigateToPrevious();
      });

      expect(mockNavigate).toHaveBeenCalledWith('/contacts/prev-id');
    });

    it('should not navigate when no previous entity', async () => {
      mockNavigation.mockResolvedValue({
        success: true,
        data: {
          previousId: undefined,
          nextId: 'next-id',
        },
      });

      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasPrevious).toBe(false);
      });

      act(() => {
        result.current.navigateToPrevious();
      });

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should use correct basePath in navigation URL', async () => {
      const props = createDefaultProps({ basePath: '/companies' });
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasPrevious).toBe(true);
      });

      act(() => {
        result.current.navigateToPrevious();
      });

      expect(mockNavigate).toHaveBeenCalledWith('/companies/prev-id');
    });
  });

  describe('navigateToNext', () => {
    it('should navigate to next entity when available', async () => {
      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasNext).toBe(true);
      });

      act(() => {
        result.current.navigateToNext();
      });

      expect(mockNavigate).toHaveBeenCalledWith('/contacts/next-id');
    });

    it('should not navigate when no next entity', async () => {
      mockNavigation.mockResolvedValue({
        success: true,
        data: {
          previousId: 'prev-id',
          nextId: undefined,
        },
      });

      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasNext).toBe(false);
      });

      act(() => {
        result.current.navigateToNext();
      });

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should use correct basePath in navigation URL', async () => {
      const props = createDefaultProps({ basePath: '/deals' });
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasNext).toBe(true);
      });

      act(() => {
        result.current.navigateToNext();
      });

      expect(mockNavigate).toHaveBeenCalledWith('/deals/next-id');
    });
  });

  describe('position info fetching', () => {
    it('should receive position info from navigation call', async () => {
      const props = createDefaultProps();
      renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(mockNavigation).toHaveBeenCalledWith({
          currentId: 'entity-2',
          type: 'Contact',
        });
      });
    });

    it('should set currentPosition from navigation response', async () => {
      mockNavigation.mockResolvedValue({
        success: true,
        data: {
          previousId: 'entity-1',
          nextId: 'entity-3',
          currentPosition: 2,
          totalItems: 3,
        },
      });

      const props = createDefaultProps({ currentEntityId: 'entity-2' });
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.currentPosition).toBe(2);
      });
    });

    it('should set totalItems from navigation response', async () => {
      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.totalItems).toBe(3);
      });
    });

    it('should return undefined position when navigation does not include position', async () => {
      mockNavigation.mockResolvedValue({
        success: true,
        data: {
          previousId: 'prev-id',
          nextId: 'next-id',
        },
      });

      const props = createDefaultProps({
        currentEntityId: 'entity-not-in-list',
      });
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.currentPosition).toBeUndefined();
        expect(result.current.totalItems).toBeUndefined();
      });
    });

    it('should return undefined position on navigation failure', async () => {
      mockNavigation.mockResolvedValue({
        success: false,
        error: 'Not found',
        code: 'ENTITY_NOT_FOUND',
      });

      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.currentPosition).toBeUndefined();
        expect(result.current.totalItems).toBeUndefined();
      });
    });

    it('should return undefined position on navigation exception', async () => {
      mockNavigation.mockRejectedValue(new Error('Network error'));

      const props = createDefaultProps();
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.currentPosition).toBeUndefined();
        expect(result.current.totalItems).toBeUndefined();
      });
    });

    it('should log error on navigation exception', async () => {
      const networkError = new Error('Network error');
      mockNavigation.mockRejectedValue(networkError);

      const props = createDefaultProps();
      renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(logger.error).toHaveBeenCalledWith(
          'Error fetching entity navigation:',
          {
            error: networkError,
          }
        );
      });
    });

    it('should not fetch when entityType is empty', async () => {
      const props = createDefaultProps({ entityType: '' });
      renderHook(() => useEntityNavigation(props));

      // Give time for any async calls to occur
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(mockNavigation).not.toHaveBeenCalled();
    });

    it('should not fetch when currentEntityId is undefined', async () => {
      const props = createDefaultProps({ currentEntityId: undefined });
      renderHook(() => useEntityNavigation(props));

      // Give time for any async calls to occur
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(mockNavigation).not.toHaveBeenCalled();
    });
  });

  describe('edge cases', () => {
    it('should handle first entity in list', async () => {
      mockNavigation.mockResolvedValue({
        success: true,
        data: {
          previousId: undefined,
          nextId: 'entity-2',
          currentPosition: 1,
          totalItems: 3,
        },
      });

      const props = createDefaultProps({ currentEntityId: 'entity-1' });
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasPrevious).toBe(false);
        expect(result.current.hasNext).toBe(true);
        expect(result.current.currentPosition).toBe(1);
      });
    });

    it('should handle last entity in list', async () => {
      mockNavigation.mockResolvedValue({
        success: true,
        data: {
          previousId: 'entity-2',
          nextId: undefined,
          currentPosition: 3,
          totalItems: 3,
        },
      });

      const props = createDefaultProps({ currentEntityId: 'entity-3' });
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasPrevious).toBe(true);
        expect(result.current.hasNext).toBe(false);
        expect(result.current.currentPosition).toBe(3);
      });
    });

    it('should handle single entity in list', async () => {
      mockNavigation.mockResolvedValue({
        success: true,
        data: {
          previousId: undefined,
          nextId: undefined,
          currentPosition: 1,
          totalItems: 1,
        },
      });

      const props = createDefaultProps({ currentEntityId: 'only-entity' });
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasPrevious).toBe(false);
        expect(result.current.hasNext).toBe(false);
        expect(result.current.currentPosition).toBe(1);
        expect(result.current.totalItems).toBe(1);
      });
    });

    it('should handle basePath with trailing slash', async () => {
      const props = createDefaultProps({ basePath: '/contacts/' });
      const { result } = renderHook(() => useEntityNavigation(props));

      await waitFor(() => {
        expect(result.current.hasPrevious).toBe(true);
      });

      act(() => {
        result.current.navigateToPrevious();
      });

      // This will result in double slash, which is the current behavior
      expect(mockNavigate).toHaveBeenCalledWith('/contacts//prev-id');
    });
  });
});
