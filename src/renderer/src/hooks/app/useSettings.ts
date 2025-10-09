import { useState, useEffect, useCallback } from 'react';
import { logger } from '../../utils/logger';
import { useToast } from '../useToast';
// Removed: import { useSafeApiCall } from './useServiceReadiness';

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

export interface IntegrationStatus {
  connected: boolean;
  email?: string;
  lastSync?: Date;
}

// eslint-disable-next-line max-lines-per-function -- Settings hook manages comprehensive state and integration logic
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
  const [gmailStatus, setGmailStatus] = useState<IntegrationStatus | null>(
    null
  );
  const [linkedinStatus, setLinkedinStatus] =
    useState<IntegrationStatus | null>(null);
  const [macContactsStatus, setMacContactsStatus] =
    useState<IntegrationStatus | null>(null);

  // Toast notifications
  const toast = useToast();

  // Don't use safeCall for settings - settings should always be available
  // const { safeCall } = useSafeApiCall();

  // Load settings on mount
  useEffect(() => {
    loadSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Only load on mount
  }, []);

  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity -- Settings loading requires multiple conditional checks
  const loadSettings = async () => {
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
        // Map backend keys to UI keys
        const mappedSettings: Partial<Settings> = {};
        for (const [backendKey, value] of Object.entries(result.data)) {
          const uiKey = BACKEND_TO_UI_KEY_MAP[backendKey];
          if (uiKey) {
            (mappedSettings as any)[uiKey] = value;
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

        logger.info(
          '[USE-SETTINGS] Setting state with mapped settings:',
          mappedSettings
        );

        setSettings((prevSettings) => ({
          ...prevSettings,
          ...mappedSettings,
        }));
      }

      // Load Gmail status
      try {
        const gmailResult = await window.kg.invoke('gmail:getStatus');
        if (gmailResult.success) {
          setGmailStatus({
            connected: gmailResult.data.connected,
            email: gmailResult.data.email,
            lastSync: gmailResult.data.lastSync
              ? new Date(gmailResult.data.lastSync)
              : undefined,
          });
        }
      } catch (error) {
        logger.debug('Gmail status not available:', error as any);
      }

      // Load LinkedIn status
      try {
        const linkedinResult = await window.kg.invoke('linkedin:getStatus');
        if (linkedinResult.success) {
          setLinkedinStatus({
            connected: linkedinResult.data.connected,
            email: linkedinResult.data.user_email,
            lastSync: linkedinResult.data.lastSync
              ? new Date(linkedinResult.data.lastSync)
              : undefined,
          });
        }
      } catch (error) {
        logger.debug('LinkedIn status not available:', error as any);
      }

      // Load Mac Contacts status
      try {
        const macContactsResult = await window.kg.invoke(
          'macContacts:getStatus'
        );
        if (macContactsResult.success) {
          setMacContactsStatus({
            connected: macContactsResult.data.connected,
            lastSync: macContactsResult.data.lastSync
              ? new Date(macContactsResult.data.lastSync)
              : undefined,
          });
        }
      } catch (error) {
        logger.debug('Mac Contacts status not available:', error as any);
      }
    } catch (error) {
      logger.error('Failed to load settings:', error as any);
      showMessage('error', 'Failed to load settings');
    } finally {
      setIsLoading(false);
    }
  };

  // Auto-save functionality
  const handleSave = useCallback(
    // eslint-disable-next-line complexity -- Settings saving requires multiple validation checks
    async (settingsToSave: Partial<Settings>) => {
      try {
        setIsSaving(true);

        // Map UI keys to backend keys before saving
        const backendSettings: Record<string, any> = {};
        for (const [uiKey, value] of Object.entries(settingsToSave)) {
          const backendKey = SETTING_KEY_MAP[uiKey as keyof Settings];
          if (backendKey) {
            backendSettings[backendKey] = value;
          }
        }

        logger.info('[USE-SETTINGS] Sending settings update to backend:', {
          uiKeys: Object.keys(settingsToSave),
          backendKeys: Object.keys(backendSettings),
          backendSettings,
        });

        // Only send the partial settings to avoid schema validation issues
        const result = await window.kg.settings.update(backendSettings);

        logger.info('[USE-SETTINGS] Received result from backend:', result);

        // Handle ServiceResult format
        const isSuccess =
          result &&
          typeof result === 'object' &&
          'success' in result &&
          result.success === true;

        if (isSuccess) {
          // Update local state with merged settings
          const updatedSettings = { ...settings, ...settingsToSave };
          setSettings(updatedSettings);

          // Show toast notification instead of inline message
          toast.success('Settings saved', {
            description: 'Your preferences have been updated successfully',
          });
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

        // Show error toast
        toast.error('Failed to save settings', {
          description:
            error instanceof Error
              ? error.message
              : 'An unexpected error occurred',
        });
        throw error;
      } finally {
        setIsSaving(false);
      }
    },
    [settings, toast]
  );

  const saveSettings = async (newSettings: Partial<Settings>) => {
    await handleSave(newSettings);
  };

  // eslint-disable-next-line complexity -- Settings saving requires multiple validation checks
  const saveSettingsImmediate = async (newSettings: Partial<Settings>) => {
    try {
      setIsSaving(true);

      // Map UI keys to backend keys before saving
      const backendSettings: Record<string, any> = {};
      for (const [uiKey, value] of Object.entries(newSettings)) {
        const backendKey = SETTING_KEY_MAP[uiKey as keyof Settings];
        if (backendKey) {
          backendSettings[backendKey] = value;
        }
      }

      // Only send the partial settings to avoid schema validation issues
      const result = await window.kg.settings.update(backendSettings);

      // Handle ServiceResult format
      const isSuccess =
        result &&
        typeof result === 'object' &&
        'success' in result &&
        result.success === true;

      if (isSuccess) {
        // Update local state with merged settings
        const updatedSettings = { ...settings, ...newSettings };
        setSettings(updatedSettings);

        // Show toast notification
        toast.success('Settings saved', {
          description: 'Your preferences have been updated successfully',
        });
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

      // Show error toast
      toast.error('Failed to save settings', {
        description:
          error instanceof Error
            ? error.message
            : 'An unexpected error occurred',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const updateSetting = <K extends keyof Settings>(
    key: K,
    value: Settings[K]
  ) => {
    const newSettings = { [key]: value } as Partial<Settings>;
    // Update local state immediately for responsive UI
    setSettings((prev) => ({ ...prev, [key]: value }));
    // Auto-save with debouncing
    saveSettings(newSettings);
  };

  const showMessage = (type: Message['type'], text: string) => {
    setSaveMessage({ type, text });
    // Auto-clear success messages after 3 seconds
    if (type === 'success') {
      setTimeout(() => setSaveMessage(null), 3000);
    }
  };

  const clearMessage = () => {
    setSaveMessage(null);
  };

  // Integration management
  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity -- Integration connection requires service-specific OAuth flows
  const connectIntegration = async (serviceId: string) => {
    try {
      let result;

      if (serviceId === 'gmail') {
        logger.info('Starting Gmail OAuth connection flow...');
        // Gmail uses OAuth flow
        result = await window.kg.invoke('gmail:startOAuth');
        logger.info('Gmail OAuth invoke result:', result);

        // Since OAuth happens in browser, we'll just show info message
        // and let the normal status refresh handle the connection detection
        if (result.success) {
          showMessage(
            'info',
            'Please complete Gmail authorization in your browser...'
          );
          logger.info(
            'Gmail OAuth URL opened successfully, waiting for user to complete authorization'
          );
        } else {
          logger.error('Gmail OAuth failed:', result);
        }
      } else if (serviceId === 'linkedin') {
        logger.info('Starting LinkedIn OAuth connection flow...');
        // LinkedIn uses OAuth flow
        result = await window.kg.invoke('linkedin:startOAuth');
        logger.info('LinkedIn OAuth invoke result:', result);

        // Since OAuth happens in browser, we'll just show info message
        // and let the normal status refresh handle the connection detection
        if (result.success) {
          showMessage(
            'info',
            'Please complete LinkedIn authorization in your browser...'
          );
          logger.info(
            'LinkedIn OAuth URL opened successfully, waiting for user to complete authorization'
          );
        } else {
          logger.error('LinkedIn OAuth failed:', result);
        }
      } else if (serviceId === 'macContacts') {
        // Mac Contacts might have its own connect method
        result = await window.kg.invoke(`${serviceId}:connect`);
      } else {
        result = await window.kg.invoke(`${serviceId}:connect`);
      }

      if (result.success) {
        if (serviceId === 'gmail') {
          await loadGmailStatus();
        } else if (serviceId === 'linkedin') {
          await loadLinkedinStatus();
        } else if (serviceId === 'macContacts') {
          await loadMacContactsStatus();
        }

        // Show success toast
        toast.success(`${serviceId} connected`, {
          description: 'Your integration has been set up successfully',
        });
      } else {
        throw new Error(result.error || 'Connection failed');
      }
    } catch (error) {
      logger.error(`Failed to connect ${serviceId}:`, error as any);

      // Show error toast
      toast.error(`Failed to connect ${serviceId}`, {
        description:
          error instanceof Error
            ? error.message
            : 'Please check your credentials and try again',
      });
      throw error;
    }
  };

  const disconnectIntegration = async (serviceId: string) => {
    try {
      const result = await window.kg.invoke(`${serviceId}:disconnect`);
      if (result.success) {
        if (serviceId === 'gmail') {
          setGmailStatus({ connected: false });
        } else if (serviceId === 'linkedin') {
          setLinkedinStatus({ connected: false });
        } else if (serviceId === 'macContacts') {
          setMacContactsStatus({ connected: false });
        }

        // Show success toast
        toast.success(`${serviceId} disconnected`, {
          description: 'Your integration has been removed',
        });
      } else {
        throw new Error(result.error || 'Disconnection failed');
      }
    } catch (error) {
      logger.error(`Failed to disconnect ${serviceId}:`, error as any);

      // Show error toast
      toast.error(`Failed to disconnect ${serviceId}`, {
        description:
          error instanceof Error
            ? error.message
            : 'An unexpected error occurred',
      });
      throw error;
    }
  };

  const refreshIntegration = async (serviceId: string) => {
    try {
      let result;

      if (serviceId === 'gmail') {
        // For Gmail, use the specific force reload credentials endpoint
        logger.info('Forcing Gmail credential reload...');
        result = await window.kg.invoke('gmail:forceReloadCredentials');
      } else {
        // For other services, use generic refresh
        result = await window.kg.invoke(`${serviceId}:refresh`);
      }

      if (result.success) {
        if (serviceId === 'gmail') {
          await loadGmailStatus();
        } else if (serviceId === 'linkedin') {
          await loadLinkedinStatus();
        } else if (serviceId === 'macContacts') {
          await loadMacContactsStatus();
        }

        // Show success toast
        toast.success(`${serviceId} refreshed`, {
          description: 'Integration status has been updated',
        });
      } else {
        throw new Error(result.error || 'Refresh failed');
      }
    } catch (error) {
      logger.error(`Failed to refresh ${serviceId}:`, error as any);

      // Show error toast
      toast.error(`Failed to refresh ${serviceId}`, {
        description:
          error instanceof Error
            ? error.message
            : 'An unexpected error occurred',
      });
      throw error;
    }
  };

  const loadGmailStatus = async () => {
    try {
      logger.info('Loading Gmail status...');
      const result = await window.kg.invoke('gmail:getStatus');
      logger.info('Gmail status result:', result);

      if (result.success) {
        const status = {
          connected: result.data.connected,
          email: result.data.email,
          lastSync: result.data.lastSync
            ? new Date(result.data.lastSync)
            : undefined,
        };
        logger.info('Setting Gmail status:', status);
        setGmailStatus(status);
      } else {
        logger.warn('Gmail status check failed:', result);
      }
    } catch (error) {
      logger.error('Gmail status not available:', error as any);
    }
  };

  const loadLinkedinStatus = async () => {
    try {
      logger.info('Loading LinkedIn status...');
      const result = await window.kg.invoke('linkedin:getStatus');
      logger.info('LinkedIn status result:', result);

      if (result.success) {
        const status = {
          connected: result.data.connected,
          email: result.data.user_email,
          lastSync: result.data.lastSync
            ? new Date(result.data.lastSync)
            : undefined,
        };
        logger.info('Setting LinkedIn status:', status);
        setLinkedinStatus(status);
      } else {
        logger.warn('LinkedIn status check failed:', result);
      }
    } catch (error) {
      logger.error('LinkedIn status not available:', error as any);
    }
  };

  const loadMacContactsStatus = async () => {
    try {
      const result = await window.kg.invoke('macContacts:getStatus');
      if (result.success) {
        setMacContactsStatus({
          connected: result.data.connected,
          lastSync: result.data.lastSync
            ? new Date(result.data.lastSync)
            : undefined,
        });
      }
    } catch (error) {
      logger.debug('Mac Contacts status not available:', error as any);
    }
  };

  return {
    settings,
    isLoading,
    isSaving,
    saveMessage,
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    updateSetting,
    saveSettings,
    saveSettingsImmediate,
    showMessage,
    clearMessage,
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
    loadSettings,
  };
};
