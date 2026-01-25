import { renderHook, act } from '@testing-library/react';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { useColumnPersistence } from '../../../src/renderer/src/hooks/ui/useColumnPersistence';

// Mock the logger module
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Import logger to access mock
import { logger } from '../../../src/renderer/src/utils/logger';

// Mock localStorage
const localStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};

Object.defineProperty(window, 'localStorage', {
  value: localStorageMock,
});

describe('useColumnPersistence', () => {
  const testKey = 'test-table';
  const defaultVisibility = { col1: true, col2: false };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should initialize with default values when no saved settings exist', () => {
    localStorageMock.getItem.mockReturnValue(null);

    const { result } = renderHook(() =>
      useColumnPersistence({ key: testKey, defaultVisibility })
    );

    expect(result.current.columnVisibility).toEqual(defaultVisibility);
    expect(result.current.columnSizing).toEqual({});
    expect(result.current.columnOrder).toEqual([]);
  });

  it('should load saved settings from localStorage', () => {
    const savedSettings = {
      columnVisibility: { col1: false, col2: true },
      columnSizing: { col1: 100, col2: 200 },
      columnOrder: ['col2', 'col1'],
    };

    localStorageMock.getItem.mockReturnValue(JSON.stringify(savedSettings));

    const { result } = renderHook(() =>
      useColumnPersistence({ key: testKey, defaultVisibility })
    );

    expect(result.current.columnVisibility).toEqual(
      savedSettings.columnVisibility
    );
    expect(result.current.columnSizing).toEqual(savedSettings.columnSizing);
    expect(result.current.columnOrder).toEqual(savedSettings.columnOrder);
  });

  it('should save columnVisibility changes to localStorage', () => {
    localStorageMock.getItem.mockReturnValue(null);

    const { result } = renderHook(() =>
      useColumnPersistence({ key: testKey, defaultVisibility })
    );

    const newVisibility = { col1: false, col2: true };

    act(() => {
      result.current.setColumnVisibility(newVisibility);
    });

    expect(result.current.columnVisibility).toEqual(newVisibility);
    expect(localStorageMock.setItem).toHaveBeenCalledWith(
      `personalflow-table-${testKey}`,
      JSON.stringify({
        columnVisibility: newVisibility,
        columnSizing: {},
        columnOrder: [],
      })
    );
  });

  it('should save columnSizing changes to localStorage', () => {
    localStorageMock.getItem.mockReturnValue(null);

    const { result } = renderHook(() =>
      useColumnPersistence({ key: testKey, defaultVisibility })
    );

    const newSizing = { col1: 150, col2: 250 };

    act(() => {
      result.current.setColumnSizing(newSizing);
    });

    expect(result.current.columnSizing).toEqual(newSizing);
    expect(localStorageMock.setItem).toHaveBeenCalledWith(
      `personalflow-table-${testKey}`,
      JSON.stringify({
        columnVisibility: defaultVisibility,
        columnSizing: newSizing,
        columnOrder: [],
      })
    );
  });

  it('should save columnOrder changes to localStorage', () => {
    localStorageMock.getItem.mockReturnValue(null);

    const { result } = renderHook(() =>
      useColumnPersistence({ key: testKey, defaultVisibility })
    );

    const newOrder = ['col2', 'col1'];

    act(() => {
      result.current.setColumnOrder(newOrder);
    });

    expect(result.current.columnOrder).toEqual(newOrder);
    expect(localStorageMock.setItem).toHaveBeenCalledWith(
      `personalflow-table-${testKey}`,
      JSON.stringify({
        columnVisibility: defaultVisibility,
        columnSizing: {},
        columnOrder: newOrder,
      })
    );
  });

  it('should reset settings and clear localStorage', () => {
    const savedSettings = {
      columnVisibility: { col1: false, col2: true },
      columnSizing: { col1: 100 },
      columnOrder: ['col2', 'col1'],
    };

    localStorageMock.getItem.mockReturnValue(JSON.stringify(savedSettings));

    const { result } = renderHook(() =>
      useColumnPersistence({ key: testKey, defaultVisibility })
    );

    act(() => {
      result.current.resetSettings();
    });

    expect(result.current.columnVisibility).toEqual(defaultVisibility);
    expect(result.current.columnSizing).toEqual({});
    expect(result.current.columnOrder).toEqual([]);
    expect(localStorageMock.removeItem).toHaveBeenCalledWith(
      `personalflow-table-${testKey}`
    );
  });

  it('should return all current settings', () => {
    localStorageMock.getItem.mockReturnValue(null);

    const { result } = renderHook(() =>
      useColumnPersistence({ key: testKey, defaultVisibility })
    );

    const allSettings = result.current.getAllSettings();

    expect(allSettings).toEqual({
      columnVisibility: defaultVisibility,
      columnSizing: {},
      columnOrder: [],
    });
  });

  it('should handle localStorage errors gracefully', () => {
    // Mock localStorage to throw an error
    localStorageMock.getItem.mockImplementation(() => {
      throw new Error('Storage quota exceeded');
    });

    const { result } = renderHook(() =>
      useColumnPersistence({ key: testKey, defaultVisibility })
    );

    // Should fall back to defaults
    expect(result.current.columnVisibility).toEqual(defaultVisibility);
    expect(result.current.columnSizing).toEqual({});
    expect(result.current.columnOrder).toEqual([]);

    // The hook uses logger.warn, not console.warn
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Failed to load table settings'),
      expect.any(Object)
    );
  });

  it('should handle JSON parsing errors gracefully', () => {
    // Mock localStorage to return invalid JSON
    localStorageMock.getItem.mockReturnValue('invalid json');

    const { result } = renderHook(() =>
      useColumnPersistence({ key: testKey, defaultVisibility })
    );

    // Should fall back to defaults
    expect(result.current.columnVisibility).toEqual(defaultVisibility);
    expect(result.current.columnSizing).toEqual({});
    expect(result.current.columnOrder).toEqual([]);

    // The hook uses logger.warn, not console.warn
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Failed to load table settings'),
      expect.any(Object)
    );
  });

  it('should handle localStorage save errors gracefully', () => {
    localStorageMock.getItem.mockReturnValue(null);
    localStorageMock.setItem.mockImplementation(() => {
      throw new Error('Storage quota exceeded');
    });

    const { result } = renderHook(() =>
      useColumnPersistence({ key: testKey, defaultVisibility })
    );

    const newVisibility = { col1: false, col2: true };

    act(() => {
      result.current.setColumnVisibility(newVisibility);
    });

    // State should still be updated
    expect(result.current.columnVisibility).toEqual(newVisibility);

    // The hook uses logger.warn, not console.warn
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Failed to save table settings'),
      expect.any(Object)
    );
  });

  it('should merge saved settings with current settings', () => {
    const initialSettings = {
      columnVisibility: { col1: false },
      columnSizing: { col1: 100 },
    };

    localStorageMock.getItem
      .mockReturnValueOnce(JSON.stringify(initialSettings))
      .mockReturnValue(JSON.stringify(initialSettings));

    const { result } = renderHook(() =>
      useColumnPersistence({ key: testKey, defaultVisibility })
    );

    // Add column order
    const newOrder = ['col2', 'col1'];
    act(() => {
      result.current.setColumnOrder(newOrder);
    });

    // Should merge with existing settings
    expect(localStorageMock.setItem).toHaveBeenCalledWith(
      `personalflow-table-${testKey}`,
      JSON.stringify({
        columnVisibility: { col1: false },
        columnSizing: { col1: 100 },
        columnOrder: newOrder,
      })
    );
  });

  it('should use correct storage key format', () => {
    localStorageMock.getItem.mockReturnValue(null);

    renderHook(() => useColumnPersistence({ key: testKey, defaultVisibility }));

    expect(localStorageMock.getItem).toHaveBeenCalledWith(
      'personalflow-table-test-table'
    );
  });
});
