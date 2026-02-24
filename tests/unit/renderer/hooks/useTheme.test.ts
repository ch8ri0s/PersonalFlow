/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTheme } from '../../../../src/renderer/src/hooks/app/useTheme';

describe('useTheme', () => {
  let matchMediaListeners: Map<string, ((e: any) => void)[]>;

  beforeEach(() => {
    // Clear localStorage
    localStorage.clear();

    // Remove dark class from document
    document.documentElement.classList.remove('dark');

    // Track media query listeners
    matchMediaListeners = new Map();

    // Mock matchMedia
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addColorScheme: vi.fn(),
        addEventListener: vi.fn((event: string, handler: () => void) => {
          const key = `${query}:${event}`;
          if (!matchMediaListeners.has(key)) {
            matchMediaListeners.set(key, []);
          }
          matchMediaListeners.get(key)!.push(handler);
        }),
        removeEventListener: vi.fn((event: string, handler: () => void) => {
          const key = `${query}:${event}`;
          const listeners = matchMediaListeners.get(key);
          if (listeners) {
            const idx = listeners.indexOf(handler);
            if (idx >= 0) listeners.splice(idx, 1);
          }
        }),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  describe('Initialization', () => {
    it('should default to system theme when no localStorage value', () => {
      const { result } = renderHook(() => useTheme());

      expect(result.current.themeMode).toBe('system');
    });

    it('should read theme from localStorage on mount', () => {
      localStorage.setItem('theme', 'dark');

      const { result } = renderHook(() => useTheme());

      expect(result.current.themeMode).toBe('dark');
    });

    it('should fallback to legacy themeMode key', () => {
      localStorage.setItem('themeMode', 'light');

      const { result } = renderHook(() => useTheme());

      expect(result.current.themeMode).toBe('light');
    });

    it('should prefer theme key over legacy themeMode key', () => {
      localStorage.setItem('theme', 'dark');
      localStorage.setItem('themeMode', 'light');

      const { result } = renderHook(() => useTheme());

      expect(result.current.themeMode).toBe('dark');
    });

    it('should ignore invalid localStorage value and default to system', () => {
      localStorage.setItem('theme', 'invalid-value');

      const { result } = renderHook(() => useTheme());

      expect(result.current.themeMode).toBe('system');
    });
  });

  describe('Theme Application', () => {
    it('should add dark class when theme is dark', () => {
      const { result } = renderHook(() => useTheme());

      act(() => {
        result.current.setThemeMode('dark');
      });

      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(result.current.isDarkMode).toBe(true);
    });

    it('should remove dark class when theme is light', () => {
      document.documentElement.classList.add('dark');

      const { result } = renderHook(() => useTheme());

      act(() => {
        result.current.setThemeMode('light');
      });

      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(result.current.isDarkMode).toBe(false);
    });

    it('should persist theme to localStorage with theme key', () => {
      const { result } = renderHook(() => useTheme());

      act(() => {
        result.current.setThemeMode('dark');
      });

      expect(localStorage.getItem('theme')).toBe('dark');
    });
  });

  describe('System Theme', () => {
    it('should follow system preference when set to system', () => {
      // System prefers dark
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation((query: string) => ({
          matches: query === '(prefers-color-scheme: dark)',
          media: query,
          onchange: null,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      });

      const { result } = renderHook(() => useTheme());

      // Should default to system and follow the dark preference
      expect(result.current.themeMode).toBe('system');
      expect(result.current.isDarkMode).toBe(true);
    });
  });

  describe('setThemeMode', () => {
    it('should update themeMode state', () => {
      const { result } = renderHook(() => useTheme());

      act(() => {
        result.current.setThemeMode('dark');
      });

      expect(result.current.themeMode).toBe('dark');

      act(() => {
        result.current.setThemeMode('light');
      });

      expect(result.current.themeMode).toBe('light');

      act(() => {
        result.current.setThemeMode('system');
      });

      expect(result.current.themeMode).toBe('system');
    });
  });
});
