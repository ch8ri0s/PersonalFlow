import React, { FC, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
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
  Shield
} from 'lucide-react';
import { Button } from '../components/ui/button';
import { Switch } from '../components/ui/switch'; // Note: You may need to create this component if it doesn't exist
import { Input } from '../components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Checkbox } from '../components/ui/checkbox';
import { Label } from '../components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { cn } from "../utils/Cn";
import { SettingsProps, AppSettings, AIModel } from '../types';
import { LinkedInCredentialsModal } from '../components/LinkedInCredentialsModal';
import { GmailIntegration } from '../components/GmailIntegration';
import { AnalyticsSettings } from '../components/AnalyticsSettings';
import { useTranslation } from '../hooks/useTranslation';
import { useAnalytics } from '../hooks/useAnalytics';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '../i18n';

interface Message {
  type: 'success' | 'error' | 'info';
  text: string;
}

const Settings: React.FC<SettingsProps> = ({ themeMode, setThemeMode }) => {
  const [activeTab, setActiveTab] = useState('general');
  const [settings, setSettings] = useState<AppSettings>({});
  const [localModels, setLocalModels] = useState<AIModel[]>([]);
  const [saveMessage, setSaveMessage] = useState<Message | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLinkedInModalOpen, setIsLinkedInModalOpen] = useState(false);

  // Translation hook
  const { t, tSettings, tCommon, tContacts, setLanguage, currentLanguage, supportedLanguages } = useTranslation();
  
  // Analytics hook for page tracking
  const { trackFeatureUsage } = useAnalytics();

  // Load settings on component mount
  useEffect(() => {
    const loadSettings = async () => {
      try {
        const savedSettings = await window.api.getSettings();
        setSettings(savedSettings || {});
        setIsLoading(false);
      } catch (error) {
        console.error('Error loading settings:', error);
        setIsLoading(false);
      }
    };

    loadSettings();
  }, []);

  // Load available AI models
  useEffect(() => {
    const loadModels = async () => {
      try {
        // Check if the method exists before calling it
        if (typeof window.api.getAvailableLocalModels !== 'function') {
          console.warn('getAvailableLocalModels API is not available');
          return;
        }
        
        const result = await window.api.getAvailableLocalModels();
        if (result.success) {
          setLocalModels(result.models as unknown as AIModel[]);
        } else {
          console.error('Error fetching local models:', result.message);
        }
      } catch (error) {
        console.error('Error fetching local models:', error);
      }
    };

    if (settings.aiEnabled) {
      loadModels();
    }
  }, [settings.aiEnabled]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.target as HTMLInputElement;
    const isCheckbox = type === 'checkbox';
    const newValue = isCheckbox
      ? (e.target as HTMLInputElement).checked
      : value;

    setSettings((prev) => ({ ...prev, [name]: newValue }));
  };

  // Save settings
  const handleSave = async () => {
    setIsSaving(true);
    setSaveMessage(null);

    try {
      const result = await window.api.saveSettings(settings);

      setIsSaving(false);
      setSaveMessage({ type: 'success', text: 'Settings saved successfully' });

      // Clear success message after 3 seconds
      setTimeout(() => {
        setSaveMessage(null);
      }, 3000);
    } catch (error: unknown) {
      setIsSaving(false);
      setSaveMessage({
        type: 'error',
        text: `Error saving settings: ${(error as Error).message}`,
      });
    }
  };

  // Change AI model
  const handleChangeModel = async (modelId: string) => {
    try {
      setSettings((prev) => ({
        ...prev,
        preferredLocalModel: modelId,
      }));

      const result = await window.api.changeLocalModel(modelId);

      if (result.success) {
        setSaveMessage({ type: 'success', text: result.message });

        // Clear success message after 3 seconds
        setTimeout(() => {
          setSaveMessage(null);
        }, 3000);
      } else {
        setSaveMessage({
          type: 'error',
          text: `Failed to change model: ${result.message}`,
        });
      }
    } catch (error: unknown) {
      setSaveMessage({
        type: 'error',
        text: `Error changing model: ${(error as Error).message}`,
      });
    }
  };

  // Clear AI model cache
  const handleClearModelCache = async () => {
    try {
      // Check if function exists
      if (!window.api.clearModelCache) {
        setSaveMessage({
          type: 'error',
          text: 'Model cache clearing is not available in this version',
        });
        return;
      }

      const result = await window.api.clearModelCache();

      if (result.success) {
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
          text: `Failed to clear model cache: ${result.message}`,
        });
      }
    } catch (error: unknown) {
      setSaveMessage({
        type: 'error',
        text: `Error clearing model cache: ${(error as Error).message}`,
      });
    }
  };

  // Render tabs
  const renderTabs = () => (
    <div className="border-b border-gray-200 dark:border-gray-700 mb-6">
      <nav className="flex space-x-4 py-1">
        <button
          className={cn(
            "px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-2",
            activeTab === 'general'
              ? "bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400"
              : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-300"
          )}
          onClick={() => setActiveTab('general')}
        >
          <SettingsIcon className="h-4 w-4" />
          <span>General</span>
        </button>
        <button
          className={cn(
            "px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-2",
            activeTab === 'sync'
              ? "bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400"
              : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-300"
          )}
          onClick={() => setActiveTab('sync')}
        >
          <Cloud className="h-4 w-4" />
          <span>Sync</span>
        </button>
        <button
          className={cn(
            "px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-2",
            activeTab === 'ai'
              ? "bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400"
              : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-300"
          )}
          onClick={() => setActiveTab('ai')}
        >
          <Bot className="h-4 w-4" />
          <span>AI & Assistants</span>
        </button>
        <button
          className={cn(
            "px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-2",
            activeTab === 'integrations'
              ? "bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400"
              : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-300"
          )}
          onClick={() => setActiveTab('integrations')}
        >
          <Mail className="h-4 w-4" />
          <span>Integrations</span>
        </button>
        <button
          className={cn(
            "px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-2",
            activeTab === 'reminders'
              ? "bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400"
              : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-300"
          )}
          onClick={() => setActiveTab('reminders')}
        >
          <Bell className="h-4 w-4" />
          <span>Reminders</span>
        </button>
        <button
          className={cn(
            "px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-2",
            activeTab === 'appearance'
              ? "bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400"
              : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-300"
          )}
          onClick={() => setActiveTab('appearance')}
        >
          <Palette className="h-4 w-4" />
          <span>Appearance</span>
        </button>
        <button
          className={cn(
            "px-3 py-2 text-sm font-medium rounded-md transition-colors flex items-center gap-2",
            activeTab === 'privacy'
              ? "bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400"
              : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-300"
          )}
          onClick={() => {
            setActiveTab('privacy');
            trackFeatureUsage('settings_tab_viewed', { 
              tab: 'privacy',
              action: 'privacy_settings_accessed'
            });
          }}
        >
          <Shield className="h-4 w-4" />
          <span>Privacy & Analytics</span>
        </button>
      </nav>
    </div>
  );

  // Render general settings tab
  const renderGeneralSettings = () => (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-6">{tSettings('general')} {tSettings('title')}</h2>
      
        <div className="grid gap-6">
          <div className="space-y-2">
            <Label htmlFor="language" className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {tSettings('language')}
            </Label>
            <Select
              value={currentLanguage}
              onValueChange={async (value: SupportedLanguage) => {
                // Immediately change the language in i18n
                await setLanguage(value);
                // Also update the settings state for persistence
                setSettings((prev) => ({ ...prev, language: value }));
              }}
            >
              <SelectTrigger className="w-full" id="language">
                <SelectValue placeholder={t('settings.language')} />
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
          
          <div className="space-y-2">
            <Label htmlFor="contactsPerPage" className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {tContacts('contactsPerPage')}
            </Label>
            <Select
              value={settings.contactsPerPage?.toString() || "20"}
              onValueChange={(value) => 
                setSettings((prev) => ({ ...prev, contactsPerPage: parseInt(value) }))
              }
            >
              <SelectTrigger className="w-full" id="contactsPerPage">
                <SelectValue placeholder="Select page size" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="5">5 {tContacts('title').toLowerCase()}</SelectItem>
                <SelectItem value="10">10 {tContacts('title').toLowerCase()}</SelectItem>
                <SelectItem value="20">20 {tContacts('title').toLowerCase()}</SelectItem>
                <SelectItem value="50">50 {tContacts('title').toLowerCase()}</SelectItem>
                <SelectItem value="100">100 {tContacts('title').toLowerCase()}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          
          <div className="flex items-center justify-between py-3 border-t border-gray-100 dark:border-gray-800">
            <div className="space-y-0.5">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                {tContacts('showCompanyInContacts')}
              </Label>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Display the company name in the contacts table
              </p>
            </div>
            <Switch
              checked={settings.showCompanyInContacts || false}
              onCheckedChange={(checked) => 
                setSettings((prev) => ({ ...prev, showCompanyInContacts: checked }))
              }
            />
          </div>
          
          <div className="flex items-center justify-between py-3 border-t border-gray-100 dark:border-gray-800">
            <div className="space-y-0.5">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                {tContacts('showTitleInContacts')}
              </Label>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Display the job title in the contacts table
              </p>
            </div>
            <Switch
              checked={settings.showTitleInContacts || false}
              onCheckedChange={(checked) => 
                setSettings((prev) => ({ ...prev, showTitleInContacts: checked }))
              }
            />
          </div>
        </div>
      </div>
    </div>
  );

  // Render sync settings tab
  const renderSyncSettings = () => (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-6">Synchronization Settings</h2>
      
        <div className="grid gap-6">
          <div className="flex items-center justify-between py-3 border-t border-gray-100 dark:border-gray-800">
            <div className="space-y-0.5">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Enable Cloud Synchronization
              </Label>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Sync your data across devices using cloud storage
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
            <Label htmlFor="syncFrequency" className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Sync Frequency (minutes)
            </Label>
            <Input
              id="syncFrequency"
              type="number"
              name="syncFrequency"
              value={settings.syncFrequency || 60}
              onChange={handleChange}
              min="15"
              max="1440"
              disabled={!settings.syncEnabled}
              className="w-full"
            />
          </div>
          
          <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-4 space-y-3 mt-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Last synced:</span>{' '}
                <span className="text-sm text-gray-600 dark:text-gray-400">
                  {settings.syncLastRun
                    ? new Date(settings.syncLastRun).toLocaleString()
                    : 'Never'}
                </span>
              </div>
              
              <Button
                size="sm"
                variant="outline"
                disabled={!settings.syncEnabled}
                onClick={() => window.api.startSync()}
                className="h-8 px-3 py-1"
              >
                <Cloud className="h-4 w-4 mr-2" /> Sync Now
              </Button>
            </div>
            
            {!settings.syncLastRun && (
              <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center">
                <Info className="h-3.5 w-3.5 mr-1" /> This device has never been synced.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  // Render AI settings tab
  const renderAISettings = () => (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-6">AI & Assistant Settings</h2>
      
        <div className="grid gap-6">
          <div className="flex items-center justify-between py-3 border-t border-gray-100 dark:border-gray-800">
            <div className="space-y-0.5">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Enable AI Features
              </Label>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Use AI to improve your workflow and automate tasks
              </p>
            </div>
            <Switch
              checked={settings.aiEnabled || false}
              onCheckedChange={(checked) => 
                setSettings((prev) => ({ ...prev, aiEnabled: checked }))
              }
            />
          </div>
          
          {/* LinkedIn Integration Section */}
          <div className="space-y-4 pt-2 border-t border-gray-100 dark:border-gray-800">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">LinkedIn Credentials</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Manage your LinkedIn login to allow automatic contact enrichment
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsLinkedInModalOpen(true)}
                className="h-8 flex items-center gap-2"
              >
                <Linkedin className="h-4 w-4" />
                Manage Credentials
              </Button>
            </div>
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="aiModel" className="text-sm font-medium text-gray-700 dark:text-gray-300">
              AI Provider
            </Label>
            <Select
              disabled={!settings.aiEnabled}
              value={settings.aiModel || 'local'}
              onValueChange={(value) => 
                setSettings((prev) => ({ ...prev, aiModel: value }))
              }
            >
              <SelectTrigger className="w-full" id="aiModel">
                <SelectValue placeholder="Select an AI provider" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="local">Local (Mistral)</SelectItem>
                <SelectItem value="openai">OpenAI</SelectItem>
                <SelectItem value="anthropic">Anthropic Claude</SelectItem>
                <SelectItem value="mistral">Mistral AI</SelectItem>
              </SelectContent>
            </Select>
          </div>
          
          {settings.aiModel === 'local' && settings.aiEnabled && (
            <>
              <div className="flex items-center justify-between py-3 border-t border-gray-100 dark:border-gray-800">
                <div className="space-y-0.5">
                  <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                    Use Local Model
                  </Label>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Run AI directly on your device with no data sharing
                  </p>
                </div>
                <Switch
                  checked={settings.localAiEnabled || false}
                  onCheckedChange={(checked) => 
                    setSettings((prev) => ({ ...prev, localAiEnabled: checked }))
                  }
                />
              </div>
              
              <div className="space-y-4 pt-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">Available Models</h3>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleClearModelCache}
                    className="text-xs h-7"
                  >
                    Clear Model Cache
                  </Button>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {localModels.map((model: AIModel) => (
                    <div
                      key={model.id}
                      className={cn(
                        "p-4 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 cursor-pointer transition-all",
                        settings.preferredLocalModel === model.id && 
                          "border-brand-500 dark:border-brand-600 bg-brand-50 dark:bg-brand-900/20 ring-1 ring-brand-500 dark:ring-brand-600"
                      )}
                      onClick={() => handleChangeModel(model.id)}
                    >
                      <h4 className="text-sm font-medium text-gray-900 dark:text-white mb-2">{model.name}</h4>
                      <div className="flex gap-2">
                        <Badge 
                          variant="outline" 
                          className={cn(
                            "font-normal text-xs",
                            model.size === 'large' 
                              ? "bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800"
                              : "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800"
                          )}
                        >
                          {model.size === 'large' ? 'Large' : 'Small'}
                        </Badge>
                        
                        {model.quantized && (
                          <Badge 
                            variant="outline" 
                            className="bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800 font-normal text-xs"
                          >
                            Quantized
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
          
          {settings.aiModel === 'openai' && settings.aiEnabled && (
            <div className="space-y-4 pt-2 border-t border-gray-100 dark:border-gray-800">
              <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">OpenAI API Settings</h3>
              <div className="space-y-2">
                <Label htmlFor="openaiApiKey" className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  API Key
                </Label>
                <Input
                  id="openaiApiKey"
                  type="password"
                  name="openaiApiKey"
                  value={settings.openaiApiKey || ''}
                  onChange={handleChange}
                  placeholder="sk-..."
                  className="w-full"
                />
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Your API key is stored locally and never shared.
                </p>
              </div>
            </div>
          )}
          
          {settings.aiModel === 'anthropic' && settings.aiEnabled && (
            <div className="space-y-4 pt-2 border-t border-gray-100 dark:border-gray-800">
              <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">Anthropic API Settings</h3>
              <div className="space-y-2">
                <Label htmlFor="anthropicApiKey" className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  API Key
                </Label>
                <Input
                  id="anthropicApiKey"
                  type="password"
                  name="anthropicApiKey"
                  value={settings.anthropicApiKey || ''}
                  onChange={handleChange}
                  placeholder="sk-ant-..."
                  className="w-full"
                />
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Your API key is stored locally and never shared.
                </p>
              </div>
            </div>
          )}
          
          {settings.aiModel === 'mistral' && settings.aiEnabled && (
            <div className="space-y-4 pt-2 border-t border-gray-100 dark:border-gray-800">
              <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">Mistral API Settings</h3>
              <div className="space-y-2">
                <Label htmlFor="mistralApiKey" className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  API Key
                </Label>
                <Input
                  id="mistralApiKey"
                  type="password"
                  name="mistralApiKey"
                  value={settings.mistralApiKey || ''}
                  onChange={handleChange}
                  placeholder="..."
                  className="w-full"
                />
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Your API key is stored locally and never shared.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // Render reminders tab
  const renderRemindersSettings = () => (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-6">Reminder Settings</h2>
        
        <div className="grid gap-6">
          <div className="flex items-center justify-between py-3 border-t border-gray-100 dark:border-gray-800">
            <div className="space-y-0.5">
              <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Enable Automatic Reminders
              </Label>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Get notified about upcoming meetings and tasks
              </p>
            </div>
            <Switch
              checked={settings.remindersEnabled || false}
              onCheckedChange={(checked) => 
                setSettings((prev) => ({ ...prev, remindersEnabled: checked }))
              }
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="reminderAdvanceNotice" className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Default Reminder Notice (hours)
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="reminderAdvanceNotice"
                type="number"
                name="reminderAdvanceNotice"
                value={settings.reminderAdvanceNotice || 24}
                onChange={handleChange}
                min="1"
                max="72"
                disabled={!settings.remindersEnabled}
                className="w-24"
              />
              <span className="text-sm text-gray-600 dark:text-gray-400">hours before due date</span>
            </div>
            {settings.remindersEnabled && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                Reminders will be sent {settings.reminderAdvanceNotice || 24} hours before each task's due date.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  // Render appearance tab
  const renderAppearanceSettings = () => (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-6">Appearance Settings</h2>
        
        <div className="space-y-6">
          <div className="space-y-4">
            <Label className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Theme
            </Label>
            <div className="grid grid-cols-3 gap-4">
              <button
                onClick={() => setThemeMode('light')}
                className={cn(
                  "flex flex-col items-center space-y-2 p-4 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 transition-all",
                  themeMode === 'light' && "border-brand-500 dark:border-brand-600 bg-brand-50 dark:bg-brand-900/20 ring-1 ring-brand-500 dark:ring-brand-600"
                )}
              >
                <div className="h-10 w-10 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                  <Sun className="h-6 w-6 text-amber-500" />
                </div>
                <span className="text-sm font-medium text-gray-900 dark:text-white">Light</span>
              </button>
              
              <button
                onClick={() => setThemeMode('dark')}
                className={cn(
                  "flex flex-col items-center space-y-2 p-4 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 transition-all",
                  themeMode === 'dark' && "border-brand-500 dark:border-brand-600 bg-brand-50 dark:bg-brand-900/20 ring-1 ring-brand-500 dark:ring-brand-600"
                )}
              >
                <div className="h-10 w-10 rounded-full bg-gray-900 flex items-center justify-center">
                  <Moon className="h-6 w-6 text-indigo-300" />
                </div>
                <span className="text-sm font-medium text-gray-900 dark:text-white">Dark</span>
              </button>
              
              <button
                onClick={() => setThemeMode('system')}
                className={cn(
                  "flex flex-col items-center space-y-2 p-4 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 transition-all",
                  themeMode === 'system' && "border-brand-500 dark:border-brand-600 bg-brand-50 dark:bg-brand-900/20 ring-1 ring-brand-500 dark:ring-brand-600"
                )}
              >
                <div className="h-10 w-10 rounded-full bg-gradient-to-br from-gray-100 to-gray-900 flex items-center justify-center">
                  <Laptop className="h-6 w-6 text-gray-100" />
                </div>
                <span className="text-sm font-medium text-gray-900 dark:text-white">System</span>
              </button>
            </div>
          </div>
          
          <div className="space-y-2 pt-4 border-t border-gray-100 dark:border-gray-800">
            <Label htmlFor="colorScheme" className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Color Scheme
            </Label>
            <Select
              value={settings.colorScheme || 'default'}
              onValueChange={(value) => 
                setSettings((prev) => ({ ...prev, colorScheme: value }))
              }
            >
              <SelectTrigger className="w-full" id="colorScheme">
                <SelectValue placeholder="Select a color scheme" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Default (Indigo)</SelectItem>
                <SelectItem value="blue">Blue</SelectItem>
                <SelectItem value="green">Green</SelectItem>
                <SelectItem value="purple">Purple</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
    </div>
  );

  // Render privacy settings tab
  const renderPrivacySettings = () => (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-6">Privacy & Analytics</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
          Control how PersonalFlow collects and uses data to improve your experience while maintaining your privacy.
        </p>
        
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
          <AnalyticsSettings 
            onSettingsChange={(enabled) => {
              // Track when users change analytics settings
              trackFeatureUsage('analytics_setting_changed', {
                enabled,
                source: 'privacy_settings',
                timestamp: new Date().toISOString()
              });
              console.log('Analytics enabled:', enabled);
            }}
          />
        </div>
      </div>
    </div>
  );

  // Render integrations settings tab
  const renderIntegrationsSettings = () => (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-6">Integrations</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
          Connect external services to enhance your contact management workflow.
        </p>
        
        <div className="space-y-8">
          {/* Gmail Integration */}
          <GmailIntegration />
          
          {/* LinkedIn Integration Info */}
          <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">LinkedIn Integration</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  LinkedIn contact enrichment is configured in the AI & Assistants tab
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveTab('ai')}
                className="h-8"
              >
                Configure
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // Render active tab content
  const renderActiveTabContent = () => {
    switch (activeTab) {
      case 'general':
        return renderGeneralSettings();
      case 'sync':
        return renderSyncSettings();
      case 'ai':
        return renderAISettings();
      case 'reminders':
        return renderRemindersSettings();
      case 'appearance':
        return renderAppearanceSettings();
      case 'integrations':
        return renderIntegrationsSettings();
      case 'privacy':
        return renderPrivacySettings();
      default:
        return renderGeneralSettings();
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-white dark:bg-gray-900">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-brand-600 dark:text-brand-400 mx-auto mb-4" />
          <p className="text-gray-600 dark:text-gray-400">Loading settings...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="px-6 py-5 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">Settings</h1>
        
        <Button
          onClick={handleSave}
          disabled={isSaving}
          className="h-9 flex items-center gap-2"
        >
          <Save className="h-4 w-4" />
          {isSaving ? 'Saving...' : 'Save Settings'}
        </Button>
      </div>

      {saveMessage && (
        <Alert 
          className={cn(
            "mb-6",
            saveMessage.type === 'success' && "bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-300 border-green-200 dark:border-green-900",
            saveMessage.type === 'error' && "bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-300 border-red-200 dark:border-red-900"
          )}
        >
          {saveMessage.type === 'success' && <Check className="h-4 w-4" />}
          {saveMessage.type === 'error' && <AlertCircle className="h-4 w-4" />}
          <AlertTitle>
            {saveMessage.type === 'success' ? 'Success' : 'Error'}
          </AlertTitle>
          <AlertDescription>
            {saveMessage.text}
          </AlertDescription>
        </Alert>
      )}

      <div className="bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
        <div className="px-6 pt-6">
          {renderTabs()}
        </div>
        
        <div className="px-6 pb-6">
          {renderActiveTabContent()}
        </div>
      </div>
      
      {/* LinkedIn Credentials Modal */}
      {isLinkedInModalOpen && (
        <LinkedInCredentialsModal 
          isOpen={isLinkedInModalOpen}
          onClose={() => setIsLinkedInModalOpen(false)}
        />
      )}
    </div>
  );
};

export default Settings;
