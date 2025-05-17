import React, { FC, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  FaSave,
  FaCog,
  FaCloudUploadAlt,
  FaRobot,
  FaBell,
  FaPalette,
} from 'react-icons/fa';
import '../styles/Settings.css';
import { SettingsProps, AppSettings, AIModel } from '../types';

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
    <div className="settings-tabs">
      <button
        className={`settings-tab ${activeTab === 'general' ? 'active' : ''}`}
        onClick={() => setActiveTab('general')}
      >
        <FaCog /> General
      </button>
      <button
        className={`settings-tab ${activeTab === 'sync' ? 'active' : ''}`}
        onClick={() => setActiveTab('sync')}
      >
        <FaCloudUploadAlt /> Sync
      </button>
      <button
        className={`settings-tab ${activeTab === 'ai' ? 'active' : ''}`}
        onClick={() => setActiveTab('ai')}
      >
        <FaRobot /> AI & Assistants
      </button>
      <button
        className={`settings-tab ${activeTab === 'reminders' ? 'active' : ''}`}
        onClick={() => setActiveTab('reminders')}
      >
        <FaBell /> Reminders
      </button>
      <button
        className={`settings-tab ${activeTab === 'appearance' ? 'active' : ''}`}
        onClick={() => setActiveTab('appearance')}
      >
        <FaPalette /> Appearance
      </button>
    </div>
  );

  // Render general settings tab
  const renderGeneralSettings = () => (
    <div className="settings-section">
      <h2>General Settings</h2>

      <div className="settings-group">
        <label>Language</label>
        <select
          name="language"
          value={settings.language || 'en'}
          onChange={handleChange}
        >
          <option value="en">English</option>
          <option value="fr">French</option>
        </select>
      </div>

      <div className="settings-group">
        <label>Contacts Per Page</label>
        <input
          type="number"
          name="contactsPerPage"
          value={settings.contactsPerPage || 20}
          onChange={handleChange}
          min="5"
          max="100"
        />
      </div>

      <div className="settings-group checkbox">
        <label>
          <input
            type="checkbox"
            name="showCompanyInContacts"
            checked={settings.showCompanyInContacts || false}
            onChange={handleChange}
          />
          Show Company in Contact List
        </label>
      </div>

      <div className="settings-group checkbox">
        <label>
          <input
            type="checkbox"
            name="showTitleInContacts"
            checked={settings.showTitleInContacts || false}
            onChange={handleChange}
          />
          Show Title in Contact List
        </label>
      </div>
    </div>
  );

  // Render sync settings tab
  const renderSyncSettings = () => (
    <div className="settings-section">
      <h2>Synchronization Settings</h2>

      <div className="settings-group checkbox">
        <label>
          <input
            type="checkbox"
            name="syncEnabled"
            checked={settings.syncEnabled || false}
            onChange={handleChange}
          />
          Enable Cloud Synchronization
        </label>
      </div>

      <div className="settings-group">
        <label>Sync Frequency (minutes)</label>
        <input
          type="number"
          name="syncFrequency"
          value={settings.syncFrequency || 60}
          onChange={handleChange}
          min="15"
          max="1440"
          disabled={!settings.syncEnabled}
        />
      </div>

      <div className="sync-status">
        <p>
          Last synced:{' '}
          {settings.syncLastRun
            ? new Date(settings.syncLastRun).toLocaleString()
            : 'Never'}
        </p>

        <button
          className="button"
          disabled={!settings.syncEnabled}
          onClick={() => window.api.startSync()}
        >
          Sync Now
        </button>
      </div>
    </div>
  );

  // Render AI settings tab
  const renderAISettings = () => (
    <div className="settings-section">
      <h2>AI & Assistant Settings</h2>

      <div className="settings-group checkbox">
        <label>
          <input
            type="checkbox"
            name="aiEnabled"
            checked={settings.aiEnabled || false}
            onChange={handleChange}
          />
          Enable AI Features
        </label>
      </div>

      <div className="settings-group">
        <label>AI Provider</label>
        <select
          name="aiModel"
          value={settings.aiModel || 'local'}
          onChange={handleChange}
          disabled={!settings.aiEnabled}
        >
          <option value="local">Local (Mistral)</option>
          <option value="openai">OpenAI</option>
          <option value="anthropic">Anthropic Claude</option>
          <option value="mistral">Mistral AI</option>
        </select>
      </div>

      {settings.aiModel === 'local' && (
        <div className="local-model-settings">
          <h3>Local Model Settings</h3>

          <div className="settings-group checkbox">
            <label>
              <input
                type="checkbox"
                name="localAiEnabled"
                checked={settings.localAiEnabled || false}
                onChange={handleChange}
              />
              Use Local Model
            </label>
          </div>

          <h4>Available Models</h4>
          <div className="model-list">
            {localModels.map((model: AIModel) => (
              <div
                key={model.id}
                className={`model-card ${
                  settings.preferredLocalModel === model.id ? 'selected' : ''
                }`}
                onClick={() => handleChangeModel(model.id)}
              >
                <h4>{model.name}</h4>
                <div className="model-tags">
                  <span
                    className={`model-tag ${
                      model.size === 'large' ? 'large' : 'small'
                    }`}
                  >
                    {model.size === 'large' ? 'Large' : 'Small'}
                  </span>
                  {model.quantized && (
                    <span className="model-tag quantized">Quantized</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <button className="button secondary" onClick={handleClearModelCache}>
            Clear Model Cache
          </button>
        </div>
      )}

      {settings.aiModel === 'openai' && (
        <div className="api-settings">
          <h3>OpenAI API Settings</h3>
          <div className="settings-group">
            <label>API Key</label>
            <input
              type="password"
              name="openaiApiKey"
              value={settings.openaiApiKey || ''}
              onChange={handleChange}
              placeholder="sk-..."
              disabled={!settings.aiEnabled}
            />
          </div>
        </div>
      )}

      {settings.aiModel === 'anthropic' && (
        <div className="api-settings">
          <h3>Anthropic API Settings</h3>
          <div className="settings-group">
            <label>API Key</label>
            <input
              type="password"
              name="anthropicApiKey"
              value={settings.anthropicApiKey || ''}
              onChange={handleChange}
              placeholder="sk-ant-..."
              disabled={!settings.aiEnabled}
            />
          </div>
        </div>
      )}

      {settings.aiModel === 'mistral' && (
        <div className="api-settings">
          <h3>Mistral API Settings</h3>
          <div className="settings-group">
            <label>API Key</label>
            <input
              type="password"
              name="mistralApiKey"
              value={settings.mistralApiKey || ''}
              onChange={handleChange}
              placeholder="..."
              disabled={!settings.aiEnabled}
            />
          </div>
        </div>
      )}
    </div>
  );

  // Render reminders tab
  const renderRemindersSettings = () => (
    <div className="settings-section">
      <h2>Reminder Settings</h2>

      <div className="settings-group checkbox">
        <label>
          <input
            type="checkbox"
            name="remindersEnabled"
            checked={settings.remindersEnabled || false}
            onChange={handleChange}
          />
          Enable Automatic Reminders
        </label>
      </div>

      <div className="settings-group">
        <label>Default Reminder Notice (hours)</label>
        <input
          type="number"
          name="reminderAdvanceNotice"
          value={settings.reminderAdvanceNotice || 24}
          onChange={handleChange}
          min="1"
          max="72"
          disabled={!settings.remindersEnabled}
        />
      </div>
    </div>
  );

  // Render appearance tab
  const renderAppearanceSettings = () => (
    <div className="settings-section">
      <h2>Appearance Settings</h2>

      <div className="settings-group">
        <label>Theme</label>
        <div className="theme-options">
          <div className="radio-group">
            <label className="radio-label">
              <input
                type="radio"
                name="themeMode"
                value="light"
                checked={themeMode === 'light'}
                onChange={() => setThemeMode('light')}
              />
              <span className="theme-icon light">🌞</span>
              <span>Light Mode</span>
            </label>
            
            <label className="radio-label">
              <input
                type="radio"
                name="themeMode"
                value="dark"
                checked={themeMode === 'dark'}
                onChange={() => setThemeMode('dark')}
              />
              <span className="theme-icon dark">🌙</span>
              <span>Dark Mode</span>
            </label>
            
            <label className="radio-label">
              <input
                type="radio"
                name="themeMode"
                value="system"
                checked={themeMode === 'system'}
                onChange={() => setThemeMode('system')}
              />
              <span className="theme-icon system">💻</span>
              <span>System Preference</span>
            </label>
          </div>
        </div>
      </div>

      <div className="settings-group">
        <label>Color Scheme</label>
        <select
          name="colorScheme"
          value={settings.colorScheme || 'default'}
          onChange={handleChange}
          className="color-scheme-select"
        >
          <option value="default">Default (Indigo)</option>
          <option value="blue">Blue</option>
          <option value="green">Green</option>
          <option value="purple">Purple</option>
        </select>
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
      default:
        return renderGeneralSettings();
    }
  };

  if (isLoading) {
    return <div className="settings-loading">Loading settings...</div>;
  }

  return (
    <div className="settings-page">
      <div className="settings-header">
        <h1>Settings</h1>
        <button
          className="save-button"
          onClick={handleSave}
          disabled={isSaving}
        >
          <FaSave /> {isSaving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {saveMessage && (
        <div className={`message ${saveMessage.type}`}>{saveMessage.text}</div>
      )}

      {renderTabs()}
      {renderActiveTabContent()}
    </div>
  );
};

export default Settings;
