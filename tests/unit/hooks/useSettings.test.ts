/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import i18n from 'i18next';
import { useSettings } from '../../../src/renderer/src/hooks/app/useSettings';

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock toast
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockToastInfo = vi.fn();

vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({
    success: mockToastSuccess,
    error: mockToastError,
    info: mockToastInfo,
  }),
}));

describe('useSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Default successful responses for settings operations
    window.kg = {
      invoke: vi.fn().mockImplementation((channel: string) => {
        if (channel === 'kg:settings:getAll') {
          return Promise.resolve({
            success: true,
            data: {
              'app.language': 'en',
              'app.theme': 'system',
              'app.contactsPerPage': 20,
              'app.companiesPerPage': 20,
              'app.showColumnStats': true,
              'ai.model': 'embedded',
              'privacy.debugTraces': false,
              'privacy.opikEnabled': false,
            },
          });
        }
        return Promise.resolve({ success: true, data: null });
      }),
      settings: {
        update: vi.fn().mockResolvedValue({ success: true }),
      },
    } as any;
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Settings Loading', () => {
    it('should load settings from backend on mount', async () => {
      const { result } = renderHook(() => useSettings());

      expect(result.current.isLoading).toBe(true);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:getAll', {});
      expect(result.current.settings).toMatchObject({
        language: 'en',
        theme: 'system',
        contactsPerPage: 20,
        companiesPerPage: 20,
        showColumnStats: true,
        debugTraces: false,
        opikEnabled: false,
      });
    });

    it('should handle loading errors gracefully', async () => {
      window.kg.invoke = vi.fn().mockRejectedValue(new Error('Backend error'));

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // DW-221: the failure reaches the user as an error toast.
      expect(mockToastError).toHaveBeenCalledWith('Failed to load settings');
      expect(window.kg.invoke).toHaveBeenCalledTimes(1);
    });

    it('shows an error toast when the backend reports a failed load', async () => {
      window.kg.invoke = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'db locked' });

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(mockToastError).toHaveBeenCalledWith('Failed to load settings');
    });

    it('should map backend keys to UI keys correctly', async () => {
      window.kg = {
        invoke: vi.fn().mockImplementation((channel: string) => {
          if (channel === 'kg:settings:getAll') {
            return Promise.resolve({
              success: true,
              data: {
                'app.language': 'fr',
                'app.contactsPerPage': 50,
                'app.displayDensity': 'compact',
              },
            });
          }
          return Promise.resolve({ success: true, data: null });
        }),
        settings: {
          update: vi.fn().mockResolvedValue({ success: true }),
        },
      } as any;

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Verify UI keys are populated from backend dotted notation
      expect(result.current.settings.language).toBe('fr');
      expect(result.current.settings.contactsPerPage).toBe(50);
      expect(result.current.settings.displayDensity).toBe('compact');
    });

    it('should handle empty backend response', async () => {
      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Should keep default values when backend returns empty
      expect(result.current.settings.language).toBe('en');
      expect(result.current.settings.theme).toBe('system');
    });

    // A language change hands every `useTranslation` subscriber a new `t`.
    // Keying the load on it re-ran `getAll`, and the Settings page swapped to
    // its spinner — unmounting the open consent / integration dialogs.
    it('loads once on mount and never reloads on a language change', async () => {
      const getAllCalls = () =>
        vi
          .mocked(window.kg.invoke)
          .mock.calls.filter(([channel]) => channel === 'kg:settings:getAll')
          .length;
      const { result } = renderHook(() => useSettings());
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(getAllCalls()).toBe(1);

      await act(async () => {
        await i18n.changeLanguage('fr');
      });
      await act(async () => {
        await i18n.changeLanguage('en');
      });

      expect(getAllCalls()).toBe(1);
      expect(result.current.isLoading).toBe(false);
    });
  });

  describe('Settings Saving', () => {
    it('should save settings and show success toast', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        await result.current.saveSettings({ language: 'fr' });
      });

      // Verify backend was called with mapped keys
      expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:update', {
        'app.language': 'fr',
      });

      // Verify toast notification
      expect(mockToastSuccess).toHaveBeenCalledWith('Settings saved', {
        description: 'Your preferences have been updated successfully',
      });

      // Verify local state updated
      expect(result.current.settings.language).toBe('fr');
    });

    it('should map UI keys to backend keys correctly', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        await result.current.saveSettings({
          contactsPerPage: 50,
        });
      });

      // Verify backend keys are sent
      expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:update', {
        'app.contactsPerPage': 50,
      });
    });

    it('should handle save errors with toast notification', async () => {
      window.kg.invoke = vi.fn().mockImplementation((channel: string) => {
        if (channel === 'kg:settings:getAll') {
          return Promise.resolve({ success: true, data: {} });
        }
        return Promise.reject(new Error('Save failed'));
      });

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await expect(
        act(async () => {
          await result.current.saveSettings({ language: 'fr' });
        })
      ).rejects.toThrow('Save failed');

      expect(mockToastError).toHaveBeenCalledWith('Failed to save settings', {
        description: 'Save failed',
      });
    });

    it('should handle backend error response', async () => {
      window.kg.invoke = vi.fn().mockImplementation((channel: string) => {
        if (channel === 'kg:settings:getAll') {
          return Promise.resolve({ success: true, data: {} });
        }
        return Promise.resolve({ success: false, error: 'Validation error' });
      });

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await expect(
        act(async () => {
          await result.current.saveSettings({ language: 'fr' });
        })
      ).rejects.toThrow('Validation error');

      expect(mockToastError).toHaveBeenCalledWith('Failed to save settings', {
        description: 'Validation error',
      });
    });
  });

  describe('updateSetting Function', () => {
    it('should update single setting and save automatically', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        result.current.updateSetting('language', 'fr');
      });

      // Should update local state immediately
      expect(result.current.settings.language).toBe('fr');

      // Should save to backend
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:update', {
          'app.language': 'fr',
        });
      });
    });
  });

  describe('saveSettingsImmediate Function', () => {
    it('should save settings immediately with toast', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        await result.current.saveSettingsImmediate({ theme: 'dark' });
      });

      expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:update', {
        'app.theme': 'dark',
      });

      expect(mockToastSuccess).toHaveBeenCalled();
    });
  });

  describe('loadSettings Function', () => {
    it('should reload settings from backend', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Clear previous calls
      vi.clearAllMocks();

      // Mock updated settings
      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: {
          'app.language': 'fr',
          'app.contactsPerPage': 100,
        },
      });

      await act(async () => {
        await result.current.loadSettings();
      });

      expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:getAll', {});

      await waitFor(() => {
        expect(result.current.settings.language).toBe('fr');
        expect(result.current.settings.contactsPerPage).toBe(100);
      });
    });
  });

  describe('Message Handling', () => {
    // DW-221: showMessage routes to the toast of the matching variant.
    it.each([
      ['success', mockToastSuccess],
      ['error', mockToastError],
      ['info', mockToastInfo],
    ] as const)('shows a %s message as a %s toast', async (type, toastFn) => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      vi.clearAllMocks();

      act(() => {
        result.current.showMessage(type, 'Custom message');
      });

      expect(toastFn).toHaveBeenCalledTimes(1);
      expect(toastFn).toHaveBeenCalledWith('Custom message');
      for (const other of [mockToastSuccess, mockToastError, mockToastInfo]) {
        if (other !== toastFn) expect(other).not.toHaveBeenCalled();
      }
    });

    it('no longer exposes a stored message', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current).not.toHaveProperty('saveMessage');
      expect(result.current).not.toHaveProperty('clearMessage');
    });
  });

  describe('Loading and Saving States', () => {
    it('should set isLoading true during initial load', async () => {
      const { result } = renderHook(() => useSettings());

      expect(result.current.isLoading).toBe(true);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });

    it('should set isSaving true during save operation', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      let savingStateObserved = false;
      let resolvePromise: () => void;
      const savePromise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });

      // Mock a slow save that waits for us to check state
      window.kg.invoke = vi.fn().mockImplementation(async () => {
        await savePromise;
        return { success: true };
      });

      // Start the save operation but don't await it yet
      let savePromiseResult: Promise<void>;
      act(() => {
        savePromiseResult = result.current.saveSettings({ language: 'fr' });
      });

      // Check isSaving state while the save is in progress
      await waitFor(() => {
        if (result.current.isSaving) {
          savingStateObserved = true;
        }
        expect(result.current.isSaving).toBe(true);
      });

      // Now complete the save
      resolvePromise!();

      await act(async () => {
        await savePromiseResult;
      });

      expect(savingStateObserved).toBe(true);
      expect(result.current.isSaving).toBe(false); // Should be false after save
    });
  });

  describe('Initial Theme Parameter', () => {
    it('should use provided initial theme', async () => {
      const { result } = renderHook(() => useSettings('dark'));

      expect(result.current.settings.theme).toBe('dark');

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });

    it('should default to system theme if not provided', async () => {
      const { result } = renderHook(() => useSettings());

      expect(result.current.settings.theme).toBe('system');

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
    });
  });

  describe('IPC Serialization Safety', () => {
    it('should send plain object to IPC to prevent serialization errors', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        await result.current.saveSettings({
          language: 'fr',
          contactsPerPage: 50,
        });
      });

      // Verify the call was made
      expect(window.kg.invoke).toHaveBeenCalled();

      // Get the actual argument passed
      // Find the kg:settings:update call (skip get-all calls from mount)
      const updateCallArgs = (window.kg.invoke as any).mock.calls.find(
        (c: any[]) => c[0] === 'kg:settings:update'
      );
      const updateCall = updateCallArgs?.[1];

      // Verify it's a plain object (not a Proxy, not frozen, etc.)
      expect(typeof updateCall).toBe('object');
      expect(updateCall).not.toBeNull();

      // Verify the object has only the expected keys
      const keys = Object.keys(updateCall);
      expect(keys).toContain('app.language');
      expect(keys).toContain('app.contactsPerPage');

      // Verify the values are correct primitives
      expect(updateCall['app.language']).toBe('fr');
      expect(updateCall['app.contactsPerPage']).toBe(50);

      // Verify it's truly enumerable (this is what was failing before)
      expect(Object.entries(updateCall).length).toBe(2);
    });

    it('should handle complex nested objects by flattening them', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        await result.current.saveSettings({
          language: 'en',
          theme: 'dark',
          debugTraces: true,
        });
      });

      // Find the kg:settings:update call (skip get-all calls from mount)
      const updateCallArgs = (window.kg.invoke as any).mock.calls.find(
        (c: any[]) => c[0] === 'kg:settings:update'
      );
      const updateCall = updateCallArgs?.[1];

      // Verify flattened structure
      expect(updateCall['app.language']).toBe('en');
      expect(updateCall['app.theme']).toBe('dark');
      expect(updateCall['privacy.debugTraces']).toBe(true);
    });

    it('should not include undefined or unmapped keys', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        await result.current.saveSettings({
          language: 'fr',
          unknownKey: 'value', // This key doesn't exist in SETTING_KEY_MAP
        } as any);
      });

      // Find the kg:settings:update call (skip get-all calls from mount)
      const updateCallArgs = (window.kg.invoke as any).mock.calls.find(
        (c: any[]) => c[0] === 'kg:settings:update'
      );
      const updateCall = updateCallArgs?.[1];

      // Only the mapped key should be present
      expect(Object.keys(updateCall)).toEqual(['app.language']);
      expect(updateCall['unknownKey']).toBeUndefined();
    });
  });
});
