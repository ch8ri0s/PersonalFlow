import { useState, useEffect, useCallback } from 'react';
import { logger } from '../../utils/logger';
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

export interface Message {
  type: 'success' | 'error' | 'info';
  text: string;
}

export interface IntegrationStatus {
  connected: boolean;
  email?: string;
  lastSync?: Date;
}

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
  const [macContactsStatus, setMacContactsStatus] =
    useState<IntegrationStatus | null>(null);
  // Don't use safeCall for settings - settings should always be available
  // const { safeCall } = useSafeApiCall();

  // Load settings on mount
  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      setIsLoading(true);
      const result = await window.api.invoke('settings:get');

      if (result.success && result.data) {
        setSettings((prevSettings) => ({
          ...prevSettings,
          ...result.data,
        }));
      }

      // Load Gmail status
      try {
        const gmailResult = await window.api.invoke('gmail:getStatus');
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

      // Load Mac Contacts status
      try {
        const macContactsResult = await window.api.invoke('macContacts:getStatus');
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
  const handleSave = useCallback(async (settingsToSave: Partial<Settings>) => {
    try {
      setIsSaving(true);

      // Only send the partial settings to avoid schema validation issues
      const result = await window.api.saveSettings(settingsToSave);

      // Handle both ServiceResult format and simple boolean
      const isSuccess = result === true || (result && typeof result === 'object' && 'success' in result && result.success === true);
      
      if (isSuccess) {
        // Update local state with merged settings
        const updatedSettings = { ...settings, ...settingsToSave };
        setSettings(updatedSettings);
        showMessage('success', 'Settings saved');
      } else {
        const errorMessage = result && typeof result === 'object' && 'error' in result && result.error ? String(result.error) : 'Failed to save settings';
        throw new Error(errorMessage);
      }
    } catch (error) {
      logger.error('Failed to save settings:', error as any);
      showMessage('error', 'Failed to save settings');
      throw error;
    } finally {
      setIsSaving(false);
    }
  }, [settings]);

  const saveSettings = async (newSettings: Partial<Settings>) => {
    await handleSave(newSettings);
  };

  const saveSettingsImmediate = async (newSettings: Partial<Settings>) => {
    try {
      setIsSaving(true);

      // Only send the partial settings to avoid schema validation issues
      const result = await window.api.saveSettings(newSettings);

      // Handle both ServiceResult format and simple boolean
      const isSuccess = result === true || (result && typeof result === 'object' && 'success' in result && result.success === true);
      
      if (isSuccess) {
        // Update local state with merged settings
        const updatedSettings = { ...settings, ...newSettings };
        setSettings(updatedSettings);
        showMessage('success', 'Settings saved successfully');
      } else {
        const errorMessage = result && typeof result === 'object' && 'error' in result && result.error ? String(result.error) : 'Failed to save settings';
        throw new Error(errorMessage);
      }
    } catch (error) {
      logger.error('Failed to save settings:', error as any);
      showMessage('error', 'Failed to save settings');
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
    setSettings(prev => ({ ...prev, [key]: value }));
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
  const connectIntegration = async (serviceId: string) => {
    try {
      let result;
      
      if (serviceId === 'gmail') {
        logger.info('Starting Gmail OAuth connection flow...');
        // Gmail uses OAuth flow
        result = await window.api.invoke('gmail:startOAuth');
        logger.info('Gmail OAuth invoke result:', result);
        
        // Since OAuth happens in browser, we'll just show info message
        // and let the normal status refresh handle the connection detection
        if (result.success) {
          showMessage('info', 'Please complete Gmail authorization in your browser...');
          logger.info('Gmail OAuth URL opened successfully, waiting for user to complete authorization');
        } else {
          logger.error('Gmail OAuth failed:', result);
        }
      } else if (serviceId === 'macContacts') {
        // Mac Contacts might have its own connect method
        result = await window.api.invoke(`${serviceId}:connect`);
      } else {
        result = await window.api.invoke(`${serviceId}:connect`);
      }
      
      if (result.success) {
        if (serviceId === 'gmail') {
          await loadGmailStatus();
        } else if (serviceId === 'macContacts') {
          await loadMacContactsStatus();
        }
        showMessage('success', `${serviceId} connected successfully`);
      } else {
        throw new Error(result.error || 'Connection failed');
      }
    } catch (error) {
      logger.error(`Failed to connect ${serviceId}:`, error as any);
      showMessage('error', `Failed to connect ${serviceId}`);
      throw error;
    }
  };

  const disconnectIntegration = async (serviceId: string) => {
    try {
      const result = await window.api.invoke(`${serviceId}:disconnect`);
      if (result.success) {
        if (serviceId === 'gmail') {
          setGmailStatus({ connected: false });
        } else if (serviceId === 'macContacts') {
          setMacContactsStatus({ connected: false });
        }
        showMessage('success', `${serviceId} disconnected successfully`);
      } else {
        throw new Error(result.error || 'Disconnection failed');
      }
    } catch (error) {
      logger.error(`Failed to disconnect ${serviceId}:`, error as any);
      showMessage('error', `Failed to disconnect ${serviceId}`);
      throw error;
    }
  };

  const refreshIntegration = async (serviceId: string) => {
    try {
      let result;
      
      if (serviceId === 'gmail') {
        // For Gmail, use the specific force reload credentials endpoint
        logger.info('Forcing Gmail credential reload...');
        result = await window.api.invoke('gmail:forceReloadCredentials');
      } else {
        // For other services, use generic refresh
        result = await window.api.invoke(`${serviceId}:refresh`);
      }
      
      if (result.success) {
        if (serviceId === 'gmail') {
          await loadGmailStatus();
        } else if (serviceId === 'macContacts') {
          await loadMacContactsStatus();
        }
        showMessage('success', `${serviceId} refreshed successfully`);
      } else {
        throw new Error(result.error || 'Refresh failed');
      }
    } catch (error) {
      logger.error(`Failed to refresh ${serviceId}:`, error as any);
      showMessage('error', `Failed to refresh ${serviceId}`);
      throw error;
    }
  };

  const loadGmailStatus = async () => {
    try {
      logger.info('Loading Gmail status...');
      const result = await window.api.invoke('gmail:getStatus');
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

  const loadMacContactsStatus = async () => {
    try {
      const result = await window.api.invoke('macContacts:getStatus');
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
