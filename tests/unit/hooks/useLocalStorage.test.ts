import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useLocalStorage } from '../../../src/renderer/src/hooks/ui/useLocalStorage';

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('useLocalStorage', () => {
  const testKey = 'test-key';
  let localStorageMock: {
    getItem: ReturnType<typeof vi.fn>;
    setItem: ReturnType<typeof vi.fn>;
    removeItem: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    localStorageMock = {
      getItem: vi.fn(),
      setItem: vi.fn(),
      removeItem: vi.fn(),
      clear: vi.fn(),
    };

    Object.defineProperty(window, 'localStorage', {
      value: localStorageMock,
      writable: true,
    });

    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('initialization', () => {
    it('should return initial value when localStorage is empty', () => {
      localStorageMock.getItem.mockReturnValue(null);

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 'defaultValue')
      );

      expect(result.current[0]).toBe('defaultValue');
      expect(localStorageMock.getItem).toHaveBeenCalledWith(testKey);
    });

    it('should return stored value when localStorage has data', () => {
      localStorageMock.getItem.mockReturnValue(JSON.stringify('storedValue'));

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 'defaultValue')
      );

      expect(result.current[0]).toBe('storedValue');
    });

    it('should handle complex objects', () => {
      const storedObject = { name: 'test', count: 42, nested: { value: true } };
      localStorageMock.getItem.mockReturnValue(JSON.stringify(storedObject));

      const { result } = renderHook(() =>
        useLocalStorage(testKey, { name: '', count: 0, nested: { value: false } })
      );

      expect(result.current[0]).toEqual(storedObject);
    });

    it('should handle arrays', () => {
      const storedArray = [1, 2, 3, 'test'];
      localStorageMock.getItem.mockReturnValue(JSON.stringify(storedArray));

      const { result } = renderHook(() =>
        useLocalStorage<(number | string)[]>(testKey, [])
      );

      expect(result.current[0]).toEqual(storedArray);
    });

    it('should fallback to initial value on parse error', async () => {
      const { logger } = await import('../../../src/renderer/src/utils/logger');
      localStorageMock.getItem.mockReturnValue('invalid json {{{');

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 'defaultValue')
      );

      expect(result.current[0]).toBe('defaultValue');
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(`Error reading localStorage key "${testKey}"`),
        expect.any(Object)
      );
    });
  });

  describe('setValue', () => {
    it('should update state and localStorage with direct value', () => {
      localStorageMock.getItem.mockReturnValue(null);

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 'initial')
      );

      act(() => {
        result.current[1]('updated');
      });

      expect(result.current[0]).toBe('updated');
      expect(localStorageMock.setItem).toHaveBeenCalledWith(
        testKey,
        JSON.stringify('updated')
      );
    });

    it('should update state and localStorage with function updater', () => {
      localStorageMock.getItem.mockReturnValue(JSON.stringify(5));

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 0)
      );

      act(() => {
        result.current[1]((prev) => prev + 1);
      });

      expect(result.current[0]).toBe(6);
      expect(localStorageMock.setItem).toHaveBeenCalledWith(
        testKey,
        JSON.stringify(6)
      );
    });

    it('should handle object updates', () => {
      localStorageMock.getItem.mockReturnValue(null);

      const { result } = renderHook(() =>
        useLocalStorage(testKey, { count: 0 })
      );

      act(() => {
        result.current[1]({ count: 10 });
      });

      expect(result.current[0]).toEqual({ count: 10 });
      expect(localStorageMock.setItem).toHaveBeenCalledWith(
        testKey,
        JSON.stringify({ count: 10 })
      );
    });

    it('should handle array updates', () => {
      localStorageMock.getItem.mockReturnValue(JSON.stringify([1, 2]));

      const { result } = renderHook(() =>
        useLocalStorage<number[]>(testKey, [])
      );

      act(() => {
        result.current[1]((prev) => [...prev, 3]);
      });

      expect(result.current[0]).toEqual([1, 2, 3]);
    });

    it('should handle boolean values', () => {
      localStorageMock.getItem.mockReturnValue(JSON.stringify(false));

      const { result } = renderHook(() =>
        useLocalStorage(testKey, true)
      );

      expect(result.current[0]).toBe(false);

      act(() => {
        result.current[1](true);
      });

      expect(result.current[0]).toBe(true);
      expect(localStorageMock.setItem).toHaveBeenCalledWith(
        testKey,
        JSON.stringify(true)
      );
    });

    it('should handle null values', () => {
      localStorageMock.getItem.mockReturnValue(null);

      const { result } = renderHook(() =>
        useLocalStorage<string | null>(testKey, 'default')
      );

      act(() => {
        result.current[1](null);
      });

      expect(result.current[0]).toBeNull();
      expect(localStorageMock.setItem).toHaveBeenCalledWith(
        testKey,
        JSON.stringify(null)
      );
    });

    it('should handle localStorage setItem errors gracefully', async () => {
      const { logger } = await import('../../../src/renderer/src/utils/logger');
      localStorageMock.getItem.mockReturnValue(null);
      localStorageMock.setItem.mockImplementation(() => {
        throw new Error('Storage quota exceeded');
      });

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 'initial')
      );

      act(() => {
        result.current[1]('updated');
      });

      // State should still be updated even if localStorage fails
      expect(result.current[0]).toBe('updated');
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(`Error setting localStorage key "${testKey}"`),
        expect.any(Object)
      );
    });
  });

  describe('removeValue', () => {
    it('should remove item from localStorage and reset to initial value', () => {
      localStorageMock.getItem.mockReturnValue(JSON.stringify('stored'));

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 'initial')
      );

      expect(result.current[0]).toBe('stored');

      act(() => {
        result.current[2](); // removeValue
      });

      expect(localStorageMock.removeItem).toHaveBeenCalledWith(testKey);
      expect(result.current[0]).toBe('initial');
    });

    it('should handle removeItem errors gracefully', async () => {
      const { logger } = await import('../../../src/renderer/src/utils/logger');
      localStorageMock.getItem.mockReturnValue(JSON.stringify('stored'));
      localStorageMock.removeItem.mockImplementation(() => {
        throw new Error('Storage error');
      });

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 'initial')
      );

      act(() => {
        result.current[2]();
      });

      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(`Error removing localStorage key "${testKey}"`),
        expect.any(Object)
      );
    });
  });

  describe('cross-tab synchronization', () => {
    it('should update state when storage event is fired for the same key', () => {
      localStorageMock.getItem.mockReturnValue(JSON.stringify('initial'));

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 'default')
      );

      expect(result.current[0]).toBe('initial');

      // Simulate storage event from another tab
      act(() => {
        const storageEvent = new StorageEvent('storage', {
          key: testKey,
          newValue: JSON.stringify('updated-from-other-tab'),
          oldValue: JSON.stringify('initial'),
        });
        window.dispatchEvent(storageEvent);
      });

      expect(result.current[0]).toBe('updated-from-other-tab');
    });

    it('should not update state for different storage keys', () => {
      localStorageMock.getItem.mockReturnValue(JSON.stringify('initial'));

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 'default')
      );

      act(() => {
        const storageEvent = new StorageEvent('storage', {
          key: 'different-key',
          newValue: JSON.stringify('other-value'),
        });
        window.dispatchEvent(storageEvent);
      });

      expect(result.current[0]).toBe('initial');
    });

    it('should not update state when newValue is null', () => {
      localStorageMock.getItem.mockReturnValue(JSON.stringify('initial'));

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 'default')
      );

      act(() => {
        const storageEvent = new StorageEvent('storage', {
          key: testKey,
          newValue: null,
        });
        window.dispatchEvent(storageEvent);
      });

      expect(result.current[0]).toBe('initial');
    });

    it('should handle JSON parse errors in storage events', async () => {
      const { logger } = await import('../../../src/renderer/src/utils/logger');
      localStorageMock.getItem.mockReturnValue(JSON.stringify('initial'));

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 'default')
      );

      act(() => {
        const storageEvent = new StorageEvent('storage', {
          key: testKey,
          newValue: 'invalid-json{{{',
        });
        window.dispatchEvent(storageEvent);
      });

      // Should not update on parse error
      expect(result.current[0]).toBe('initial');
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(`Error parsing storage event for key "${testKey}"`),
        expect.any(Object)
      );
    });

    it('should cleanup event listener on unmount', () => {
      const removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');
      localStorageMock.getItem.mockReturnValue(null);

      const { unmount } = renderHook(() =>
        useLocalStorage(testKey, 'default')
      );

      unmount();

      expect(removeEventListenerSpy).toHaveBeenCalledWith(
        'storage',
        expect.any(Function)
      );

      removeEventListenerSpy.mockRestore();
    });
  });

  describe('type safety', () => {
    it('should work with typed objects', () => {
      interface UserSettings {
        theme: 'light' | 'dark';
        notifications: boolean;
      }

      const defaultSettings: UserSettings = {
        theme: 'light',
        notifications: true,
      };

      localStorageMock.getItem.mockReturnValue(null);

      const { result } = renderHook(() =>
        useLocalStorage<UserSettings>(testKey, defaultSettings)
      );

      act(() => {
        result.current[1]({ theme: 'dark', notifications: false });
      });

      expect(result.current[0]).toEqual({
        theme: 'dark',
        notifications: false,
      });
    });

    it('should work with union types', () => {
      localStorageMock.getItem.mockReturnValue(null);

      const { result } = renderHook(() =>
        useLocalStorage<'option1' | 'option2' | 'option3'>(testKey, 'option1')
      );

      act(() => {
        result.current[1]('option2');
      });

      expect(result.current[0]).toBe('option2');
    });
  });

  describe('edge cases', () => {
    it('should handle empty string key', () => {
      localStorageMock.getItem.mockReturnValue(null);

      const { result } = renderHook(() =>
        useLocalStorage('', 'default')
      );

      expect(result.current[0]).toBe('default');
      expect(localStorageMock.getItem).toHaveBeenCalledWith('');
    });

    it('should handle very long values', () => {
      localStorageMock.getItem.mockReturnValue(null);
      const longString = 'a'.repeat(10000);

      const { result } = renderHook(() =>
        useLocalStorage(testKey, '')
      );

      act(() => {
        result.current[1](longString);
      });

      expect(result.current[0]).toBe(longString);
      expect(localStorageMock.setItem).toHaveBeenCalledWith(
        testKey,
        JSON.stringify(longString)
      );
    });

    it('should handle special characters in values', () => {
      localStorageMock.getItem.mockReturnValue(null);
      const specialChars = '!@#$%^&*()_+-=[]{}|;\':",./<>?`~\n\t';

      const { result } = renderHook(() =>
        useLocalStorage(testKey, '')
      );

      act(() => {
        result.current[1](specialChars);
      });

      expect(result.current[0]).toBe(specialChars);
    });

    it('should handle Date objects (serialized to string)', () => {
      const date = new Date('2024-01-01T00:00:00.000Z');
      localStorageMock.getItem.mockReturnValue(null);

      const { result } = renderHook(() =>
        useLocalStorage<Date | null>(testKey, null)
      );

      act(() => {
        result.current[1](date);
      });

      // Dates are serialized to ISO strings by JSON.stringify
      expect(localStorageMock.setItem).toHaveBeenCalledWith(
        testKey,
        JSON.stringify(date)
      );
    });

    it('should handle number 0 correctly', () => {
      localStorageMock.getItem.mockReturnValue(JSON.stringify(0));

      const { result } = renderHook(() =>
        useLocalStorage(testKey, 10)
      );

      expect(result.current[0]).toBe(0);
    });

    it('should handle empty array correctly', () => {
      localStorageMock.getItem.mockReturnValue(JSON.stringify([]));

      const { result } = renderHook(() =>
        useLocalStorage<string[]>(testKey, ['default'])
      );

      expect(result.current[0]).toEqual([]);
    });

    it('should handle empty object correctly', () => {
      localStorageMock.getItem.mockReturnValue(JSON.stringify({}));

      const { result } = renderHook(() =>
        useLocalStorage(testKey, { default: true })
      );

      expect(result.current[0]).toEqual({});
    });
  });

  describe('multiple hooks with same key', () => {
    it('should start with the same stored value', () => {
      localStorageMock.getItem.mockReturnValue(JSON.stringify('shared-value'));

      const { result: result1 } = renderHook(() =>
        useLocalStorage(testKey, 'default1')
      );
      const { result: result2 } = renderHook(() =>
        useLocalStorage(testKey, 'default2')
      );

      expect(result1.current[0]).toBe('shared-value');
      expect(result2.current[0]).toBe('shared-value');
    });
  });
});
