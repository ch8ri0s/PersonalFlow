import React, { FC, useState, useEffect } from 'react';
import { Link } from 'react-router';
import {
  Save,
  Settings as SettingsIcon,
  Cloud,
  Bot,
  Bell,
  Palette,
  Check,
  Info,
  AlertCircle,
  Loader2,
  Mail,
  Shield,
  Key,
  Trash2,
  Eye,
  EyeOff,
  Edit,
  RotateCcw
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Switch } from '../components/ui/switch';
import { Input } from '../components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Label } from '../components/ui/label';
import { Alert, AlertDescription } from '../components/ui/alert';
import { TiptapEditor } from '../components/ui/TiptapEditor';
import { cn } from '../utils/cn';
import useTranslation from '../hooks/useTranslation';
import { useAnalytics } from '../hooks/useAnalytics';
import { usePostHogAnalytics } from '../hooks/usePostHogAnalytics';
import IntegrationsPanel from '../components/settings/panels/IntegrationsPanel';
import AISettingsPanel from '../components/settings/panels/AISettingsPanel';
import GeneralSettingsPanel from '../components/settings/panels/GeneralSettingsPanel';
import PrivacySettingsPanel from '../components/settings/panels/PrivacySettingsPanel';
import SyncSettingsPanel from '../components/settings/panels/SyncSettingsPanel';
import PromptManagementModal from '../components/settings/modals/PromptManagementModal';
import { IntegrationService, IntegrationActions } from '../components/settings/types';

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

const SettingsPage: FC<SettingsProps> = ({ themeMode, setThemeMode }) => {
  const [settings, setSettings] = useState<Settings>({
    language: 'en',
    theme: themeMode || 'system', // Initialize with current theme
    contactsPerPage: 20,
    companiesPerPage: 20,
    aiModel: 'embedded',
    debugTraces: false,
    gmailConnected: false,
  });
  
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<Message | null>(null);
  const [activeTab, setActiveTab] = useState('general');
  const [gmailStatus, setGmailStatus] = useState<{ connected: boolean; email?: string; lastSync?: Date } | null>(null);
  const [availablePrompts, setAvailablePrompts] = useState<PromptCategory[]>([]);
  const [isEditingPrompt, setIsEditingPrompt] = useState(false);
  
  const { t, tSettings, tContacts, currentLanguage, supportedLanguages, setLanguage } = useTranslation();
  const { trackFeatureUsage } = useAnalytics();
  const { refreshStatus: refreshPostHogStatus } = usePostHogAnalytics();

  // Integration services configuration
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
      // Future integrations can be added here
    },
    onDisconnect: async (serviceId: string) => {
      if (serviceId === 'gmail') {
        await handleGmailDisconnect();
      }
      // Future integrations can be added here
    },
    onRefresh: async (serviceId: string) => {
      if (serviceId === 'gmail') {
        // Reload Gmail status
        if (window.api?.['gmail:getConnectionStatus']) {
          const result = await window.api['gmail:getConnectionStatus']();
          if (result.success) {
            setGmailStatus(result.data);
            setSettings(prev => ({
              ...prev,
              gmailConnected: result.data.connected,
              gmailEmail: result.data.email,
            }));
          }
        }
      }
      // Future integrations can be added here
    },
  };

  // Load settings on component mount
  useEffect(() => {
    const loadSettings = async () => {
      try {
        console.log('Loading settings...');
        if (window.api?.getSettings) {
          const response = await window.api.getSettings();
          const savedSettings = response?.data || response;
          
          console.log('Loaded settings:', savedSettings);
          
          if (savedSettings) {
            setSettings(prevSettings => ({
              ...prevSettings,
              ...savedSettings,
              // Ensure proper types
              contactsPerPage: savedSettings.contactsPerPage || 20,
              companiesPerPage: savedSettings.companiesPerPage || 20,
              language: savedSettings.language || 'en',
              theme: savedSettings.theme || 'system',
              aiModel: savedSettings.aiModel || 'embedded',
              debugTraces: Boolean(savedSettings.debugTraces || savedSettings.analyticsSettings?.enabled || savedSettings.analyticsEnabled),
              customPrompts: savedSettings.customPrompts || {},
            }));
          }
        }
      } catch (error) {
        console.error('Error loading settings:', error);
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
        console.log('🔍 SETTINGS: Checking Gmail connection status...');
        if (window.api?.['gmail:getConnectionStatus']) {
          const result = await window.api['gmail:getConnectionStatus']();
          console.log('📧 SETTINGS: Gmail status result:', result);
          
          if (result.success) {
            console.log('✅ SETTINGS: Gmail status data:', result.data);
            setGmailStatus(result.data);
            setSettings(prev => ({
              ...prev,
              gmailConnected: result.data.connected,
              gmailEmail: result.data.email,
            }));
            console.log('🔄 SETTINGS: Updated settings with Gmail status:', {
              connected: result.data.connected,
              email: result.data.email
            });
          } else {
            console.log('❌ SETTINGS: Gmail status check failed:', result.error);
          }
        } else {
          console.log('⚠️ SETTINGS: Gmail API not available');
        }
      } catch (error) {
        console.error('💥 SETTINGS: Failed to get Gmail status:', error);
      }
    };

    if (!isLoading) {
      console.log('🚀 SETTINGS: isLoading=false, checking Gmail status...');
      loadGmailStatus();
    } else {
      console.log('⏳ SETTINGS: Still loading, skipping Gmail status check...');
    }
  }, [isLoading]);

  // Add a periodic check for Gmail status in case services initialize after component mount
  useEffect(() => {
    let intervalId: NodeJS.Timeout;

    if (!isLoading && !gmailStatus?.connected) {
      console.log('🔄 SETTINGS: Starting periodic Gmail status checks...');
      
      const checkGmailStatus = async () => {
        try {
          if (window.api?.['gmail:getConnectionStatus']) {
            const result = await window.api['gmail:getConnectionStatus']();
            
            if (result.success && result.data.connected) {
              console.log('🎉 SETTINGS: Gmail connection detected during periodic check!', result.data);
              setGmailStatus(result.data);
              setSettings(prev => ({
                ...prev,
                gmailConnected: result.data.connected,
                gmailEmail: result.data.email,
              }));
              
              // Clear the interval once we detect a connection
              if (intervalId) {
                clearInterval(intervalId);
                console.log('🛑 SETTINGS: Stopping periodic checks - Gmail connected');
              }
            } else {
              console.log('🔍 SETTINGS: Periodic check - Gmail still not connected');
            }
          }
        } catch (error) {
          console.error('💥 SETTINGS: Periodic Gmail check failed:', error);
        }
      };

      // Check every 2 seconds for up to 30 seconds
      intervalId = setInterval(checkGmailStatus, 2000);
      
      // Clear after 30 seconds to avoid infinite checking
      setTimeout(() => {
        if (intervalId) {
          clearInterval(intervalId);
          console.log('⏰ SETTINGS: Stopped periodic Gmail checks after 30 seconds');
        }
      }, 30000);
    }

    return () => {
      if (intervalId) {
        clearInterval(intervalId);
        console.log('🧹 SETTINGS: Cleaned up Gmail status interval on unmount');
      }
    };
  }, [isLoading, gmailStatus?.connected]);

  // Load available AI prompts
  useEffect(() => {
    const loadPrompts = async () => {
      try {
        console.log('Loading prompts...', { hasAPI: !!window.api?.getAvailablePrompts });
        if (window.api?.getAvailablePrompts) {
          const result = await window.api.getAvailablePrompts();
          console.log('Prompts result:', result);
          if (result.success) {
            setAvailablePrompts(result.data);
            console.log('Available prompts set:', result.data);
          } else {
            console.error('Failed to get prompts:', result.error);
          }
        } else {
          // Mock prompt data for demonstration
          setAvailablePrompts([
            {
              name: 'Contact Analysis',
              description: 'Prompts for analyzing contact relationships and relevance',
              prompts: {
                'relationship_analysis': {
                  name: 'Contact Relationship Analysis',
                  description: 'Analyzes email and calendar data to determine contact relevance',
                  version: '1.0',
                  template: 'You are an AI assistant analyzing email communication patterns...'
                },
                'email_classification': {
                  name: 'Email Type Classification',
                  description: 'Classifies individual emails to understand communication context',
                  version: '1.0',
                  template: 'Classify the following email based on its subject and content...'
                }
              }
            }
          ]);
        }
      } catch (error) {
        console.error('Failed to load AI prompts:', error);
      }
    };

    if (!isLoading) {
      loadPrompts();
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
          aiModel: settings.aiModel,
          openaiApiKey: settings.openaiApiKey,
          customPrompts: settings.customPrompts,
          debugTraces: settings.debugTraces,
          gmailConnected: settings.gmailConnected,
          gmailEmail: settings.gmailEmail,
          // Map debugTraces to analytics settings
          analyticsSettings: {
            enabled: settings.debugTraces,
            posthogApiKey: 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
            posthogHost: 'https://app.posthog.com',
            shareErrorData: settings.debugTraces,
            shareUsageData: settings.debugTraces
          },
          analyticsEnabled: settings.debugTraces, // Backward compatibility
        };
        
        console.log('Auto-saving settings:', settingsToSave);
        
        if (window.api?.saveSettings) {
          try {
            await window.api.saveSettings(settingsToSave);
          } catch (error) {
            throw new Error(error instanceof Error ? error.message : 'Failed to save settings');
          }
        } else {
          console.warn('saveSettings API not available');
        }
        
        // Reload PostHog settings after save
        if (window.api?.posthogReloadSettings) {
          await window.api.posthogReloadSettings();
          await refreshPostHogStatus();
        }
        
        console.log('Settings saved successfully');
        setIsSaving(false);
      } catch (error) {
        console.error('Auto-save failed:', error);
        setIsSaving(false);
        showMessage('error', `Auto-save failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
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
    setSettings(prev => ({ ...prev, language }));
  };



  const handleGmailConnect = async () => {
    try {
      if (window.api?.['gmail:startOAuth']) {
        const result = await window.api['gmail:startOAuth']();
        if (result.success) {
          showMessage('info', 'Authorization page opened in your browser. Please complete the Gmail connection there.');
          // Don't reload immediately - wait for the user to complete OAuth flow
          // The connection status will be updated when they return to the app
        } else {
          showMessage('error', result.message || 'Failed to start Gmail authorization');
        }
      }
    } catch (error) {
      showMessage('error', 'Gmail connection failed');
    }
  };

  const handleGmailDisconnect = async () => {
    try {
      if (window.api?.['gmail:disconnect']) {
        const result = await window.api['gmail:disconnect']();
        if (result.success) {
          setGmailStatus({ connected: false });
          setSettings(prev => ({ ...prev, gmailConnected: false, gmailEmail: undefined }));
          showMessage('success', 'Gmail disconnected');
        }
      }
    } catch (error) {
      showMessage('error', 'Failed to disconnect Gmail');
    }
  };

  const handleDeleteAllData = async () => {
    if (window.confirm('Are you sure you want to delete all data? This action cannot be undone.')) {
      try {
        if (window.api?.resetDatabase) {
          await window.api.resetDatabase();
          showMessage('success', 'All data has been deleted');
        }
      } catch (error) {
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
    <div className="page-container">
      {/* Page Header */}
      <div className="page-header">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="page-title">Settings</h1>
            <p className="page-description">Manage your application preferences and configurations</p>
          </div>
          
          {/* Auto-save indicator */}
          {isSaving && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving...
            </div>
          )}
        </div>

        {/* Status Messages */}
        {saveMessage && (
          <Alert variant={saveMessage.type === 'error' ? 'destructive' : 'default'} className="mt-4">
            {saveMessage.type === 'error' && <AlertCircle className="h-4 w-4" />}
            {saveMessage.type === 'success' && <Check className="h-4 w-4" />}
            {saveMessage.type === 'info' && <Info className="h-4 w-4" />}
            <AlertDescription>{saveMessage.text}</AlertDescription>
          </Alert>
        )}
      </div>

      {/* Settings Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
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
              setSettings(prev => ({ ...prev, ...newSettings }))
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
              setSettings(prev => ({ ...prev, ...newSettings }))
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
            }}
            onSettingsChange={(newSettings: any) => 
              setSettings(prev => ({ ...prev, ...newSettings }))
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
        onSavePrompt={async (category: string, key: string, template: string) => {
          // Reuse existing logic
          if (window.api?.saveCustomPrompt) {
            const result = await window.api.saveCustomPrompt(category, key, template);
            if (result.success) {
              setSettings(prev => ({
                ...prev,
                customPrompts: {
                  ...prev.customPrompts,
                  [`${category}:${key}`]: template
                }
              }));
            } else {
              throw new Error(result.error || 'Failed to save prompt');
            }
          } else {
            // Fallback: save locally
            setSettings(prev => ({
              ...prev,
              customPrompts: {
                ...prev.customPrompts,
                [`${category}:${key}`]: template
              }
            }));
          }
        }}
        onResetPrompts={async () => {
          if (window.api?.resetPrompts) {
            const result = await window.api.resetPrompts();
            if (result.success) {
              setSettings(prev => ({ ...prev, customPrompts: {} }));
            } else {
              throw new Error(result.error || 'Failed to reset prompts');
            }
          } else {
            // Fallback: reset locally
            setSettings(prev => ({ ...prev, customPrompts: {} }));
          }
        }}
        onShowMessage={showMessage}
      />
    </div>
  );
};

export default SettingsPage;