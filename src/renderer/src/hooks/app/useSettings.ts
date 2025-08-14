import { useState, useEffect } from 'react';
import { logger } from '../../utils/logger';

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
        const macContactsResult = await window.api.invoke(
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

  const saveSettings = async (newSettings: Partial<Settings>) => {
    try {
      setIsSaving(true);

      const updatedSettings = { ...settings, ...newSettings };
      const result = await window.api.invoke('settings:set', updatedSettings);

      if (result.success) {
        setSettings(updatedSettings);
        showMessage('success', 'Settings saved successfully');
      } else {
        throw new Error(result.error || 'Failed to save settings');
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
      const result = await window.api.invoke(`${serviceId}:connect`);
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
      const result = await window.api.invoke(`${serviceId}:refresh`);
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
      const result = await window.api.invoke('gmail:getStatus');
      if (result.success) {
        setGmailStatus({
          connected: result.data.connected,
          email: result.data.email,
          lastSync: result.data.lastSync
            ? new Date(result.data.lastSync)
            : undefined,
        });
      }
    } catch (error) {
      logger.debug('Gmail status not available:', error as any);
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
    showMessage,
    clearMessage,
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
    loadSettings,
  };
};
