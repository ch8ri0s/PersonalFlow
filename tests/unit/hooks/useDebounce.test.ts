import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useDebounce } from '../../../src/renderer/src/hooks/ui/useDebounce';

describe('useDebounce', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should return the initial value immediately', () => {
    const { result } = renderHook(() => useDebounce('initial', 500));

    expect(result.current).toBe('initial');
  });

  it('should debounce value updates with default delay', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 500),
      { initialProps: { value: 'initial' } }
    );

    expect(result.current).toBe('initial');

    // Update the value
    rerender({ value: 'updated' });

    // Value should not change immediately
    expect(result.current).toBe('initial');

    // Advance time by less than delay
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current).toBe('initial');

    // Advance time to complete the delay
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe('updated');
  });

  it('should use custom delay', () => {
    const { result, rerender } = renderHook(
      ({ value, delay }) => useDebounce(value, delay),
      { initialProps: { value: 'initial', delay: 1000 } }
    );

    rerender({ value: 'updated', delay: 1000 });

    // Advance by 500ms - should not update yet
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBe('initial');

    // Advance by another 500ms - should update now
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBe('updated');
  });

  it('should reset the timer on rapid value changes', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 500),
      { initialProps: { value: 'initial' } }
    );

    // Rapid updates
    rerender({ value: 'update1' });
    act(() => {
      vi.advanceTimersByTime(200);
    });

    rerender({ value: 'update2' });
    act(() => {
      vi.advanceTimersByTime(200);
    });

    rerender({ value: 'update3' });
    act(() => {
      vi.advanceTimersByTime(200);
    });

    // Still should be initial value
    expect(result.current).toBe('initial');

    // Complete the delay from the last update
    act(() => {
      vi.advanceTimersByTime(300);
    });

    // Should have the last value only
    expect(result.current).toBe('update3');
  });

  it('should handle different types of values', () => {
    // Test with numbers
    const { result: numberResult, rerender: numberRerender } = renderHook(
      ({ value }) => useDebounce(value, 500),
      { initialProps: { value: 0 } }
    );

    numberRerender({ value: 42 });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(numberResult.current).toBe(42);

    // Test with objects
    const initialObj = { name: 'test' };
    const updatedObj = { name: 'updated' };
    const { result: objectResult, rerender: objectRerender } = renderHook(
      ({ value }) => useDebounce(value, 500),
      { initialProps: { value: initialObj } }
    );

    objectRerender({ value: updatedObj });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(objectResult.current).toEqual(updatedObj);

    // Test with arrays
    const { result: arrayResult, rerender: arrayRerender } = renderHook(
      ({ value }) => useDebounce(value, 500),
      { initialProps: { value: [1, 2, 3] } }
    );

    arrayRerender({ value: [4, 5, 6] });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(arrayResult.current).toEqual([4, 5, 6]);
  });

  it('should handle boolean values', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 500),
      { initialProps: { value: false } }
    );

    expect(result.current).toBe(false);

    rerender({ value: true });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBe(true);
  });

  it('should handle null and undefined values', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 500),
      { initialProps: { value: null as string | null } }
    );

    expect(result.current).toBeNull();

    rerender({ value: 'not null' });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBe('not null');

    rerender({ value: null });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBeNull();
  });

  it('should use default delay of 500ms when not provided', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value),
      { initialProps: { value: 'initial' } }
    );

    rerender({ value: 'updated' });

    // Check at 400ms - should not be updated
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(result.current).toBe('initial');

    // Check at 500ms - should be updated
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(result.current).toBe('updated');
  });

  it('should handle delay changes', () => {
    const { result, rerender } = renderHook(
      ({ value, delay }) => useDebounce(value, delay),
      { initialProps: { value: 'initial', delay: 500 } }
    );

    // Update value and change delay
    rerender({ value: 'updated', delay: 1000 });

    // After original delay time
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBe('initial');

    // After new delay time
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBe('updated');
  });

  it('should handle zero delay', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 0),
      { initialProps: { value: 'initial' } }
    );

    rerender({ value: 'updated' });

    // Even with 0 delay, setTimeout still defers
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(result.current).toBe('updated');
  });

  it('should cleanup timeout on unmount', () => {
    const clearTimeoutSpy = vi.spyOn(global, 'clearTimeout');

    const { unmount, rerender } = renderHook(
      ({ value }) => useDebounce(value, 500),
      { initialProps: { value: 'initial' } }
    );

    rerender({ value: 'updated' });

    unmount();

    // Should have called clearTimeout on unmount
    expect(clearTimeoutSpy).toHaveBeenCalled();

    clearTimeoutSpy.mockRestore();
  });

  it('should handle empty string', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 500),
      { initialProps: { value: 'hello' } }
    );

    rerender({ value: '' });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current).toBe('');
  });

  it('should be useful for search input scenarios', () => {
    const searchCallback = vi.fn();

    const { result, rerender } = renderHook(
      ({ value }) => useDebounce(value, 300),
      { initialProps: { value: '' } }
    );

    // Simulate typing "hello" character by character
    rerender({ value: 'h' });
    act(() => { vi.advanceTimersByTime(50); });

    rerender({ value: 'he' });
    act(() => { vi.advanceTimersByTime(50); });

    rerender({ value: 'hel' });
    act(() => { vi.advanceTimersByTime(50); });

    rerender({ value: 'hell' });
    act(() => { vi.advanceTimersByTime(50); });

    rerender({ value: 'hello' });

    // Still shows original value
    expect(result.current).toBe('');

    // After debounce delay, shows final value
    act(() => { vi.advanceTimersByTime(300); });
    expect(result.current).toBe('hello');

    // In a real scenario, you'd only call the search API once
    if (result.current) {
      searchCallback(result.current);
    }
    expect(searchCallback).toHaveBeenCalledTimes(1);
    expect(searchCallback).toHaveBeenCalledWith('hello');
  });
});
