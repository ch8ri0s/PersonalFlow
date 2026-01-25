import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { ReactNode } from 'react';

// Mock the useConfirmationModal hook (now uses Zustand store internally)
const mockConfirm = vi.fn();

vi.mock('../../../src/renderer/src/hooks/ui/useConfirmationModal', () => ({
  useConfirmationModal: () => ({
    confirm: mockConfirm,
  }),
}));

import { useDeleteConfirmation } from '../../../src/renderer/src/hooks/ui/useDeleteConfirmation';

describe('useDeleteConfirmation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('initialization', () => {
    it('should return a function', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      expect(typeof result.current).toBe('function');
    });

    it('should return a stable function reference', () => {
      const { result, rerender } = renderHook(() => useDeleteConfirmation());

      const firstRef = result.current;
      rerender();
      const secondRef = result.current;

      expect(firstRef).toBe(secondRef);
    });
  });

  describe('confirmDelete', () => {
    it('should call confirm with correct options', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      const onConfirm = vi.fn();
      act(() => {
        result.current({
          itemType: 'contact',
          itemName: 'John Doe',
          onConfirm,
        });
      });

      expect(mockConfirm).toHaveBeenCalledTimes(1);
      expect(mockConfirm).toHaveBeenCalledWith({
        title: 'Delete Contact',
        message:
          'Are you sure you want to delete John Doe? This action cannot be undone.',
        confirmText: 'Delete',
        cancelText: 'Cancel',
        variant: 'danger',
        onConfirm,
        onCancel: undefined,
      });
    });

    it('should capitalize itemType in title', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: 'company',
          itemName: 'Acme Corp',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Delete Company',
        })
      );
    });

    it('should use "item" as default itemType when not provided', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemName: 'Test Item',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Delete Item',
        })
      );
    });

    it('should include itemName in message', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: 'reminder',
          itemName: 'Meeting with team',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          message:
            'Are you sure you want to delete Meeting with team? This action cannot be undone.',
        })
      );
    });

    it('should pass onCancel callback when provided', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      const onCancel = vi.fn();
      act(() => {
        result.current({
          itemType: 'contact',
          itemName: 'Jane Doe',
          onConfirm: vi.fn(),
          onCancel,
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          onCancel,
        })
      );
    });

    it('should always set variant to danger', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: 'note',
          itemName: 'Important note',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'danger',
        })
      );
    });

    it('should always set confirmText to Delete', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: 'task',
          itemName: 'Task 1',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          confirmText: 'Delete',
        })
      );
    });

    it('should always set cancelText to Cancel', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: 'document',
          itemName: 'Report.pdf',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          cancelText: 'Cancel',
        })
      );
    });
  });

  describe('itemType capitalization', () => {
    it('should capitalize first letter of lowercase itemType', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: 'meeting',
          itemName: 'Weekly sync',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Delete Meeting',
        })
      );
    });

    it('should handle already capitalized itemType', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: 'Contact',
          itemName: 'John',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Delete Contact',
        })
      );
    });

    it('should handle all uppercase itemType', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: 'API',
          itemName: 'REST API',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Delete API',
        })
      );
    });

    it('should handle single character itemType', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: 'x',
          itemName: 'Something',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Delete X',
        })
      );
    });
  });

  describe('onConfirm callback', () => {
    it('should pass synchronous onConfirm to confirm', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      const onConfirm = vi.fn();
      act(() => {
        result.current({
          itemName: 'Test',
          onConfirm,
        });
      });

      // Extract the passed onConfirm and verify it's the same function
      const passedOptions = mockConfirm.mock.calls[0][0];
      expect(passedOptions.onConfirm).toBe(onConfirm);
    });

    it('should pass async onConfirm to confirm', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      const onConfirm = vi.fn().mockResolvedValue(undefined);
      act(() => {
        result.current({
          itemName: 'Test',
          onConfirm,
        });
      });

      const passedOptions = mockConfirm.mock.calls[0][0];
      expect(passedOptions.onConfirm).toBe(onConfirm);
    });
  });

  describe('multiple calls', () => {
    it('should call confirm multiple times when invoked multiple times', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: 'contact',
          itemName: 'John',
          onConfirm: vi.fn(),
        });
      });

      act(() => {
        result.current({
          itemType: 'company',
          itemName: 'Acme',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledTimes(2);
    });

    it('should pass correct options for each call', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      const onConfirm1 = vi.fn();
      const onConfirm2 = vi.fn();

      act(() => {
        result.current({
          itemType: 'contact',
          itemName: 'John',
          onConfirm: onConfirm1,
        });
      });

      act(() => {
        result.current({
          itemType: 'company',
          itemName: 'Acme',
          onConfirm: onConfirm2,
        });
      });

      expect(mockConfirm).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          title: 'Delete Contact',
          message:
            'Are you sure you want to delete John? This action cannot be undone.',
          onConfirm: onConfirm1,
        })
      );

      expect(mockConfirm).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          title: 'Delete Company',
          message:
            'Are you sure you want to delete Acme? This action cannot be undone.',
          onConfirm: onConfirm2,
        })
      );
    });
  });

  describe('edge cases', () => {
    it('should handle empty itemName', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: 'contact',
          itemName: '',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          message:
            'Are you sure you want to delete ? This action cannot be undone.',
        })
      );
    });

    it('should handle itemName with special characters', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: 'contact',
          itemName: 'John "The Rock" Doe <admin@test.com>',
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          message:
            'Are you sure you want to delete John "The Rock" Doe <admin@test.com>? This action cannot be undone.',
        })
      );
    });

    it('should handle empty string itemType', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      act(() => {
        result.current({
          itemType: '',
          itemName: 'Test',
          onConfirm: vi.fn(),
        });
      });

      // Empty string is falsy, so it should fall back to 'item'
      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Delete Item',
        })
      );
    });

    it('should handle very long itemName', () => {
      const { result } = renderHook(() => useDeleteConfirmation());

      const longName = 'A'.repeat(1000);
      act(() => {
        result.current({
          itemType: 'document',
          itemName: longName,
          onConfirm: vi.fn(),
        });
      });

      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          message: `Are you sure you want to delete ${longName}? This action cannot be undone.`,
        })
      );
    });
  });
});
