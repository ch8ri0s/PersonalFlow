/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useSettings } from '../../../../src/renderer/src/hooks/app/useSettings';

// Mock logger
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock toast
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({
    success: mockToastSuccess,
    error: mockToastError,
  }),
}));

describe('useSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Default successful responses for settings operations
    window.kg = {
      invoke: vi.fn().mockImplementation((channel: string) => {
        if (channel === 'kg:settings:get-all') {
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
              'integrations.gmailConnected': false,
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

      expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:get-all');
      expect(result.current.settings).toMatchObject({
        language: 'en',
        theme: 'system',
        contactsPerPage: 20,
        companiesPerPage: 20,
        showColumnStats: true,
        aiModel: 'embedded',
        debugTraces: false,
        opikEnabled: false,
        gmailConnected: false,
      });
    });

    it('should handle loading errors gracefully', async () => {
      window.kg.invoke = vi.fn().mockRejectedValue(new Error('Backend error'));

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.saveMessage?.type).toBe('error');
      expect(result.current.saveMessage?.text).toBe('Failed to load settings');
    });

    it('should map backend keys to UI keys correctly', async () => {
      window.kg.invoke = vi.fn().mockImplementation((channel: string) => {
        if (channel === 'kg:settings:get-all') {
          return Promise.resolve({
            success: true,
            data: {
              'app.language': 'fr',
              'app.contactsPerPage': 50,
              'integrations.gmailConnected': true,
              'integrations.gmailEmail': 'test@gmail.com',
            },
          });
        }
        return Promise.resolve({ success: true, data: null });
      });

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Verify UI keys are populated from backend dotted notation
      expect(result.current.settings.language).toBe('fr');
      expect(result.current.settings.contactsPerPage).toBe(50);
      expect(result.current.settings.gmailConnected).toBe(true);
      expect(result.current.settings.gmailEmail).toBe('test@gmail.com');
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
      expect(window.kg.settings.update).toHaveBeenCalledWith({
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
          gmailConnected: true,
          gmailEmail: 'test@gmail.com',
          contactsPerPage: 50,
        });
      });

      // Verify backend keys are sent
      expect(window.kg.settings.update).toHaveBeenCalledWith({
        'integrations.gmailConnected': true,
        'integrations.gmailEmail': 'test@gmail.com',
        'app.contactsPerPage': 50,
      });
    });

    it('should handle save errors with toast notification', async () => {
      window.kg.settings.update = vi.fn().mockRejectedValue(new Error('Save failed'));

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
      window.kg.settings.update = vi.fn().mockResolvedValue({
        success: false,
        error: 'Validation error',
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
        expect(window.kg.settings.update).toHaveBeenCalledWith({
          'app.language': 'fr',
        });
      });
    });

    it('should work with Gmail settings fields', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        result.current.updateSetting('gmailConnected', true);
      });

      expect(result.current.settings.gmailConnected).toBe(true);

      await waitFor(() => {
        expect(window.kg.settings.update).toHaveBeenCalledWith({
          'integrations.gmailConnected': true,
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

      expect(window.kg.settings.update).toHaveBeenCalledWith({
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

      expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:get-all');

      await waitFor(() => {
        expect(result.current.settings.language).toBe('fr');
        expect(result.current.settings.contactsPerPage).toBe(100);
      });
    });
  });

  describe('Message Handling', () => {
    it('should show custom message', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.showMessage('success', 'Custom success message');
      });

      expect(result.current.saveMessage).toEqual({
        type: 'success',
        text: 'Custom success message',
      });
    });

    it('should clear message', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.showMessage('error', 'Error message');
      });

      expect(result.current.saveMessage).toBeDefined();

      act(() => {
        result.current.clearMessage();
      });

      expect(result.current.saveMessage).toBeNull();
    });

    it('should auto-clear success messages after 3 seconds', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.showMessage('success', 'Auto-clear test');
      });

      expect(result.current.saveMessage?.type).toBe('success');

      // Wait for auto-clear timeout (3 seconds + buffer)
      await waitFor(
        () => {
          expect(result.current.saveMessage).toBeNull();
        },
        { timeout: 5000 }
      );
    });
  });

  describe('Gmail Integration as Settings Fields', () => {
    it('should handle gmailConnected as a boolean setting', async () => {
      // Override invoke while preserving settings.update
      const origSettings = window.kg.settings;
      window.kg = {
        invoke: vi.fn().mockResolvedValue({
          success: true,
          data: {
            'integrations.gmailConnected': true,
            'integrations.gmailEmail': 'user@gmail.com',
          },
        }),
        settings: origSettings,
      } as any;

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Gmail integration is just fields in settings object
      expect(result.current.settings.gmailConnected).toBe(true);
      expect(result.current.settings.gmailEmail).toBe('user@gmail.com');

      // No separate gmailStatus object
      expect((result.current as any).gmailStatus).toBeUndefined();

      // No Gmail-specific functions
      expect((result.current as any).handleGmailConnect).toBeUndefined();
      expect((result.current as any).handleGmailDisconnect).toBeUndefined();
      expect((result.current as any).refreshGmailStatus).toBeUndefined();
    });

    it('should save Gmail settings like any other setting', async () => {
      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        await result.current.saveSettings({
          gmailConnected: true,
          gmailEmail: 'new@gmail.com',
        });
      });

      expect(window.kg.settings.update).toHaveBeenCalledWith({
        'integrations.gmailConnected': true,
        'integrations.gmailEmail': 'new@gmail.com',
      });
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
      window.kg.settings.update = vi.fn().mockImplementation(async () => {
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
        await result.current.saveSettings({ language: 'fr', contactsPerPage: 50 });
      });

      // Verify the call was made
      expect(window.kg.settings.update).toHaveBeenCalled();

      // Get the actual argument passed
      const updateCall = (window.kg.settings.update as any).mock.calls[0][0];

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

      const updateCall = (window.kg.settings.update as any).mock.calls[0][0];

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

      const updateCall = (window.kg.settings.update as any).mock.calls[0][0];

      // Only the mapped key should be present
      expect(Object.keys(updateCall)).toEqual(['app.language']);
      expect(updateCall['unknownKey']).toBeUndefined();
    });
  });
});
