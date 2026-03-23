/**
 * Unit Tests: useMergeExecution Hook
 *
 * Tests the merge execution hook behavior including success, errors, and loading states.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useMergeExecution } from '../../../../src/renderer/src/hooks/mergeOperations/useMergeExecution';
import type { ServiceResult } from '../../../../src/ipc/createIPCClient';

// Mock window.kg.merge
const mockExecute = vi.fn();

vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('useMergeExecution', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Setup window.kg.merge mock (don't replace entire window — it destroys the happy-dom document)
    (window as any).kg = {
      merge: {
        execute: mockExecute,
      },
    };
  });

  afterEach(() => {
    delete (window as any).kg;
  });

  it('should have correct initial state', () => {
    const { result } = renderHook(() => useMergeExecution());

    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.executeMerge).toBeDefined();
    expect(result.current.clearError).toBeDefined();
  });

  it('should execute merge successfully', async () => {
    const mockMergeResult = {
      merged_entity: { id: 'contact-1', type: 'Contact' },
      merge_history_id: 'merge-123',
      snapshot_ids: ['snap-1', 'snap-2'],
      deleted_entity_ids: ['contact-2', 'contact-3'],
      relationships_transferred: 5,
    };

    mockExecute.mockResolvedValue({
      success: true,
      data: mockMergeResult,
    } as ServiceResult<any>);

    const onSuccess = vi.fn();
    const { result } = renderHook(() => useMergeExecution(onSuccess));

    const params = {
      primaryEntityId: 'contact-1',
      duplicateEntityIds: ['contact-2', 'contact-3'],
      fieldSelections: { first_name: 'contact-1' },
    };

    let mergeResult: any;
    await act(async () => {
      mergeResult = await result.current.executeMerge(params);
    });

    expect(mockExecute).toHaveBeenCalledWith({
      primaryEntityId: 'contact-1',
      duplicateEntityIds: ['contact-2', 'contact-3'],
      fieldSelections: { first_name: 'contact-1' },
      createSnapshot: true,
    });

    expect(mergeResult).toEqual(mockMergeResult);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(onSuccess).toHaveBeenCalled();
  });

  it('should handle merge execution error', async () => {
    mockExecute.mockResolvedValue({
      success: false,
      error: 'Cannot merge entities of different types',
    } as ServiceResult<any>);

    const { result } = renderHook(() => useMergeExecution());

    const params = {
      primaryEntityId: 'contact-1',
      duplicateEntityIds: ['company-1'],
      fieldSelections: {},
    };

    let mergeResult: any;
    await act(async () => {
      mergeResult = await result.current.executeMerge(params);
    });

    expect(mergeResult).toBeNull();
    expect(result.current.error).toBe('Cannot merge entities of different types');
    expect(result.current.isLoading).toBe(false);
  });

  it('should handle exception during merge execution', async () => {
    mockExecute.mockRejectedValue(new Error('Network error'));

    const { result } = renderHook(() => useMergeExecution());

    const params = {
      primaryEntityId: 'contact-1',
      duplicateEntityIds: ['contact-2'],
      fieldSelections: {},
    };

    let mergeResult: any;
    await act(async () => {
      mergeResult = await result.current.executeMerge(params);
    });

    expect(mergeResult).toBeNull();
    expect(result.current.error).toBe('Network error');
    expect(result.current.isLoading).toBe(false);
  });

  it('should set loading state during merge execution', async () => {
    let resolvePromise: (value: any) => void;
    mockExecute.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePromise = resolve;
        })
    );

    const { result } = renderHook(() => useMergeExecution());

    expect(result.current.isLoading).toBe(false);

    const params = {
      primaryEntityId: 'contact-1',
      duplicateEntityIds: ['contact-2'],
      fieldSelections: {},
    };

    // Start merge execution — don't await so we can observe intermediate loading state
    let mergePromise: Promise<any>;
    act(() => {
      mergePromise = result.current.executeMerge(params);
    });

    // Should be loading after the synchronous part (setIsLoading(true)) runs
    expect(result.current.isLoading).toBe(true);

    // Resolve the mock and await completion
    await act(async () => {
      resolvePromise!({
        success: true,
        data: {
          merged_entity: { id: 'contact-1' },
          merge_history_id: 'merge-123',
          deleted_entity_ids: [],
          relationships_transferred: 0,
        },
      } as ServiceResult<any>);
      await mergePromise!;
    });

    // Should not be loading after completion
    expect(result.current.isLoading).toBe(false);
  });

  it('should clear error', async () => {
    mockExecute.mockResolvedValue({
      success: false,
      error: 'Test error',
    } as ServiceResult<any>);

    const { result } = renderHook(() => useMergeExecution());

    const params = {
      primaryEntityId: 'contact-1',
      duplicateEntityIds: ['contact-2'],
      fieldSelections: {},
    };

    await act(async () => {
      await result.current.executeMerge(params);
    });

    expect(result.current.error).toBe('Test error');

    act(() => {
      result.current.clearError();
    });

    expect(result.current.error).toBeNull();
  });

  it('should respect createSnapshot parameter', async () => {
    mockExecute.mockResolvedValue({
      success: true,
      data: {
        merged_entity: { id: 'contact-1' },
        merge_history_id: 'merge-123',
        deleted_entity_ids: [],
        relationships_transferred: 0,
      },
    } as ServiceResult<any>);

    const { result } = renderHook(() => useMergeExecution());

    const params = {
      primaryEntityId: 'contact-1',
      duplicateEntityIds: ['contact-2'],
      fieldSelections: {},
      createSnapshot: false,
    };

    await act(async () => {
      await result.current.executeMerge(params);
    });

    expect(mockExecute).toHaveBeenCalledWith({
      primaryEntityId: 'contact-1',
      duplicateEntityIds: ['contact-2'],
      fieldSelections: {},
      createSnapshot: false,
    });
  });
});
