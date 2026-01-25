import { useState, useEffect, useCallback } from 'react';
import { logger } from '../../utils/logger';
import { useToast } from './useToast';

export interface Settings {
  // General Settings
  language: 'en' | 'fr';
  theme: 'light' | 'dark' | 'system';
  contactsPerPage: 5 | 10 | 20 | 50 | 100;
  companiesPerPage: 5 | 10 | 20 | 50 | 100;

  // Table Settings
  showColumnStats: boolean;

  // AI Settings
  aiModel: 'embedded' | 'openai';
  openaiApiKey?: string;
  customPrompts?: Record<string, any>;

  // Privacy Settings
  debugTraces: boolean;
  opikEnabled: boolean;

  // Gmail Integration
  gmailConnected: boolean;
  gmailEmail?: string;
}

// Map UI setting keys to backend setting keys (dotted notation)
const SETTING_KEY_MAP: Record<keyof Settings, string> = {
  language: 'app.language',
  theme: 'app.theme',
  contactsPerPage: 'app.contactsPerPage',
  companiesPerPage: 'app.companiesPerPage',
  showColumnStats: 'app.showColumnStats',
  aiModel: 'ai.model',
  openaiApiKey: 'ai.openaiApiKey',
  customPrompts: 'ai.customPrompts',
  debugTraces: 'privacy.debugTraces',
  opikEnabled: 'privacy.opikEnabled',
  gmailConnected: 'integrations.gmailConnected',
  gmailEmail: 'integrations.gmailEmail',
};

// Reverse map for loading: backend key -> UI key
const BACKEND_TO_UI_KEY_MAP: Record<string, keyof Settings> =
  Object.fromEntries(
    Object.entries(SETTING_KEY_MAP).map(([uiKey, backendKey]) => [
      backendKey,
      uiKey as keyof Settings,
    ])
  ) as Record<string, keyof Settings>;

export interface Message {
  type: 'success' | 'error' | 'info';
  text: string;
}

/**
 * Hook for managing application settings
 * Handles settings state, loading, saving, and UI updates
 */

export const useSettings = (
  initialTheme: 'light' | 'dark' | 'system' = 'system'
) => {
  const [settings, setSettings] = useState<Settings>({
    language: 'en',
    theme: initialTheme,
    contactsPerPage: 20,
    companiesPerPage: 20,
    showColumnStats: true,
    aiModel: 'embedded',
    debugTraces: false,
    opikEnabled: false,
    gmailConnected: false,
  });

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<Message | null>(null);

  const toast = useToast();

  /**
   * Map backend settings to UI settings format
   */
  const mapBackendToUI = useCallback(
    (backendSettings: Record<string, any>): Partial<Settings> => {
      const mapped: Partial<Settings> = {};
      for (const [backendKey, value] of Object.entries(backendSettings)) {
        const uiKey = BACKEND_TO_UI_KEY_MAP[backendKey];
        if (uiKey) {
          (mapped as any)[uiKey] = value;
          logger.info(
            `[USE-SETTINGS] Mapped ${backendKey} -> ${uiKey} =`,
            value
          );
        } else {
          logger.warn(
            `[USE-SETTINGS] No UI key mapping for backend key: ${backendKey}`
          );
        }
      }
      return mapped;
    },
    []
  );

  /**
   * Map UI settings to backend settings format
   */
  const mapUIToBackend = useCallback(
    (uiSettings: Partial<Settings>): Record<string, any> => {
      const mapped: Record<string, any> = {};
      for (const [uiKey, value] of Object.entries(uiSettings)) {
        const backendKey = SETTING_KEY_MAP[uiKey as keyof Settings];
        if (backendKey) {
          mapped[backendKey] = value;
        }
      }
      return mapped;
    },
    []
  );

  /**
   * Show a message to the user
   */
  const showMessage = useCallback((type: Message['type'], text: string) => {
    setSaveMessage({ type, text });
    if (type === 'success') {
      setTimeout(() => setSaveMessage(null), 3000);
    }
  }, []);

  /**
   * Clear the current message
   */
  const clearMessage = useCallback(() => {
    setSaveMessage(null);
  }, []);

  /**
   * Load settings from backend
   */
  const loadSettings = useCallback(async () => {
    try {
      setIsLoading(true);
      logger.info('[USE-SETTINGS] Loading settings from backend...');
      const result = await window.kg.invoke('kg:settings:get-all');

      logger.info('[USE-SETTINGS] Received settings result:', {
        success: result.success,
        dataKeys: result.data ? Object.keys(result.data) : [],
        data: result.data,
      });

      if (result.success && result.data) {
        const mappedSettings = mapBackendToUI(result.data);
        logger.info(
          '[USE-SETTINGS] Setting state with mapped settings:',
          mappedSettings
        );
        setSettings((prev) => ({ ...prev, ...mappedSettings }));
      }
    } catch (error) {
      logger.error('Failed to load settings:', error as any);
      showMessage('error', 'Failed to load settings');
    } finally {
      setIsLoading(false);
    }
  }, [mapBackendToUI, showMessage]);

  /**
   * Save settings to backend
   * Consolidates handleSave and saveSettingsImmediate into one function
   */
  const performSave = useCallback(
    async (settingsToSave: Partial<Settings>, showToast = true) => {
      try {
        setIsSaving(true);

        const backendSettings = mapUIToBackend(settingsToSave);

        // Create a clean plain object for IPC serialization
        // This prevents "Too many properties to enumerate" errors
        // caused by Proxy objects or complex object structures
        const plainSettings: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(backendSettings)) {
          plainSettings[key] = value;
        }

        logger.info('[USE-SETTINGS] Sending settings update to backend:', {
          uiKeys: Object.keys(settingsToSave),
          backendKeys: Object.keys(plainSettings),
          backendSettings: plainSettings,
        });

        const result = await window.kg.settings.update(plainSettings);

        logger.info('[USE-SETTINGS] Received result from backend:', result);

        const isSuccess =
          result &&
          typeof result === 'object' &&
          'success' in result &&
          result.success === true;

        if (isSuccess) {
          setSettings((prev) => ({ ...prev, ...settingsToSave }));

          if (showToast) {
            toast.success('Settings saved', {
              description: 'Your preferences have been updated successfully',
            });
          }
        } else {
          const errorMessage =
            result &&
            typeof result === 'object' &&
            'error' in result &&
            result.error
              ? String(result.error)
              : 'Failed to save settings';
          throw new Error(errorMessage);
        }
      } catch (error) {
        logger.error('Failed to save settings:', error as any);

        if (showToast) {
          toast.error('Failed to save settings', {
            description:
              error instanceof Error
                ? error.message
                : 'An unexpected error occurred',
          });
        }
        throw error;
      } finally {
        setIsSaving(false);
      }
    },
    [mapUIToBackend, toast]
  );

  /**
   * Save settings with toast notification
   */
  const saveSettings = useCallback(
    async (newSettings: Partial<Settings>) => {
      await performSave(newSettings, true);
    },
    [performSave]
  );

  /**
   * Save settings immediately (same as saveSettings now)
   */
  const saveSettingsImmediate = useCallback(
    async (newSettings: Partial<Settings>) => {
      await performSave(newSettings, true);
    },
    [performSave]
  );

  /**
   * Update a single setting
   */
  const updateSetting = useCallback(
    <K extends keyof Settings>(key: K, value: Settings[K]) => {
      const newSettings = { [key]: value } as Partial<Settings>;
      setSettings((prev) => ({ ...prev, [key]: value }));
      saveSettings(newSettings);
    },
    [saveSettings]
  );

  // Load settings on mount
  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  return {
    settings,
    isLoading,
    isSaving,
    saveMessage,
    updateSetting,
    saveSettings,
    saveSettingsImmediate,
    showMessage,
    clearMessage,
    loadSettings,
  };
};
