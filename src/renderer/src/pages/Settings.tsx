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
  Linkedin,
  Mail,
  Shield,
  Key,
  Database,
  Download,
  Trash2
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
import { cn } from '../utils/cn';
import useTranslation from '../hooks/useTranslation';
import { useAnalytics } from '../hooks/useAnalytics';
// GmailIntegration moved to Contact Intelligence Panel
import AIAgents from '../components/AIAgents';
import type { AppSettings } from '../types';

interface SettingsProps {
  themeMode: 'light' | 'dark' | 'system';
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;
}

interface Message {
  type: 'success' | 'error' | 'info';
  text: string;
}

// Simple Gmail Sync Status Component
const GmailSyncStatus: React.FC = () => {
  const [connectionStatus, setConnectionStatus] = useState<{ connected: boolean; email?: string; lastSync?: Date } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkGmailStatus = async () => {
      try {
        const result = await window.api['gmail:getConnectionStatus']();
        if (result.success) {
          setConnectionStatus(result.data);
        }
      } catch (error) {
        console.error('Failed to get Gmail status:', error);
      } finally {
        setLoading(false);
      }
    };

    checkGmailStatus();
  }, []);

  const handleConnect = async () => {
    try {
      const result = await window.api['gmail:startOAuth']();
      if (result.success) {
        // OAuth flow initiated
        setTimeout(() => {
          window.location.reload(); // Refresh to check status
        }, 1000);
      }
    } catch (error) {
      console.error('OAuth failed:', error);
    }
  };

  const handleDisconnect = async () => {
    try {
      const result = await window.api['gmail:disconnect']();
      if (result.success) {
        setConnectionStatus({ connected: false });
      }
    } catch (error) {
      console.error('Failed to disconnect:', error);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center space-x-2">
        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
        <span className="text-sm">Checking Gmail connection...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="font-medium">Gmail Connection</h4>
          <p className="text-sm text-gray-600">
            {connectionStatus?.connected 
              ? `Connected as ${connectionStatus.email}` 
              : 'Not connected to Gmail'
            }
          </p>
          {connectionStatus?.lastSync && (
            <p className="text-xs text-gray-500">
              Last sync: {new Date(connectionStatus.lastSync).toLocaleString()}
            </p>
          )}
        </div>
        
        <div>
          {connectionStatus?.connected ? (
            <Button onClick={handleDisconnect} variant="outline" size="sm">
              Disconnect
            </Button>
          ) : (
            <Button onClick={handleConnect} size="sm">
              Connect Gmail
            </Button>
          )}
        </div>
      </div>
      
      <Alert>
        <AlertDescription>
          Gmail suggestions are now available in the Contact Intelligence Panel. 
          Open any contact and go to the Gmail tab to see AI-powered contact suggestions.
        </AlertDescription>
      </Alert>
    </div>
  );
};

const Settings: FC<SettingsProps> = ({ themeMode, setThemeMode }) => {
  const [settings, setSettings] = useState<AppSettings>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<Message | null>(null);
  const [activeTab, setActiveTab] = useState('general');
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const { t, tSettings, tContacts, currentLanguage, supportedLanguages, setLanguage } = useTranslation();
  const { trackFeatureUsage } = useAnalytics();

  // Load settings on component mount
  useEffect(() => {
    const loadSettings = async () => {
      try {
        // Check if function exists before calling
        if (window.api?.getSettings) {
          const savedSettings = await window.api.getSettings();
          console.log('Raw settings from backend:', savedSettings);
          
          // Sanitize loaded settings to ensure no non-primitive values
          const cleanSettings = savedSettings ? sanitizeSettingsForLoad(savedSettings) : {};
          console.log('Sanitized settings for state:', cleanSettings);
          
          // Ensure analytics settings are properly structured for the UI
          const finalSettings = ensureAnalyticsSettingsForUI(cleanSettings);
          console.log('Final settings after UI analytics check:', {
            analyticsSettings: finalSettings?.analyticsSettings,
            analyticsEnabled: finalSettings?.analyticsEnabled
          });
          
          setSettings(finalSettings);
        }
        setIsLoading(false);
      } catch (error) {
        console.error('Error loading settings:', error);
        setIsLoading(false);
      }
    };

    loadSettings();
  }, []);

  // Auto-save settings when they change
  useEffect(() => {
    const autoSave = async () => {
      if (isLoading) return; // Don't auto-save during initial load
      
      // Don't auto-save if settings object is empty or in initial state
      if (!settings || Object.keys(settings).length === 0) {
        console.log('Skipping auto-save: settings object is empty or in initial state');
        return;
      }
      
      try {
        setIsSaving(true);
        
        // Sanitize settings to ensure only serializable data is saved
        const sanitizedSettings = sanitizeSettingsForSave(settings);
        
        // Additional safety check: ensure sanitized settings are not empty
        if (Object.keys(sanitizedSettings).length === 0) {
          console.warn('No valid settings to save after sanitization - this may indicate a data type issue');
          console.log('Original settings object:', settings);
          console.log('Allowed keys:', [
            'language',
            'contactsPerPage',
            'syncEnabled',
            'syncFrequency',
            'syncLastRun',
            'aiEnabled',
            'aiModel',
            'openaiApiKey',
            'anthropicApiKey',
            'mistralApiKey',
            'localAiEnabled',
            'preferredLocalModel',
            'remindersEnabled',
            'reminderAdvanceNotice',
            'colorScheme'
          ]);
          setIsSaving(false);
          return;
        }
        
        // Try JSON.stringify as a final check for serializability
        try {
          JSON.stringify(sanitizedSettings);
        } catch (jsonError) {
          console.error('Settings object is not serializable after sanitization:', jsonError);
          setIsSaving(false);
          return;
        }

        console.log('Auto-saving sanitized settings:', sanitizedSettings);
        
        // Check if function exists before calling
        if (window.api?.saveSettings) {
          await window.api.saveSettings(sanitizedSettings);
        }
        
        setIsSaving(false);
      } catch (error) {
        console.error('Error auto-saving settings:', error);
        setIsSaving(false);
        setSaveMessage({
          type: 'error',
          text: `Auto-save failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        });
      }
    };

    // Debounce the auto-save to avoid too frequent calls
    const timeoutId = setTimeout(autoSave, 500);
    return () => clearTimeout(timeoutId);
  }, [settings, isLoading]);

  // Helper function to sanitize settings for saving
  const sanitizeSettingsForSave = (settingsObj: AppSettings): AppSettings => {
    const sanitized: AppSettings = {};
    
    // Only include primitive values and known settings properties
    const allowedKeys = [
      'language',
      'contactsPerPage',
      'syncEnabled',
      'syncFrequency',
      'syncLastRun',
      'aiEnabled',
      'aiModel',
      'openaiApiKey',
      'anthropicApiKey',
      'mistralApiKey',
      'localAiEnabled',
      'preferredLocalModel',
      'remindersEnabled',
      'reminderAdvanceNotice',
      'colorScheme',
      'analyticsSettings',
      'analyticsEnabled',  // Add this for backward compatibility
      'contactTableSort',
      'contactTableCalculations'
    ];

    // Debug: Log the entire settings object to understand what's in it
    console.log('Full settings object before sanitization:', settingsObj);

    Object.keys(settingsObj).forEach(key => {
      if (allowedKeys.includes(key)) {
        const value = settingsObj[key];
        
        // Check if value is primitive (string, number, boolean, null, undefined)
        const isPrimitive = value === null || 
                          value === undefined || 
                          typeof value === 'string' || 
                          typeof value === 'number' || 
                          typeof value === 'boolean';
        
        // Special handling for known object types
        const isAllowedObject = (key === 'analyticsSettings' && typeof value === 'object' && value !== null) ||
                               (key === 'contactTableSort' && typeof value === 'object' && value !== null) ||
                               (key === 'contactTableCalculations' && typeof value === 'object' && value !== null) ||
                               (key === 'aiSettings' && typeof value === 'object' && value !== null) ||
                               (key === 'syncSettings' && typeof value === 'object' && value !== null) ||
                               (key === 'linkedInSettings' && typeof value === 'object' && value !== null);
        
        if (isPrimitive || isAllowedObject) {
          sanitized[key] = value;
          console.log(`✓ Sanitized key: ${key} = ${JSON.stringify(value)} (${typeof value})`);
        } else {
          console.warn(`✗ Skipped non-primitive key: ${key} = ${value} (${typeof value})`);
        }
      } else {
        console.warn(`✗ Skipped non-allowed key: ${key}`);
      }
    });

    console.log('Final sanitized settings:', sanitized);
    return sanitized;
  };

  // Helper function to ensure analytics settings are properly structured for the UI
  const ensureAnalyticsSettingsForUI = (settings: AppSettings): AppSettings => {
    const result = { ...settings };
    
    // If we don't have analyticsSettings object, create it from analyticsEnabled
    if (!result.analyticsSettings || typeof result.analyticsSettings !== 'object') {
      const isEnabled = Boolean(result.analyticsEnabled);
      result.analyticsSettings = {
        enabled: isEnabled,
        posthogApiKey: 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
        posthogHost: 'https://app.posthog.com',
        shareErrorData: isEnabled,
        shareUsageData: isEnabled
      };
      console.log('Created analyticsSettings from analyticsEnabled:', { 
        analyticsEnabled: result.analyticsEnabled, 
        newAnalyticsSettings: result.analyticsSettings 
      });
    }
    
    // Ensure backward compatibility - sync analyticsEnabled with analyticsSettings.enabled
    if (result.analyticsEnabled !== result.analyticsSettings.enabled) {
      console.log('Syncing analytics flags:', {
        analyticsEnabled: result.analyticsEnabled,
        analyticsSettingsEnabled: result.analyticsSettings.enabled,
        willUsePrimaryFlag: result.analyticsSettings.enabled
      });
      result.analyticsEnabled = result.analyticsSettings.enabled;
    }
    
    return result;
  };

  // Helper function to sanitize settings when loading from backend
  const sanitizeSettingsForLoad = (settingsObj: any): AppSettings => {
    if (!settingsObj || typeof settingsObj !== 'object') {
      return {};
    }

    const sanitized: AppSettings = {};
    
    // Only include expected setting keys with primitive values and known objects
    const allowedKeys = [
      'language',
      'contactsPerPage', 
      'syncEnabled',
      'syncFrequency',
      'syncLastRun',
      'aiEnabled',
      'aiModel',
      'openaiApiKey',
      'anthropicApiKey', 
      'mistralApiKey',
      'localAiEnabled',
      'preferredLocalModel',
      'remindersEnabled',
      'reminderAdvanceNotice',
      'colorScheme',
      'analyticsSettings',  // Add analytics settings
      'analyticsEnabled',   // Add for backward compatibility
      'contactTableSort',
      'contactTableCalculations'
    ];

    allowedKeys.forEach(key => {
      if (key in settingsObj) {
        const value = settingsObj[key];
        
        // Allow primitive values
        const isPrimitive = value === null || 
                          value === undefined || 
                          typeof value === 'string' || 
                          typeof value === 'number' || 
                          typeof value === 'boolean';

        // Allow specific object types
        const isAllowedObject = (key === 'analyticsSettings' && typeof value === 'object' && value !== null) ||
                               (key === 'contactTableSort' && typeof value === 'object' && value !== null) ||
                               (key === 'contactTableCalculations' && typeof value === 'object' && value !== null) ||
                               (key === 'aiSettings' && typeof value === 'object' && value !== null) ||
                               (key === 'syncSettings' && typeof value === 'object' && value !== null) ||
                               (key === 'linkedInSettings' && typeof value === 'object' && value !== null);
        
        if (isPrimitive || isAllowedObject) {
          sanitized[key] = value;
        }
      }
    });

    return sanitized;
  };

  // Load available AI models
  useEffect(() => {
    const loadModels = async () => {
      try {
        // Check if function exists before calling
        if (window.api?.getAvailableLocalModels) {
          const models = await window.api.getAvailableLocalModels();
          if (Array.isArray(models)) {
            setAvailableModels(models);
          }
        }
      } catch (error) {
        console.error('Error loading AI models:', error);
        setAvailableModels([]);
      }
    };

    if (settings.aiEnabled && settings.localAiEnabled) {
      loadModels();
    }
  }, [settings.aiEnabled, settings.localAiEnabled]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.target;
    const checked = (e.target as HTMLInputElement).checked;
    
    setSettings((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleChangeModel = async (modelId: string) => {
    try {
      // Check if function exists
      if (!window.api?.changeLocalModel) {
        setSaveMessage({
          type: 'error',
          text: 'Model changing is not available in this version',
        });
        return;
      }

      const result = await window.api.changeLocalModel(modelId) as any;
      
      // Handle both { success: boolean, message: string } and boolean responses
      const success = typeof result === 'boolean' ? result : result.success;
      const message = typeof result === 'object' && result.message ? result.message : '';
      
      if (success) {
        setSettings((prev) => ({
          ...prev,
          preferredLocalModel: modelId,
        }));

        setSaveMessage({
          type: 'success',
          text: 'AI model changed successfully',
        });

        // Clear success message after 3 seconds
        setTimeout(() => {
          setSaveMessage(null);
        }, 3000);
      } else {
        setSaveMessage({
          type: 'error',
          text: `Failed to change model: ${message || 'Unknown error'}`,
        });
      }
    } catch (error: unknown) {
      setSaveMessage({
        type: 'error',
        text: `Error changing model: ${(error as Error).message}`,
      });
    }
  };

  const handleClearModelCache = async () => {
    try {
      // Check if function exists
      if (!window.api?.clearModelCache) {
        setSaveMessage({
          type: 'error',
          text: 'Model cache clearing is not available in this version',
        });
        return;
      }

      const result = await window.api.clearModelCache() as any;

      // Handle both { success: boolean, message: string } and boolean responses
      const success = typeof result === 'boolean' ? result : result.success;
      const message = typeof result === 'object' && result.message ? result.message : '';

      if (success) {
        setSaveMessage({
          type: 'success',
          text: 'Model cache cleared successfully. Model will reload on next use.',
        });

        // Clear success message after 5 seconds
        setTimeout(() => {
          setSaveMessage(null);
        }, 5000);
      } else {
        setSaveMessage({
          type: 'error',
          text: `Failed to clear model cache: ${message || 'Unknown error'}`,
        });
      }
    } catch (error: unknown) {
      setSaveMessage({
        type: 'error',
        text: `Error clearing model cache: ${(error as Error).message}`,
      });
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
          <Alert variant={saveMessage.type === 'error' ? 'destructive' : saveMessage.type === 'success' ? 'success' : 'info'} className="mt-4">
            {saveMessage.type === 'error' && <AlertCircle className="h-4 w-4" />}
            {saveMessage.type === 'success' && <Check className="h-4 w-4" />}
            {saveMessage.type === 'info' && <Info className="h-4 w-4" />}
            <AlertDescription>{saveMessage.text}</AlertDescription>
          </Alert>
        )}
      </div>

      {/* Settings Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid w-full grid-cols-6">
          <TabsTrigger value="general" className="flex items-center gap-2">
            <SettingsIcon className="h-4 w-4" />
            General
          </TabsTrigger>
          <TabsTrigger value="sync" className="flex items-center gap-2">
            <Cloud className="h-4 w-4" />
            Sync
          </TabsTrigger>
          <TabsTrigger value="ai" className="flex items-center gap-2">
            <Bot className="h-4 w-4" />
            AI
          </TabsTrigger>
          <TabsTrigger value="integrations" className="flex items-center gap-2">
            <Mail className="h-4 w-4" />
            Integrations
          </TabsTrigger>
          <TabsTrigger value="reminders" className="flex items-center gap-2">
            <Bell className="h-4 w-4" />
            Reminders
          </TabsTrigger>
          <TabsTrigger value="privacy" className="flex items-center gap-2">
            <Shield className="h-4 w-4" />
            Privacy
          </TabsTrigger>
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
              {/* Language Setting */}
              <div className="space-y-2">
                <Label htmlFor="language">Language</Label>
                <Select
                  value={currentLanguage}
                  onValueChange={async (value: any) => {
                    await setLanguage(value);
                    setSettings((prev) => ({ ...prev, language: value }));
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select language" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(supportedLanguages).map(([code, name]) => (
                      <SelectItem key={code} value={code}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              {/* Contacts Per Page Setting */}
              <div className="space-y-2">
                <Label htmlFor="contactsPerPage">Contacts per page</Label>
                <Select
                  value={settings.contactsPerPage?.toString() || "20"}
                  onValueChange={(value) => 
                    setSettings((prev) => ({ ...prev, contactsPerPage: parseInt(value) }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select page size" />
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
            </CardContent>
          </Card>

          {/* Theme Settings */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Palette className="h-5 w-5" />
                Appearance
              </CardTitle>
              <CardDescription>
                Customize the visual appearance of the application
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <Label>Theme</Label>
                <div className="grid grid-cols-3 gap-4">
                  <button
                    onClick={() => setThemeMode('light')}
                    className={cn(
                      "flex flex-col items-center space-y-3 p-4 rounded-lg border-2 transition-all hover:border-primary/50",
                      themeMode === 'light' 
                        ? "border-primary bg-primary/5" 
                        : "border-border"
                    )}
                  >
                    <div className="h-12 w-12 rounded-full bg-background border flex items-center justify-center shadow-sm">
                      <Sun className="h-6 w-6 text-amber-500" />
                    </div>
                    <span className="text-sm font-medium">Light</span>
                  </button>
                  
                  <button
                    onClick={() => setThemeMode('dark')}
                    className={cn(
                      "flex flex-col items-center space-y-3 p-4 rounded-lg border-2 transition-all hover:border-primary/50",
                      themeMode === 'dark' 
                        ? "border-primary bg-primary/5" 
                        : "border-border"
                    )}
                  >
                    <div className="h-12 w-12 rounded-full bg-gray-900 flex items-center justify-center shadow-sm">
                      <Moon className="h-6 w-6 text-indigo-300" />
                    </div>
                    <span className="text-sm font-medium">Dark</span>
                  </button>
                  
                  <button
                    onClick={() => setThemeMode('system')}
                    className={cn(
                      "flex flex-col items-center space-y-3 p-4 rounded-lg border-2 transition-all hover:border-primary/50",
                      themeMode === 'system' 
                        ? "border-primary bg-primary/5" 
                        : "border-border"
                    )}
                  >
                    <div className="h-12 w-12 rounded-full bg-gradient-to-br from-background to-gray-900 flex items-center justify-center shadow-sm">
                      <Laptop className="h-6 w-6 text-foreground" />
                    </div>
                    <span className="text-sm font-medium">System</span>
                  </button>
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
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <Label>Enable Cloud Sync</Label>
                  <p className="text-sm text-muted-foreground">
                    Automatically sync your contacts and settings across devices
                  </p>
                </div>
                <Switch
                  checked={settings.syncEnabled || false}
                  onCheckedChange={(checked) => 
                    setSettings((prev) => ({ ...prev, syncEnabled: checked }))
                  }
                />
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="syncFrequency">Sync frequency (minutes)</Label>
                <Input
                  id="syncFrequency"
                  type="number"
                  value={settings.syncFrequency || 60}
                  onChange={handleChange}
                  name="syncFrequency"
                  min="15"
                  max="1440"
                  disabled={!settings.syncEnabled}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Placeholder for other tabs */}
        <TabsContent value="ai" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>AI Settings</CardTitle>
              <CardDescription>Configure AI assistants and models</CardDescription>
            </CardHeader>
            <CardContent>
              <AIAgents />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="integrations" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-5 w-5" />
                Gmail Integration
              </CardTitle>
              <CardDescription>
                Connect your Gmail account to sync email interactions with your contacts
              </CardDescription>
            </CardHeader>
            <CardContent>
              <GmailSyncStatus />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="reminders" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Reminders</CardTitle>
              <CardDescription>Configure notifications and reminders</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground">Reminder settings will be configured here.</p>
            </CardContent>
          </Card>
        </TabsContent>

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
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <Label className="text-sm font-medium">Send Debug Traces</Label>
                    <p className="text-sm text-muted-foreground">
                      Allow sending anonymous debug traces to help improve the application
                    </p>
                  </div>
                  <Switch
                    checked={(() => {
                      // Priority: analyticsSettings.enabled first, then analyticsEnabled fallback
                      let isChecked = false;
                      
                      // Check the primary analytics settings object
                      if (settings.analyticsSettings && typeof settings.analyticsSettings === 'object') {
                        isChecked = Boolean(settings.analyticsSettings.enabled);
                      } 
                      // Fallback to legacy analyticsEnabled boolean
                      else if (settings.analyticsEnabled !== undefined) {
                        isChecked = Boolean(settings.analyticsEnabled);
                      }
                      
                      console.log('Analytics toggle state:', {
                        finalState: isChecked,
                        analyticsSettingsEnabled: settings.analyticsSettings?.enabled,
                        analyticsEnabled: settings.analyticsEnabled
                      });
                      return isChecked;
                    })()}
                    onCheckedChange={(enabled) => {
                      console.log('Analytics toggle change requested:', { enabled });
                      
                      const newSettings = {
                        ...settings,
                        analyticsEnabled: enabled, // Maintain backward compatibility
                        analyticsSettings: {
                          ...settings.analyticsSettings,
                          enabled: enabled,
                          posthogApiKey: 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz', // Always keep the API key
                          posthogHost: 'https://app.posthog.com',
                          shareErrorData: enabled,
                          shareUsageData: enabled
                        }
                      };
                      
                      console.log('Analytics toggle changed - new settings:', { 
                        enabled, 
                        analyticsEnabled: newSettings.analyticsEnabled,
                        analyticsSettings: newSettings.analyticsSettings 
                      });
                      
                      setSettings(newSettings);
                    }}
                  />
                </div>
                {(() => {
                  // Use the same logic as the toggle to determine if analytics is enabled
                  let isEnabled = false;
                  if (settings.analyticsSettings && typeof settings.analyticsSettings === 'object') {
                    isEnabled = Boolean(settings.analyticsSettings.enabled);
                  } else if (settings.analyticsEnabled !== undefined) {
                    isEnabled = Boolean(settings.analyticsEnabled);
                  }
                  return isEnabled;
                })() && (
                  <div className="text-xs text-muted-foreground bg-blue-50 dark:bg-blue-900/20 p-3 rounded-md">
                    <div className="flex items-start gap-2">
                      <Info className="h-4 w-4 text-blue-500 mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="font-medium text-blue-900 dark:text-blue-100">Debug traces enabled</p>
                        <p className="text-blue-800 dark:text-blue-200 mt-1">
                          Anonymous usage and error data will be sent to PostHog to help improve the application. 
                          No personal contact data is included.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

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
                  <Button variant="destructive" size="sm">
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
    </div>
  );
};

export default Settings;
