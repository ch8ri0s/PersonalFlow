/**
 * Unit tests for useNotesStorage hook
 * Story 17.1: Notes Storage Path in Settings
 *
 * Tests fetching notes path, changing path, showing in folder,
 * copying to clipboard, and error states.
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useNotesStorage } from '../../../src/renderer/src/hooks/useNotesStorage';

// Mock window.kg API
const mockInvoke = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();

  global.window = {
    kg: {
      invoke: mockInvoke,
    },
    setTimeout: globalThis.setTimeout,
  } as any;

  // Mock clipboard
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    writable: true,
    configurable: true,
  });
});

describe('useNotesStorage', () => {
  const mockNotesPath =
    '/Users/test/Library/Application Support/PersonalFlow/notes';

  it('should fetch notes path on mount', async () => {
    mockInvoke.mockResolvedValue({
      success: true,
      data: { notes_path: mockNotesPath },
    });

    const { result } = renderHook(() => useNotesStorage());

    // Initially loading
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      // Wait for fetch to complete
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.notesInfo).toEqual({ notesPath: mockNotesPath });
    expect(result.current.error).toBeNull();
    expect(mockInvoke).toHaveBeenCalledWith('kg:settings:get-notes-path', {});
  });

  it('should set error when fetch fails', async () => {
    mockInvoke.mockResolvedValue({
      success: false,
      error: 'NoteFileService not available',
    });

    const { result } = renderHook(() => useNotesStorage());

    await act(async () => {});

    expect(result.current.isLoading).toBe(false);
    expect(result.current.notesInfo).toBeNull();
    expect(result.current.error).toBe('NoteFileService not available');
  });

  it('should set error on fetch exception', async () => {
    mockInvoke.mockRejectedValue(new Error('IPC failed'));

    const { result } = renderHook(() => useNotesStorage());

    await act(async () => {});

    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBe('IPC failed');
  });

  it('should update path on successful changePath', async () => {
    const newPath = '/Users/test/Documents/notes';

    // First call: get-notes-path, second call: change-notes-path
    mockInvoke
      .mockResolvedValueOnce({
        success: true,
        data: { notes_path: mockNotesPath },
      })
      .mockResolvedValueOnce({
        success: true,
        data: { notes_path: newPath },
      });

    const { result } = renderHook(() => useNotesStorage());

    await act(async () => {});

    expect(result.current.notesInfo?.notesPath).toBe(mockNotesPath);

    await act(async () => {
      await result.current.changePath();
    });

    expect(result.current.notesInfo?.notesPath).toBe(newPath);
    expect(result.current.actionError).toBeNull();
    expect(mockInvoke).toHaveBeenCalledWith(
      'kg:settings:change-notes-path',
      {}
    );
  });

  it('should not set actionError when user cancels folder picker', async () => {
    mockInvoke
      .mockResolvedValueOnce({
        success: true,
        data: { notes_path: mockNotesPath },
      })
      .mockResolvedValueOnce({
        success: false,
        error: 'Selection cancelled by user',
      });

    const { result } = renderHook(() => useNotesStorage());

    await act(async () => {});

    await act(async () => {
      await result.current.changePath();
    });

    // Should not show error for user cancellation
    expect(result.current.actionError).toBeNull();
    // Should keep original path
    expect(result.current.notesInfo?.notesPath).toBe(mockNotesPath);
  });

  it('should set actionError when changePath fails', async () => {
    mockInvoke
      .mockResolvedValueOnce({
        success: true,
        data: { notes_path: mockNotesPath },
      })
      .mockResolvedValueOnce({
        success: false,
        error: 'Permission denied',
      });

    const { result } = renderHook(() => useNotesStorage());

    await act(async () => {});

    await act(async () => {
      await result.current.changePath();
    });

    expect(result.current.actionError).toBe('Permission denied');
  });

  it('should set actionError on changePath exception', async () => {
    mockInvoke
      .mockResolvedValueOnce({
        success: true,
        data: { notes_path: mockNotesPath },
      })
      .mockRejectedValueOnce(new Error('IPC channel error'));

    const { result } = renderHook(() => useNotesStorage());

    await act(async () => {});

    await act(async () => {
      await result.current.changePath();
    });

    expect(result.current.actionError).toBe('IPC channel error');
  });

  it('should call showInFolder', async () => {
    mockInvoke
      .mockResolvedValueOnce({
        success: true,
        data: { notes_path: mockNotesPath },
      })
      .mockResolvedValueOnce({ success: true, data: true });

    const { result } = renderHook(() => useNotesStorage());

    await act(async () => {});

    await act(async () => {
      await result.current.showInFolder();
    });

    expect(mockInvoke).toHaveBeenCalledWith(
      'kg:settings:show-notes-folder',
      {}
    );
    expect(result.current.actionError).toBeNull();
  });

  it('should set actionError when showInFolder fails', async () => {
    mockInvoke
      .mockResolvedValueOnce({
        success: true,
        data: { notes_path: mockNotesPath },
      })
      .mockResolvedValueOnce({
        success: false,
        error: 'Folder not found',
      });

    const { result } = renderHook(() => useNotesStorage());

    await act(async () => {});

    await act(async () => {
      await result.current.showInFolder();
    });

    expect(result.current.actionError).toBe('Folder not found');
  });

  it('should copy notes path to clipboard', async () => {
    mockInvoke.mockResolvedValue({
      success: true,
      data: { notes_path: mockNotesPath },
    });

    const { result } = renderHook(() => useNotesStorage());

    await act(async () => {});

    let success = false;
    await act(async () => {
      success = await result.current.copyPath();
    });

    expect(success).toBe(true);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(mockNotesPath);
  });

  it('should return false when copyPath has no path', async () => {
    mockInvoke.mockResolvedValue({
      success: false,
      error: 'Not available',
    });

    const { result } = renderHook(() => useNotesStorage());

    await act(async () => {});

    let success = true;
    await act(async () => {
      success = await result.current.copyPath();
    });

    expect(success).toBe(false);
  });

  it('should clear action error', async () => {
    mockInvoke
      .mockResolvedValueOnce({
        success: true,
        data: { notes_path: mockNotesPath },
      })
      .mockResolvedValueOnce({
        success: false,
        error: 'Something went wrong',
      });

    const { result } = renderHook(() => useNotesStorage());

    await act(async () => {});

    await act(async () => {
      await result.current.showInFolder();
    });

    expect(result.current.actionError).toBe('Something went wrong');

    act(() => {
      result.current.clearActionError();
    });

    expect(result.current.actionError).toBeNull();
  });
});
