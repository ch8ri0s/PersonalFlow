// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '../../utils/logger';
import { useToast } from './useToast';
import { settingsClient } from '../../ipc/clients';

export interface Settings {
  // General Settings
  language: 'en' | 'fr';
  theme: 'light' | 'dark' | 'system';
  palette: 'navy' | 'default' | 'ocean' | 'slate';
  displayDensity: 'comfortable' | 'compact';
  contactsPerPage: 10 | 20 | 50 | 100;
  companiesPerPage: 10 | 20 | 50 | 100;
  autoUpdate: boolean;

  // Table Settings
  showColumnStats: boolean;

  // AI Settings
  customPrompts?: Record<string, any>;

  // AI Provider Settings (Story 29.4)
  aiCloudConsented: boolean;

  // Privacy Settings
  debugTraces: boolean;
  opikEnabled: boolean;

  // Integration Settings — Mac Contacts
  writeBackEnabled: boolean;
  conflictResolutionPolicy:
    | 'prefer_personalflow'
    | 'prefer_apple'
    | 'always_ask';
  syncIntervalMinutes: number;
}

// Map UI setting keys to backend setting keys (dotted notation)
const SETTING_KEY_MAP: Record<keyof Settings, string> = {
  language: 'app.language',
  theme: 'app.theme',
  palette: 'app.palette',
  displayDensity: 'app.displayDensity',
  contactsPerPage: 'app.contactsPerPage',
  companiesPerPage: 'app.companiesPerPage',
  showColumnStats: 'app.showColumnStats',
  autoUpdate: 'app.autoUpdate',
  customPrompts: 'ai.customPrompts',
  aiCloudConsented: 'ai.cloudConsented',
  debugTraces: 'privacy.debugTraces',
  opikEnabled: 'privacy.opikEnabled',
  writeBackEnabled: 'macContacts.writeBackEnabled',
  conflictResolutionPolicy: 'macContacts.conflictResolutionPolicy',
  syncIntervalMinutes: 'macContacts.syncIntervalMinutes',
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
    palette: 'default',
    displayDensity: 'comfortable',
    contactsPerPage: 20 as 10 | 20 | 50 | 100,
    companiesPerPage: 20 as 10 | 20 | 50 | 100,
    showColumnStats: true,
    autoUpdate: true,
    aiCloudConsented: false,
    debugTraces: false,
    opikEnabled: false,
    writeBackEnabled: false,
    conflictResolutionPolicy: 'always_ask',
    syncIntervalMinutes: 30,
  });

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<Message | null>(null);

  const toast = useToast();
  const { t } = useTranslation();
  const messageTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  // `t` changes identity on every `languageChanged`. `loadSettings` reads it
  // through this ref so a language switch never re-runs the load (which used
  // to swap the Settings page for its spinner and drop every open dialog).
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  // Clean up message timer on unmount
  useEffect(() => {
    return () => {
      if (messageTimerRef.current) {
        clearTimeout(messageTimerRef.current);
      }
    };
  }, []);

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
      if (messageTimerRef.current) {
        clearTimeout(messageTimerRef.current);
      }
      messageTimerRef.current = setTimeout(() => setSaveMessage(null), 3000);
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
      const result = await settingsClient.getAll();

      if (result.success && result.data) {
        const mappedSettings = mapBackendToUI(result.data);
        logger.debug('Settings loaded:', mappedSettings);
        setSettings((prev) => ({ ...prev, ...mappedSettings }));
      } else if (!result.success) {
        logger.error('Failed to load settings:', { error: result.error });
        showMessage(
          'error',
          tRef.current('settings.loadFailed', 'Failed to load settings')
        );
      }
    } catch (error) {
      logger.error('Failed to load settings:', {
        error: error instanceof Error ? error.message : String(error),
      });
      showMessage(
        'error',
        tRef.current('settings.loadFailed', 'Failed to load settings')
      );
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

        const result = await settingsClient.update(plainSettings);

        const isSuccess =
          result &&
          typeof result === 'object' &&
          'success' in result &&
          result.success === true;

        if (isSuccess) {
          setSettings((prev) => ({ ...prev, ...settingsToSave }));

          if (showToast) {
            toast.success(t('settings.saved', 'Settings saved'), {
              description: t(
                'settings.savedDescription',
                'Your preferences have been updated successfully'
              ),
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
        logger.error('Failed to save settings:', {
          error: error instanceof Error ? error.message : String(error),
        });

        if (showToast) {
          toast.error(t('settings.saveFailed', 'Failed to save settings'), {
            description:
              error instanceof Error
                ? error.message
                : t('settings.unexpectedError', 'An unexpected error occurred'),
          });
        }
        throw error;
      } finally {
        setIsSaving(false);
      }
    },
    [mapUIToBackend, toast, t]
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

  // Alias for backward compatibility
  const saveSettingsImmediate = saveSettings;

  /**
   * Update a single setting
   */
  const updateSetting = useCallback(
    <K extends keyof Settings>(key: K, value: Settings[K]) => {
      const newSettings = { [key]: value } as Partial<Settings>;
      setSettings((prev) => {
        // Capture previous value for rollback
        const previousValue = prev[key];
        // Optimistically update, then save
        saveSettings(newSettings).catch(() => {
          // Rollback on failure
          setSettings((current) => ({ ...current, [key]: previousValue }));
        });
        return { ...prev, [key]: value };
      });

      // Broadcast pagination changes so tables stay in sync
      if (key === 'contactsPerPage' || key === 'companiesPerPage') {
        window.dispatchEvent(
          new CustomEvent('personalflow:page-size-changed', {
            detail: { key, value },
          })
        );
      }
    },
    [saveSettings]
  );

  /**
   * Update multiple settings in a single save (one IPC call, one toast)
   */
  const updateSettings = useCallback(
    (changes: Partial<Settings>) => {
      setSettings((prev) => {
        // Capture previous values for rollback
        const previousValues: Partial<Settings> = {};
        for (const key of Object.keys(changes) as (keyof Settings)[]) {
          (previousValues as any)[key] = prev[key];
        }
        // Optimistically update, then save
        saveSettings(changes).catch(() => {
          // Rollback on failure
          setSettings((current) => ({ ...current, ...previousValues }));
        });
        return { ...prev, ...changes };
      });

      // Broadcast pagination changes so tables stay in sync
      for (const [key, value] of Object.entries(changes)) {
        if (key === 'contactsPerPage' || key === 'companiesPerPage') {
          window.dispatchEvent(
            new CustomEvent('personalflow:page-size-changed', {
              detail: { key, value },
            })
          );
        }
      }
    },
    [saveSettings]
  );

  // Load settings once on mount: every dependency of `loadSettings` is stable.
  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  // Apply display density to DOM whenever it changes
  useEffect(() => {
    const density = settings.displayDensity;
    if (density === 'compact') {
      document.documentElement.setAttribute('data-density', 'compact');
    } else {
      document.documentElement.removeAttribute('data-density');
    }
    localStorage.setItem('displayDensity', density);
  }, [settings.displayDensity]);

  return {
    settings,
    isLoading,
    isSaving,
    saveMessage,
    updateSetting,
    updateSettings,
    saveSettings,
    saveSettingsImmediate,
    showMessage,
    clearMessage,
    loadSettings,
  };
};
