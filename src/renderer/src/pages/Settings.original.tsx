/* eslint-disable max-lines, max-lines-per-function, complexity, max-depth, sonarjs/cognitive-complexity, no-undef, @typescript-eslint/no-unused-vars -- Legacy settings implementation with inline state management, kept for reference during refactoring */
import React, { FC, useState, useEffect } from 'react';
import { Check, Info, AlertCircle, Loader2, Mail, Contact } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui';
import { Alert, AlertDescription } from '../ui';
import useTranslation from '../hooks/useTranslation';
import { usePostHogAnalytics } from '../hooks/usePostHogAnalytics';
import IntegrationsPanel from '../components/settings/panels/IntegrationsPanel';
import AISettingsPanel from '../components/settings/panels/AISettingsPanel';
import GeneralSettingsPanel from '../components/settings/panels/GeneralSettingsPanel';
import PrivacySettingsPanel from '../components/settings/panels/PrivacySettingsPanel';
import SyncSettingsPanel from '../components/settings/panels/SyncSettingsPanel';
import PromptManagementModal from '../components/settings/modals/PromptManagementModal';
import {
  IntegrationService,
  IntegrationActions,
} from '../components/settings/types';
import { logger } from '../utils/logger';
import PageHeader from '../components/molecules/PageHeader';

interface SettingsProps {
  themeMode: 'light' | 'dark' | 'system';
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;
}

interface Message {
  type: 'success' | 'error' | 'info';
  text: string;
}

// Clean settings interface matching BDD spec
interface Settings {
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

// Prompt template interface
interface PromptTemplate {
  name: string;
  description: string;
  version: string;
  template: string;
}

// Available prompts by category
interface PromptCategory {
  name: string;
  description: string;
  prompts: Record<string, PromptTemplate>;
}

const SettingsPage: FC<SettingsProps> = ({
  themeMode,
  setThemeMode: _setThemeMode,
}) => {
  const [settings, setSettings] = useState<Settings>({
    language: 'en',
    theme: themeMode || 'system', // Initialize with current theme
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
  const [activeTab, setActiveTab] = useState('general');
  const [gmailStatus, setGmailStatus] = useState<{
    connected: boolean;
    email?: string;
    lastSync?: Date;
  } | null>(null);
  const [macContactsStatus, setMacContactsStatus] = useState<{
    connected: boolean;
    lastSync?: Date;
    error?: string;
  } | null>(null);
  const [availablePrompts, setAvailablePrompts] = useState<PromptCategory[]>(
    []
  );
  const [isEditingPrompt, setIsEditingPrompt] = useState(false);

  const { setLanguage } = useTranslation();
  const { refreshStatus: refreshPostHogStatus } = usePostHogAnalytics();

  // Integration services configuration
  const isMac =
    typeof navigator !== 'undefined' &&
    /Mac|Macintosh|Mac OS X/.test(navigator.userAgent);
  const integrationServices: IntegrationService[] = [
    {
      id: 'gmail',
      name: 'Gmail',
      description: 'Connect your Gmail account to sync email interactions',
      icon: Mail,
      status: {
        connected: gmailStatus?.connected || false,
        email: gmailStatus?.email,
        lastSync: gmailStatus?.lastSync,
      },
      isLoading: false,
    },
    // macOS Contacts only on mac platform
    ...(isMac
      ? [
          {
            id: 'macos-contacts',
            name: 'macOS Contacts',
            description:
              'Read your Mac contacts (read-only for now). You can enable write-back later.',
            icon: Contact,
            status: {
              connected: macContactsStatus?.connected || false,
              lastSync: macContactsStatus?.lastSync,
              error: macContactsStatus?.error,
            },
            isLoading: false,
          } as IntegrationService,
        ]
      : []),
    {
      id: 'office365',
      name: 'Office365',
      description: 'Connect your Office365 account for email and calendar sync',
      icon: Mail,
      status: {
        connected: false,
      },
      comingSoon: true,
    },
  ];

  // Integration actions
  const integrationActions: IntegrationActions = {
    onConnect: async (serviceId: string) => {
      if (serviceId === 'gmail') {
        await handleGmailConnect();
      }
      if (serviceId === 'macos-contacts') {
        try {
          if (window.kg?.['contactsNative:enable']) {
            const result = await window.kg['contactsNative:enable']();
            if (result.success) {
              setMacContactsStatus({ connected: true, lastSync: undefined });
              showMessage('success', 'macOS Contacts enabled');
            } else {
              showMessage(
                'error',
                result.error || 'Failed to enable macOS Contacts'
              );
            }
          } else {
            showMessage(
              'info',
              'macOS Contacts bridge not available in this build'
            );
          }
        } catch (_error) {
          showMessage('error', 'Failed to enable macOS Contacts');
        }
      }
      // Future integrations can be added here
    },
    onDisconnect: async (serviceId: string) => {
      if (serviceId === 'gmail') {
        await handleGmailDisconnect();
      }
      if (serviceId === 'macos-contacts') {
        try {
          if (window.kg?.['contactsNative:disable']) {
            const result = await window.kg['contactsNative:disable']();
            if (result.success) {
              setMacContactsStatus({ connected: false });
              showMessage('success', 'macOS Contacts disabled');
            } else {
              showMessage(
                'error',
                result.error || 'Failed to disable macOS Contacts'
              );
            }
          } else {
            showMessage(
              'info',
              'macOS Contacts bridge not available in this build'
            );
          }
        } catch (_error) {
          showMessage('error', 'Failed to disable macOS Contacts');
        }
      }
      // Future integrations can be added here
    },
    onRefresh: async (serviceId: string) => {
      if (serviceId === 'gmail') {
        // Reload Gmail status
        if (window.kg?.invoke) {
          const result = await window.kg.invoke('gmail:getStatus');
          if (result.success) {
            setGmailStatus(result.data);
            setSettings((prev) => ({
              ...prev,
              gmailConnected: result.data.connected,
              gmailEmail: result.data.email,
            }));
          }
        }
      }
      if (serviceId === 'macos-contacts') {
        try {
          // First check status
          if (window.kg?.['contactsNative:getStatus']) {
            const statusResult = await window.kg['contactsNative:getStatus']();
            if (statusResult.success) {
              const authorized = Boolean(
                statusResult.data?.authorized || statusResult.data?.connected
              );
              setMacContactsStatus({ connected: authorized });

              if (authorized) {
                // Now try to read contacts
                if (window.kg?.['contactsNative:list']) {
                  const listResult = await window.kg['contactsNative:list']();
                  if (listResult.success) {
                    const contactCount = Array.isArray(listResult.data)
                      ? listResult.data.length
                      : 0;
                    showMessage(
                      'success',
                      `Successfully read ${contactCount} contacts from macOS Contacts`
                    );
                    setMacContactsStatus({
                      connected: authorized,
                      lastSync: new Date(),
                    });
                  } else {
                    showMessage(
                      'error',
                      `Status OK but failed to read contacts: ${listResult.error || 'Unknown error'}`
                    );
                  }
                } else {
                  showMessage(
                    'info',
                    'macOS Contacts status OK but list API not available'
                  );
                }
              } else {
                showMessage(
                  'info',
                  'macOS Contacts not authorized - please enable it first'
                );
              }
            } else {
              showMessage(
                'error',
                statusResult.error || 'Failed to get macOS Contacts status'
              );
            }
          }
        } catch (_error) {
          showMessage('error', 'Failed to refresh macOS Contacts');
        }
      }
      // Future integrations can be added here
    },
  };

  // Load settings on component mount
  useEffect(() => {
    const loadSettings = async () => {
      try {
        logger.info('Loading settings...');
        if (window.kg?.getSettings) {
          const response = await window.kg.getSettings();
          const savedSettings = response?.data || response;

          logger.debug('Loaded settings:', savedSettings);

          if (savedSettings) {
            setSettings((prevSettings) => ({
              ...prevSettings,
              ...savedSettings,
              // Ensure proper types
              contactsPerPage: savedSettings.contactsPerPage || 20,
              companiesPerPage: savedSettings.companiesPerPage || 20,
              showColumnStats:
                savedSettings.showColumnStats !== undefined
                  ? savedSettings.showColumnStats
                  : true,
              language: savedSettings.language || 'en',
              theme: savedSettings.theme || 'system',
              aiModel: savedSettings.aiModel || 'embedded',
              debugTraces: Boolean(
                savedSettings.debugTraces ||
                  savedSettings.analyticsSettings?.enabled
              ),
              customPrompts: savedSettings.customPrompts || {},
            }));
          }
        }
      } catch (error) {
        logger.error('Error loading settings:', { error });
        showMessage('error', 'Failed to load settings');
      } finally {
        setIsLoading(false);
      }
    };

    loadSettings();
  }, []);

  // Load Gmail status
  useEffect(() => {
    const loadGmailStatus = async () => {
      try {
        logger.info('🔍 SETTINGS: Checking Gmail connection status...');
        if (window.kg?.invoke) {
          const result = await window.kg.invoke('gmail:getStatus');
          logger.debug('📧 SETTINGS: Gmail status result:', result);

          if (result.success) {
            logger.debug('✅ SETTINGS: Gmail status data:', result.data);
            setGmailStatus(result.data);
            setSettings((prev) => ({
              ...prev,
              gmailConnected: result.data.connected,
              gmailEmail: result.data.email,
            }));
            logger.debug('🔄 SETTINGS: Updated settings with Gmail status:', {
              connected: result.data.connected,
              email: result.data.email,
            });
          } else {
            logger.warn(
              '❌ SETTINGS: Gmail status check failed:',
              result.error
            );
          }
        } else {
          logger.warn('⚠️ SETTINGS: Gmail API not available');
        }
      } catch (error) {
        logger.error('💥 SETTINGS: Failed to get Gmail status:', { error });
      }
    };

    if (!isLoading) {
      logger.info('🚀 SETTINGS: isLoading=false, checking Gmail status...');
      loadGmailStatus();
    } else {
      logger.info('⏳ SETTINGS: Still loading, skipping Gmail status check...');
    }
  }, [isLoading]);

  // Add a periodic check for Gmail status in case services initialize after component mount
  useEffect(() => {
    let intervalId: NodeJS.Timeout;

    if (!isLoading && !gmailStatus?.connected) {
      logger.info('🔄 SETTINGS: Starting periodic Gmail status checks...');

      const checkGmailStatus = async () => {
        try {
          if (window.kg?.invoke) {
            const result = await window.kg.invoke('gmail:getStatus');

            if (result.success && result.data.connected) {
              logger.info(
                '🎉 SETTINGS: Gmail connection detected during periodic check!',
                result.data
              );
              setGmailStatus(result.data);
              setSettings((prev) => ({
                ...prev,
                gmailConnected: result.data.connected,
                gmailEmail: result.data.email,
              }));

              // Clear the interval once we detect a connection
              if (intervalId) {
                clearInterval(intervalId);
                logger.info(
                  '🛑 SETTINGS: Stopping periodic checks - Gmail connected'
                );
              }
            } else {
              logger.debug(
                '🔍 SETTINGS: Periodic check - Gmail still not connected'
              );
            }
          }
        } catch (error) {
          logger.error('💥 SETTINGS: Periodic Gmail check failed:', { error });
        }
      };

      // Check every 2 seconds for up to 30 seconds
      intervalId = setInterval(checkGmailStatus, 2000);

      // Clear after 30 seconds to avoid infinite checking
      setTimeout(() => {
        if (intervalId) {
          clearInterval(intervalId);
          logger.info(
            '⏰ SETTINGS: Stopped periodic Gmail checks after 30 seconds'
          );
        }
      }, 30000);
    }

    return () => {
      if (intervalId) {
        clearInterval(intervalId);
        logger.info('🧹 SETTINGS: Cleaned up Gmail status interval on unmount');
      }
    };
  }, [isLoading, gmailStatus?.connected]);

  // Load available AI prompts
  useEffect(() => {
    const loadPrompts = async () => {
      try {
        logger.info('Loading prompts...', {
          hasAPI: !!window.kg?.getAvailablePrompts,
        });
        if (window.kg?.getAvailablePrompts) {
          const result = await window.kg.getAvailablePrompts();
          logger.debug('Prompts result:', result);
          if (result.success) {
            setAvailablePrompts(result.data);
            logger.debug('Available prompts set:', result.data);
          } else {
            logger.error('Failed to get prompts:', { error: result.error });
          }
        } else {
          // Mock prompt data for demonstration
          setAvailablePrompts([
            {
              name: 'Contact Analysis',
              description:
                'Prompts for analyzing contact relationships and relevance',
              prompts: {
                relationship_analysis: {
                  name: 'Contact Relationship Analysis',
                  description:
                    'Analyzes email and calendar data to determine contact relevance',
                  version: '1.0',
                  template:
                    'You are an AI assistant analyzing email communication patterns...',
                },
                email_classification: {
                  name: 'Email Type Classification',
                  description:
                    'Classifies individual emails to understand communication context',
                  version: '1.0',
                  template:
                    'Classify the following email based on its subject and content...',
                },
              },
            },
          ]);
        }
      } catch (error) {
        logger.error('Failed to load AI prompts:', { error });
      }
    };

    if (!isLoading) {
      loadPrompts();
    }
  }, [isLoading]);

  // Load macOS Contacts status
  useEffect(() => {
    const loadMacContactsStatus = async () => {
      try {
        if (window.kg?.['contactsNative:getStatus']) {
          const result = await window.kg['contactsNative:getStatus']();
          if (result.success) {
            const authorized = Boolean(
              result.data?.authorized || result.data?.connected
            );
            setMacContactsStatus({ connected: authorized });
          }
        }
      } catch (_error) {
        logger.error('Failed to load macOS Contacts status');
      }
    };
    if (!isLoading) {
      loadMacContactsStatus();
    }
  }, [isLoading]);

  // Auto-save settings (debounced)
  useEffect(() => {
    if (isLoading) return;

    const autoSave = async () => {
      try {
        setIsSaving(true);

        // Clean settings for saving - ensure we include all necessary fields
        const settingsToSave = {
          language: settings.language,
          theme: settings.theme,
          contactsPerPage: settings.contactsPerPage,
          companiesPerPage: settings.companiesPerPage,
          showColumnStats: settings.showColumnStats,
          aiModel: settings.aiModel,
          openaiApiKey: settings.openaiApiKey,
          customPrompts: settings.customPrompts,
          debugTraces: settings.debugTraces,
          gmailConnected: settings.gmailConnected,
          gmailEmail: settings.gmailEmail,
          // Map debugTraces to analytics settings
          analyticsSettings: {
            enabled: settings.debugTraces,
            shareErrorData: settings.debugTraces,
            shareUsageData: settings.debugTraces,
          },
        };

        logger.info('Auto-saving settings');

        if (window.kg?.settings?.update) {
          try {
            await window.kg.settings.update(settingsToSave);
          } catch (error) {
            throw new Error(
              error instanceof Error ? error.message : 'Failed to save settings'
            );
          }
        } else {
          logger.warn('saveSettings API not available');
        }

        // Reload PostHog settings after save
        if (window.kg?.posthogReloadSettings) {
          await window.kg.posthogReloadSettings();
          await refreshPostHogStatus();
        }

        logger.info('Settings saved successfully');
        setIsSaving(false);
      } catch (_error) {
        logger.error('Auto-save failed:', { error: _error });
        setIsSaving(false);
        showMessage(
          'error',
          `Auto-save failed: ${_error instanceof Error ? _error.message : 'Unknown error'}`
        );
      }
    };

    const timeoutId = setTimeout(autoSave, 500);
    return () => clearTimeout(timeoutId);
  }, [settings, isLoading, refreshPostHogStatus]);

  const showMessage = (type: 'success' | 'error' | 'info', text: string) => {
    setSaveMessage({ type, text });
    setTimeout(() => setSaveMessage(null), 3000);
  };

  const handleLanguageChange = async (language: 'en' | 'fr') => {
    await setLanguage(language);
    setSettings((prev) => ({ ...prev, language }));
  };

  const handleGmailConnect = async () => {
    try {
      if (window.kg?.['gmail:startOAuth']) {
        const result = await window.kg['gmail:startOAuth']();
        if (result.success) {
          showMessage(
            'info',
            'Authorization page opened in your browser. Please complete the Gmail connection there.'
          );
          // Don't reload immediately - wait for the user to complete OAuth flow
          // The connection status will be updated when they return to the app
        } else {
          showMessage(
            'error',
            result.message || 'Failed to start Gmail authorization'
          );
        }
      }
    } catch (_error) {
      showMessage('error', 'Gmail connection failed');
    }
  };

  const handleGmailDisconnect = async () => {
    try {
      if (window.kg?.['gmail:disconnect']) {
        const result = await window.kg['gmail:disconnect']();
        if (result.success) {
          setGmailStatus({ connected: false });
          setSettings((prev) => ({
            ...prev,
            gmailConnected: false,
            gmailEmail: undefined,
          }));
          showMessage('success', 'Gmail disconnected');
        }
      }
    } catch (_error) {
      showMessage('error', 'Failed to disconnect Gmail');
    }
  };

  const handleDeleteAllData = async () => {
    if (
      window.confirm(
        'Are you sure you want to delete all data? This action cannot be undone.'
      )
    ) {
      try {
        if (window.kg?.resetDatabase) {
          await window.kg.resetDatabase();
          showMessage('success', 'All data has been deleted');
        }
      } catch (_error) {
        showMessage('error', 'Failed to delete data');
      }
    }
  };

  const handleViewPrompts = () => {
    setIsEditingPrompt(true);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="text-center space-y-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
          <p className="text-muted-foreground">Loading settings...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 p-1">
      <PageHeader
        title="Settings"
        description="Manage your preferences, integrations, and privacy options."
      />
      {/* Status Messages and Auto-save indicator - only when needed */}
      {(saveMessage || isSaving) && (
        <div className="px-1">
          <div className="flex items-center justify-between">
            <div className="flex-1">
              {/* Status Messages */}
              {saveMessage && (
                <Alert
                  variant={
                    saveMessage.type === 'error' ? 'destructive' : 'default'
                  }
                  className="u-strip-surface"
                >
                  {saveMessage.type === 'error' && (
                    <AlertCircle className="h-4 w-4" />
                  )}
                  {saveMessage.type === 'success' && (
                    <Check className="h-4 w-4" />
                  )}
                  {saveMessage.type === 'info' && <Info className="h-4 w-4" />}
                  <AlertDescription>{saveMessage.text}</AlertDescription>
                </Alert>
              )}
            </div>

            {/* Auto-save indicator */}
            {isSaving && (
              <div className="flex items-center gap-2 text-sm text-[var(--color-gray-500)]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </div>
            )}
          </div>
        </div>
      )}

      {/* Settings Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="space-y-6"
      >
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="sync">Sync</TabsTrigger>
          <TabsTrigger value="ai">AI</TabsTrigger>
          <TabsTrigger value="integrations">Integrations</TabsTrigger>
          <TabsTrigger value="privacy">Privacy</TabsTrigger>
        </TabsList>

        {/* General Settings */}
        <TabsContent value="general" className="space-y-6">
          <GeneralSettingsPanel
            settings={{
              language: settings.language,
              contactsPerPage: settings.contactsPerPage,
              companiesPerPage: settings.companiesPerPage,
            }}
            onSettingsChange={(newSettings: any) =>
              setSettings((prev) => ({ ...prev, ...newSettings }))
            }
            onLanguageChange={handleLanguageChange}
          />
        </TabsContent>

        {/* Sync Settings */}
        <TabsContent value="sync" className="space-y-6">
          <SyncSettingsPanel />
        </TabsContent>

        {/* AI Settings */}
        <TabsContent value="ai" className="space-y-6">
          <AISettingsPanel
            settings={{
              aiModel: settings.aiModel,
              openaiApiKey: settings.openaiApiKey,
              customPrompts: settings.customPrompts,
            }}
            onSettingsChange={(newSettings: any) =>
              setSettings((prev) => ({ ...prev, ...newSettings }))
            }
            onShowMessage={showMessage}
            onManagePrompts={handleViewPrompts}
          />
        </TabsContent>

        {/* Integrations */}
        <TabsContent value="integrations" className="space-y-6">
          <IntegrationsPanel
            services={integrationServices}
            actions={integrationActions}
            onShowMessage={showMessage}
          />
        </TabsContent>

        {/* Privacy Settings */}
        <TabsContent value="privacy" className="space-y-6">
          <PrivacySettingsPanel
            settings={{
              debugTraces: settings.debugTraces,
              opikEnabled: settings.opikEnabled || false,
            }}
            onSettingsChange={(newSettings: any) =>
              setSettings((prev) => ({ ...prev, ...newSettings }))
            }
            onDeleteAllData={handleDeleteAllData}
          />
        </TabsContent>
      </Tabs>

      {/* Prompt Management Modal */}
      <PromptManagementModal
        isOpen={isEditingPrompt}
        onClose={() => setIsEditingPrompt(false)}
        availablePrompts={availablePrompts}
        onSavePrompt={async (
          category: string,
          key: string,
          template: string
        ) => {
          // Reuse existing logic
          if (window.kg?.saveCustomPrompt) {
            const result = await window.kg.saveCustomPrompt(
              category,
              key,
              template
            );
            if (result.success) {
              setSettings((prev) => ({
                ...prev,
                customPrompts: {
                  ...prev.customPrompts,
                  [`${category}:${key}`]: template,
                },
              }));
            } else {
              throw new Error(result.error || 'Failed to save prompt');
            }
          } else {
            // Fallback: save locally
            setSettings((prev) => ({
              ...prev,
              customPrompts: {
                ...prev.customPrompts,
                [`${category}:${key}`]: template,
              },
            }));
          }
        }}
        onResetPrompts={async () => {
          if (window.kg?.resetPrompts) {
            const result = await window.kg.resetPrompts();
            if (result.success) {
              setSettings((prev) => ({ ...prev, customPrompts: {} }));
            } else {
              throw new Error(result.error || 'Failed to reset prompts');
            }
          } else {
            // Fallback: reset locally
            setSettings((prev) => ({ ...prev, customPrompts: {} }));
          }
        }}
        onShowMessage={showMessage}
      />
    </div>
  );
};

export default SettingsPage;
