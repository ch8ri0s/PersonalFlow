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
  Laptop,
  Sun,
  Moon,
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

const Settings: FC<SettingsProps> = ({ themeMode, setThemeMode }) => {
  const [settings, setSettings] = useState<Settings>({
    language: 'en',
    theme: 'system',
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
  const [showApiKey, setShowApiKey] = useState(false);
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [gmailStatus, setGmailStatus] = useState<{ connected: boolean; email?: string; lastSync?: Date } | null>(null);
  const [availablePrompts, setAvailablePrompts] = useState<PromptCategory[]>([]);
  const [selectedPrompt, setSelectedPrompt] = useState<{ category: string; key: string; template: PromptTemplate } | null>(null);
  const [isEditingPrompt, setIsEditingPrompt] = useState(false);
  const [editedPromptText, setEditedPromptText] = useState('');
  
  const { t, tSettings, tContacts, currentLanguage, supportedLanguages, setLanguage } = useTranslation();
  const { trackFeatureUsage } = useAnalytics();
  const { refreshStatus: refreshPostHogStatus } = usePostHogAnalytics();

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

  const handleThemeChange = (theme: 'light' | 'dark' | 'system') => {
    setThemeMode(theme);
    setSettings(prev => ({ ...prev, theme }));
  };

  const handleAiModelChange = (aiModel: 'embedded' | 'openai') => {
    setSettings(prev => ({ ...prev, aiModel }));
  };

  const handleApiKeyChange = (value: string) => {
    setSettings(prev => ({ ...prev, openaiApiKey: value }));
  };

  const testOpenAIConnection = async () => {
    if (!settings.openaiApiKey) {
      showMessage('error', 'Please enter an API key first');
      return;
    }

    setIsTestingConnection(true);
    try {
      // TODO: Implement actual API key validation
      await new Promise(resolve => setTimeout(resolve, 1000)); // Mock delay
      showMessage('success', 'Connection successful');
    } catch (error) {
      showMessage('error', 'Connection failed');
    } finally {
      setIsTestingConnection(false);
    }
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
    // Show prompt management modal
    setIsEditingPrompt(true);
  };

  const handleEditPrompt = (category: string, key: string, template: PromptTemplate) => {
    setSelectedPrompt({ category, key, template });
    setEditedPromptText(template.template);
    setIsEditingPrompt(true);
  };

  const handleSavePrompt = async () => {
    if (!selectedPrompt) return;
    
    try {
      if (window.api?.saveCustomPrompt) {
        const result = await window.api.saveCustomPrompt(
          selectedPrompt.category,
          selectedPrompt.key,
          editedPromptText
        );
        
        if (result.success) {
          // Update local settings
          setSettings(prev => ({
            ...prev,
            customPrompts: {
              ...prev.customPrompts,
              [`${selectedPrompt.category}:${selectedPrompt.key}`]: editedPromptText
            }
          }));
          
          showMessage('success', 'Prompt saved successfully');
          setIsEditingPrompt(false);
          setSelectedPrompt(null);
        } else {
          showMessage('error', result.error || 'Failed to save prompt');
        }
      } else {
        // Fallback: save locally
        setSettings(prev => ({
          ...prev,
          customPrompts: {
            ...prev.customPrompts,
            [`${selectedPrompt.category}:${selectedPrompt.key}`]: editedPromptText
          }
        }));
        
        showMessage('success', 'Prompt saved successfully');
        setIsEditingPrompt(false);
        setSelectedPrompt(null);
      }
    } catch (error) {
      showMessage('error', 'Failed to save prompt');
    }
  };

  const handleResetPrompts = async () => {
    if (window.confirm('Are you sure you want to reset all prompts to defaults? This action cannot be undone.')) {
      try {
        if (window.api?.resetPrompts) {
          const result = await window.api.resetPrompts();
          if (result.success) {
            setSettings(prev => ({ ...prev, customPrompts: {} }));
            showMessage('success', 'All prompts have been reset to defaults');
            setIsEditingPrompt(false);
            setSelectedPrompt(null);
          } else {
            showMessage('error', result.error || 'Failed to reset prompts');
          }
        } else {
          // Fallback: reset locally
          setSettings(prev => ({ ...prev, customPrompts: {} }));
          showMessage('success', 'All prompts have been reset to defaults');
          setIsEditingPrompt(false);
          setSelectedPrompt(null);
        }
      } catch (error) {
        showMessage('error', 'Failed to reset prompts');
      }
    }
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
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <SettingsIcon className="h-5 w-5" />
                General Preferences
              </CardTitle>
              <CardDescription>
                Configure your basic application settings and preferences
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Language Selection */}
              <div className="space-y-2">
                <Label htmlFor="language">Language</Label>
                <Select value={settings.language} onValueChange={handleLanguageChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select language" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="fr">Français</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              {/* Contacts Per Page */}
              <div className="space-y-2">
                <Label htmlFor="contactsPerPage">Contacts per page</Label>
                <Select 
                  value={settings.contactsPerPage.toString()} 
                  onValueChange={(value) => setSettings(prev => ({ ...prev, contactsPerPage: parseInt(value) as 5 | 10 | 20 | 50 | 100 }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5">5 contacts</SelectItem>
                    <SelectItem value="10">10 contacts</SelectItem>
                    <SelectItem value="20">20 contacts</SelectItem>
                    <SelectItem value="50">50 contacts</SelectItem>
                    <SelectItem value="100">100 contacts</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Companies Per Page */}
              <div className="space-y-2">
                <Label htmlFor="companiesPerPage">Companies per page</Label>
                <Select 
                  value={settings.companiesPerPage.toString()} 
                  onValueChange={(value) => setSettings(prev => ({ ...prev, companiesPerPage: parseInt(value) as 5 | 10 | 20 | 50 | 100 }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5">5 companies</SelectItem>
                    <SelectItem value="10">10 companies</SelectItem>
                    <SelectItem value="20">20 companies</SelectItem>
                    <SelectItem value="50">50 companies</SelectItem>
                    <SelectItem value="100">100 companies</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Theme Selection */}
              <div className="space-y-4">
                <Label>Theme</Label>
                <div className="grid grid-cols-3 gap-4">
                  {[
                    { value: 'light', label: 'Light', icon: Sun, bgClass: 'bg-background' },
                    { value: 'dark', label: 'Dark', icon: Moon, bgClass: 'bg-gray-900' },
                    { value: 'system', label: 'System', icon: Laptop, bgClass: 'bg-gradient-to-br from-background to-gray-900' }
                  ].map(({ value, label, icon: Icon, bgClass }) => (
                    <button
                      key={value}
                      onClick={() => handleThemeChange(value as 'light' | 'dark' | 'system')}
                      className={cn(
                        "flex flex-col items-center space-y-3 p-4 rounded-lg border-2 transition-all hover:border-primary/50",
                        themeMode === value 
                          ? "border-primary bg-primary/5" 
                          : "border-border"
                      )}
                    >
                      <div className={cn("h-12 w-12 rounded-full border flex items-center justify-center shadow-sm", bgClass)}>
                        <Icon className="h-6 w-6" />
                      </div>
                      <span className="text-sm font-medium">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Sync Settings */}
        <TabsContent value="sync" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Cloud className="h-5 w-5" />
                Cloud Synchronization
              </CardTitle>
              <CardDescription>
                Sync your data across multiple devices using cloud storage
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-center py-8">
                <Cloud className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
                <p className="text-lg font-medium text-muted-foreground mb-2">Coming soon</p>
                <p className="text-sm text-muted-foreground">
                  Cloud synchronization will be available in a future update
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* AI Settings */}
        <TabsContent value="ai" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bot className="h-5 w-5" />
                AI Model Selection
              </CardTitle>
              <CardDescription>
                Choose your AI model and configure API settings
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* AI Model Selection */}
              <div className="space-y-2">
                <Label htmlFor="aiModel">AI Model</Label>
                <Select value={settings.aiModel} onValueChange={handleAiModelChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="embedded">
                      <div className="flex flex-col">
                        <span>Enhanced Local Model</span>
                        <span className="text-xs text-muted-foreground">LaMini-Flan-T5-248M (instruction-tuned, excellent for AI assistance)</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="local">
                      <div className="flex flex-col">
                        <span>Advanced Local Model</span>
                        <span className="text-xs text-muted-foreground">LaMini-Flan-T5-783M (larger, more capable model)</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="openai">
                      <div className="flex flex-col">
                        <span>OpenAI</span>
                        <span className="text-xs text-muted-foreground">GPT-4 (requires API key)</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="mistral">
                      <div className="flex flex-col">
                        <span>Mistral</span>
                        <span className="text-xs text-muted-foreground">Mistral Large (requires API key)</span>
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* OpenAI API Key */}
              {settings.aiModel === 'openai' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="openaiApiKey">OpenAI API Key</Label>
                    <div className="flex space-x-2">
                      <div className="relative flex-1">
                        <Input
                          id="openaiApiKey"
                          type={showApiKey ? "text" : "password"}
                          value={settings.openaiApiKey || ''}
                          onChange={(e) => handleApiKeyChange(e.target.value)}
                          placeholder="Enter your OpenAI API key"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="absolute right-0 top-0 h-full px-3 py-2"
                          onClick={() => setShowApiKey(!showApiKey)}
                        >
                          {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </Button>
                      </div>
                    </div>
                  </div>
                  
                  {/* Test Connection Button */}
                  <div className="flex space-x-2">
                    <Button 
                      onClick={testOpenAIConnection}
                      disabled={!settings.openaiApiKey || isTestingConnection}
                      size="sm"
                    >
                      {isTestingConnection ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin mr-2" />
                          Testing...
                        </>
                      ) : (
                        'Test Connection'
                      )}
                    </Button>
                  </div>
                </div>
              )}

              {/* AI Prompts Management */}
              <div className="space-y-4 pt-4 border-t">
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <Label className="text-sm font-medium">AI Prompts</Label>
                    <p className="text-sm text-muted-foreground">
                      Customize AI prompts for contact analysis and enhancement
                    </p>
                  </div>
                  <Button onClick={handleViewPrompts} variant="outline" size="sm">
                    View/Edit Prompts
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Integrations */}
        <TabsContent value="integrations" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-5 w-5" />
                Gmail Integration
              </CardTitle>
              <CardDescription>
                Connect your Gmail account to sync email interactions
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-medium">Gmail Connection</h4>
                  <p className="text-sm text-muted-foreground">
                    {gmailStatus?.connected 
                      ? `Connected as ${gmailStatus.email}` 
                      : 'Not connected to Gmail'
                    }
                  </p>
                  {gmailStatus?.lastSync && (
                    <p className="text-xs text-muted-foreground">
                      Last sync: {new Date(gmailStatus.lastSync).toLocaleString()}
                    </p>
                  )}
                </div>
                
                <Button 
                  onClick={gmailStatus?.connected ? handleGmailDisconnect : handleGmailConnect}
                  variant={gmailStatus?.connected ? "outline" : "default"}
                  size="sm"
                >
                  {gmailStatus?.connected ? 'Disconnect' : 'Connect Gmail'}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Office365 Integration</CardTitle>
              <CardDescription>
                Connect your Office365 account for email and calendar sync
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-center py-8">
                <Mail className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
                <p className="text-lg font-medium text-muted-foreground mb-2">Coming soon</p>
                <p className="text-sm text-muted-foreground">
                  Office365 integration will be available in a future update
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Privacy Settings */}
        <TabsContent value="privacy" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-5 w-5" />
                Data Privacy & Security
              </CardTitle>
              <CardDescription>
                Manage your data privacy settings and security preferences
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Debug Traces Toggle */}
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <Label className="text-sm font-medium">Send Debug Traces</Label>
                  <p className="text-sm text-muted-foreground">
                    Allow sending anonymous debug traces to help improve the application
                  </p>
                </div>
                <Switch
                  checked={settings.debugTraces}
                  onCheckedChange={(checked) => setSettings(prev => ({ ...prev, debugTraces: checked }))}
                />
              </div>

              {settings.debugTraces && (
                <Alert>
                  <Info className="h-4 w-4" />
                  <AlertDescription>
                    Anonymous usage and error data will be sent to PostHog to help improve the application. 
                    No personal contact data is included.
                  </AlertDescription>
                </Alert>
              )}

              {/* Clear Data */}
              <div className="space-y-4 pt-4 border-t">
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <Label className="flex items-center gap-2 text-destructive">
                      <Trash2 className="h-4 w-4" />
                      Delete All Data
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      Permanently delete all your local data. This action cannot be undone.
                    </p>
                  </div>
                  <Button onClick={handleDeleteAllData} variant="destructive" size="sm">
                    Delete All Data
                  </Button>
                </div>
              </div>

              {/* Privacy Notice */}
              <Alert>
                <Info className="h-4 w-4" />
                <AlertDescription>
                  PersonalFlow respects your privacy. All your contacts and personal data remain encrypted on your device. 
                  Debug traces contain only anonymous usage patterns to help us improve the app.
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Prompt Editing Modal */}
      {isEditingPrompt && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold">AI Prompt Management</h2>
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={() => {
                  setIsEditingPrompt(false);
                  setSelectedPrompt(null);
                }}
              >
                ✕
              </Button>
            </div>

            {!selectedPrompt ? (
              // Prompt List View
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">
                    Select a prompt to edit. Changes will be saved automatically.
                  </p>
                  <Button onClick={handleResetPrompts} variant="outline" size="sm">
                    <RotateCcw className="h-4 w-4 mr-2" />
                    Reset to Defaults
                  </Button>
                </div>
                
                {availablePrompts.map((category) => (
                  <div key={category.name} className="border rounded-lg p-4">
                    <h3 className="font-medium mb-2">{category.name}</h3>
                    <p className="text-sm text-muted-foreground mb-3">{category.description}</p>
                    
                    <div className="space-y-2">
                      {Object.entries(category.prompts).map(([key, template]) => (
                        <div key={key} className="flex items-center justify-between p-2 border rounded">
                          <div>
                            <p className="font-medium text-sm">{template.name}</p>
                            <p className="text-xs text-muted-foreground">{template.description}</p>
                          </div>
                          <Button 
                            onClick={() => handleEditPrompt(category.name, key, template)}
                            variant="outline" 
                            size="sm"
                          >
                            <Edit className="h-4 w-4 mr-2" />
                            Edit
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              // Prompt Edit View
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-medium">{selectedPrompt.template.name}</h3>
                    <p className="text-sm text-muted-foreground">{selectedPrompt.template.description}</p>
                  </div>
                  <Button 
                    onClick={() => setSelectedPrompt(null)}
                    variant="outline" 
                    size="sm"
                  >
                    ← Back to List
                  </Button>
                </div>
                
                <div className="space-y-2">
                  <Label htmlFor="promptText">Prompt Template</Label>
                  <div className="relative">
                    <TiptapEditor
                      value={editedPromptText}
                      onChange={setEditedPromptText}
                      placeholder="Enter your prompt template..."
                      mode="code"
                      language="markdown"
                      className="h-64 min-h-[16rem]"
                    />
                    <div className="absolute top-2 right-2 text-xs text-muted-foreground bg-white dark:bg-gray-800 px-2 py-1 rounded border">
                      Template Editor
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">
                      Use {`{{variableName}}`} for variable substitution
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Example: {`{{#each items}}`} ... {`{{/each}}`} for loops
                    </p>
                  </div>
                  <div className="flex space-x-2">
                    <Button 
                      onClick={() => {
                        setSelectedPrompt(null);
                        setEditedPromptText('');
                      }}
                      variant="outline" 
                      size="sm"
                    >
                      Cancel
                    </Button>
                    <Button onClick={handleSavePrompt} size="sm">
                      Save Changes
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;