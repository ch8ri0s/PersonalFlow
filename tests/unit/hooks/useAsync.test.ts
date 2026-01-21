import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { useAsync } from '../../../src/renderer/src/hooks/ui/useAsync';

describe('useAsync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('should return initial state with null data, loading false, no error', () => {
      const asyncFn = vi.fn().mockResolvedValue('data');

      const { result } = renderHook(() => useAsync(asyncFn));

      expect(result.current.data).toBeNull();
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBeNull();
      expect(typeof result.current.execute).toBe('function');
      expect(typeof result.current.reset).toBe('function');
    });

    it('should not call async function on mount by default', () => {
      const asyncFn = vi.fn().mockResolvedValue('data');

      renderHook(() => useAsync(asyncFn));

      expect(asyncFn).not.toHaveBeenCalled();
    });

    it('should return stable function references', () => {
      const asyncFn = vi.fn().mockResolvedValue('data');

      const { result, rerender } = renderHook(() => useAsync(asyncFn));

      const executeRef = result.current.execute;
      const resetRef = result.current.reset;

      rerender();

      expect(result.current.execute).toBe(executeRef);
      expect(result.current.reset).toBe(resetRef);
    });
  });

  describe('execute', () => {
    it('should set loading to true when executing', async () => {
      const asyncFn = vi.fn().mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve('data'), 100))
      );

      const { result } = renderHook(() => useAsync(asyncFn));

      act(() => {
        result.current.execute();
      });

      expect(result.current.loading).toBe(true);
    });

    it('should set data on successful execution', async () => {
      const asyncFn = vi.fn().mockResolvedValue('test data');

      const { result } = renderHook(() => useAsync(asyncFn));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.data).toBe('test data');
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it('should pass arguments to async function', async () => {
      const asyncFn = vi.fn().mockResolvedValue('result');

      const { result } = renderHook(() =>
        useAsync<string, [string, number]>(asyncFn)
      );

      await act(async () => {
        await result.current.execute('arg1', 42);
      });

      expect(asyncFn).toHaveBeenCalledWith('arg1', 42);
    });

    it('should clear previous error on new execution', async () => {
      const asyncFn = vi
        .fn()
        .mockRejectedValueOnce(new Error('First error'))
        .mockResolvedValueOnce('success');

      const { result } = renderHook(() => useAsync(asyncFn));

      // First call fails
      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.error).not.toBeNull();

      // Second call succeeds
      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.error).toBeNull();
      expect(result.current.data).toBe('success');
    });

    it('should handle multiple sequential executions', async () => {
      let callCount = 0;
      const asyncFn = vi.fn().mockImplementation(async () => {
        callCount++;
        return `result-${callCount}`;
      });

      const { result } = renderHook(() => useAsync(asyncFn));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.data).toBe('result-1');

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.data).toBe('result-2');
      expect(asyncFn).toHaveBeenCalledTimes(2);
    });
  });

  describe('error handling', () => {
    it('should set error on failed execution', async () => {
      const testError = new Error('Test error');
      const asyncFn = vi.fn().mockRejectedValue(testError);

      const { result } = renderHook(() => useAsync(asyncFn));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.error).toEqual(testError);
      expect(result.current.loading).toBe(false);
      expect(result.current.data).toBeNull();
    });

    it('should convert non-Error to Error object', async () => {
      const asyncFn = vi.fn().mockRejectedValue('string error');

      const { result } = renderHook(() => useAsync(asyncFn));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.error).toBeInstanceOf(Error);
      expect(result.current.error?.message).toBe('string error');
    });

    it('should handle rejected promise with number', async () => {
      const asyncFn = vi.fn().mockRejectedValue(404);

      const { result } = renderHook(() => useAsync(asyncFn));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.error).toBeInstanceOf(Error);
      expect(result.current.error?.message).toBe('404');
    });

    it('should handle rejected promise with object', async () => {
      const asyncFn = vi.fn().mockRejectedValue({ code: 'ERR_001' });

      const { result } = renderHook(() => useAsync(asyncFn));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.error).toBeInstanceOf(Error);
      expect(result.current.error?.message).toBe('[object Object]');
    });
  });

  describe('callbacks', () => {
    it('should call onSuccess callback on successful execution', async () => {
      const asyncFn = vi.fn().mockResolvedValue('data');
      const onSuccess = vi.fn();

      const { result } = renderHook(() =>
        useAsync(asyncFn, { onSuccess })
      );

      await act(async () => {
        await result.current.execute();
      });

      expect(onSuccess).toHaveBeenCalledWith('data');
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    it('should call onError callback on failed execution', async () => {
      const testError = new Error('Test error');
      const asyncFn = vi.fn().mockRejectedValue(testError);
      const onError = vi.fn();

      const { result } = renderHook(() =>
        useAsync(asyncFn, { onError })
      );

      await act(async () => {
        await result.current.execute();
      });

      expect(onError).toHaveBeenCalledWith(testError);
      expect(onError).toHaveBeenCalledTimes(1);
    });

    it('should not call onSuccess on error', async () => {
      const asyncFn = vi.fn().mockRejectedValue(new Error('error'));
      const onSuccess = vi.fn();
      const onError = vi.fn();

      const { result } = renderHook(() =>
        useAsync(asyncFn, { onSuccess, onError })
      );

      await act(async () => {
        await result.current.execute();
      });

      expect(onSuccess).not.toHaveBeenCalled();
      expect(onError).toHaveBeenCalled();
    });

    it('should not call onError on success', async () => {
      const asyncFn = vi.fn().mockResolvedValue('data');
      const onSuccess = vi.fn();
      const onError = vi.fn();

      const { result } = renderHook(() =>
        useAsync(asyncFn, { onSuccess, onError })
      );

      await act(async () => {
        await result.current.execute();
      });

      expect(onSuccess).toHaveBeenCalled();
      expect(onError).not.toHaveBeenCalled();
    });

    it('should use latest callbacks after rerender', async () => {
      const asyncFn = vi.fn().mockResolvedValue('data');
      const onSuccess1 = vi.fn();
      const onSuccess2 = vi.fn();

      const { result, rerender } = renderHook(
        ({ onSuccess }) => useAsync(asyncFn, { onSuccess }),
        { initialProps: { onSuccess: onSuccess1 } }
      );

      rerender({ onSuccess: onSuccess2 });

      await act(async () => {
        await result.current.execute();
      });

      expect(onSuccess1).not.toHaveBeenCalled();
      expect(onSuccess2).toHaveBeenCalled();
    });
  });

  describe('reset', () => {
    it('should reset data to null', async () => {
      const asyncFn = vi.fn().mockResolvedValue('data');

      const { result } = renderHook(() => useAsync(asyncFn));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.data).toBe('data');

      act(() => {
        result.current.reset();
      });

      expect(result.current.data).toBeNull();
    });

    it('should reset error to null', async () => {
      const asyncFn = vi.fn().mockRejectedValue(new Error('error'));

      const { result } = renderHook(() => useAsync(asyncFn));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.error).not.toBeNull();

      act(() => {
        result.current.reset();
      });

      expect(result.current.error).toBeNull();
    });

    it('should reset loading to false', async () => {
      const asyncFn = vi.fn().mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve('data'), 1000))
      );

      const { result } = renderHook(() => useAsync(asyncFn));

      act(() => {
        result.current.execute();
      });

      expect(result.current.loading).toBe(true);

      act(() => {
        result.current.reset();
      });

      expect(result.current.loading).toBe(false);
    });

    it('should allow new execution after reset', async () => {
      const asyncFn = vi.fn().mockResolvedValue('new data');

      const { result } = renderHook(() => useAsync(asyncFn));

      await act(async () => {
        await result.current.execute();
      });

      act(() => {
        result.current.reset();
      });

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.data).toBe('new data');
      expect(asyncFn).toHaveBeenCalledTimes(2);
    });
  });

  describe('async function updates', () => {
    it('should use latest async function after rerender', async () => {
      const asyncFn1 = vi.fn().mockResolvedValue('result1');
      const asyncFn2 = vi.fn().mockResolvedValue('result2');

      const { result, rerender } = renderHook(
        ({ fn }) => useAsync(fn),
        { initialProps: { fn: asyncFn1 } }
      );

      rerender({ fn: asyncFn2 });

      await act(async () => {
        await result.current.execute();
      });

      expect(asyncFn1).not.toHaveBeenCalled();
      expect(asyncFn2).toHaveBeenCalled();
      expect(result.current.data).toBe('result2');
    });
  });

  describe('unmount handling', () => {
    it('should not update state after unmount', async () => {
      let resolvePromise: (value: string) => void;
      const asyncFn = vi.fn().mockImplementation(
        () => new Promise<string>((resolve) => {
          resolvePromise = resolve;
        })
      );

      const { result, unmount } = renderHook(() => useAsync(asyncFn));

      act(() => {
        result.current.execute();
      });

      expect(result.current.loading).toBe(true);

      // Unmount before promise resolves
      unmount();

      // Resolve the promise after unmount
      await act(async () => {
        resolvePromise!('data');
        await vi.runAllTimersAsync();
      });

      // No error should be thrown
    });

    it('should not call callbacks after unmount on success', async () => {
      let resolvePromise: (value: string) => void;
      const asyncFn = vi.fn().mockImplementation(
        () => new Promise<string>((resolve) => {
          resolvePromise = resolve;
        })
      );
      const onSuccess = vi.fn();

      const { result, unmount } = renderHook(() =>
        useAsync(asyncFn, { onSuccess })
      );

      act(() => {
        result.current.execute();
      });

      unmount();

      await act(async () => {
        resolvePromise!('data');
        await vi.runAllTimersAsync();
      });

      expect(onSuccess).not.toHaveBeenCalled();
    });

    it('should not call callbacks after unmount on error', async () => {
      let rejectPromise: (error: Error) => void;
      const asyncFn = vi.fn().mockImplementation(
        () => new Promise<string>((_, reject) => {
          rejectPromise = reject;
        })
      );
      const onError = vi.fn();

      const { result, unmount } = renderHook(() =>
        useAsync(asyncFn, { onError })
      );

      act(() => {
        result.current.execute();
      });

      unmount();

      await act(async () => {
        rejectPromise!(new Error('error'));
        await vi.runAllTimersAsync();
      });

      expect(onError).not.toHaveBeenCalled();
    });
  });

  describe('typed return values', () => {
    it('should handle object return types', async () => {
      interface User {
        id: number;
        name: string;
      }

      const asyncFn = vi.fn().mockResolvedValue({ id: 1, name: 'John' });

      const { result } = renderHook(() => useAsync<User>(asyncFn));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.data).toEqual({ id: 1, name: 'John' });
      expect(result.current.data?.id).toBe(1);
      expect(result.current.data?.name).toBe('John');
    });

    it('should handle array return types', async () => {
      const asyncFn = vi.fn().mockResolvedValue([1, 2, 3]);

      const { result } = renderHook(() => useAsync<number[]>(asyncFn));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.data).toEqual([1, 2, 3]);
      expect(result.current.data?.length).toBe(3);
    });

    it('should handle void return type', async () => {
      const asyncFn = vi.fn().mockResolvedValue(undefined);

      const { result } = renderHook(() => useAsync<void>(asyncFn));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.data).toBeUndefined();
      expect(result.current.error).toBeNull();
    });
  });

  describe('complex scenarios', () => {
    it('should handle rapid successive calls', async () => {
      let callCount = 0;
      const asyncFn = vi.fn().mockImplementation(async () => {
        callCount++;
        return `result-${callCount}`;
      });

      const { result } = renderHook(() => useAsync(asyncFn));

      // Make multiple rapid calls
      await act(async () => {
        result.current.execute();
        result.current.execute();
        result.current.execute();
        await vi.runAllTimersAsync();
      });

      // All calls should complete
      expect(asyncFn).toHaveBeenCalledTimes(3);
    });

    it('should handle execution with empty options', async () => {
      const asyncFn = vi.fn().mockResolvedValue('data');

      const { result } = renderHook(() => useAsync(asyncFn, {}));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.data).toBe('data');
    });

    it('should handle execution with undefined options', async () => {
      const asyncFn = vi.fn().mockResolvedValue('data');

      const { result } = renderHook(() => useAsync(asyncFn, undefined));

      await act(async () => {
        await result.current.execute();
      });

      expect(result.current.data).toBe('data');
    });
  });
});
