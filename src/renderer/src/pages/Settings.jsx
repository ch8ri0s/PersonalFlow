import React, { useState, useEffect } from 'react';
import { FaSave, FaCog, FaCloudUploadAlt, FaRobot, FaBell, FaPalette } from 'react-icons/fa';
import '../styles/Settings.css';

const Settings = ({ darkMode, setDarkMode }) => {
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState('general');
  const [localModels, setLocalModels] = useState([]);
  const [saveMessage, setSaveMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    const loadSettings = async () => {
      setLoading(true);
      try {
        const result = await window.api.getSettings();
        if (result.success) {
          setSettings(result.data || {});
        } else {
          console.error('Failed to load settings:', result.message);
        }
      } catch (error) {
        console.error('Error loading settings:', error);
      } finally {
        setLoading(false);
      }
    };

    const loadLocalModels = async () => {
      try {
        if (!window.api.getAvailableLocalModels) {
          console.warn('Local AI models feature not available');
          setLocalModels([]);
          return;
        }
        
        const result = await window.api.getAvailableLocalModels();
        if (result?.success) {
          setLocalModels(result.data || []);
        } else {
          console.error('Failed to load local models:', result?.message || 'Unknown error');
          setLocalModels([]);
        }
      } catch (error) {
        console.error('Error loading local models:', error);
        setLocalModels([]);
      }
    };

    loadSettings();
    loadLocalModels();
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    if (name === 'theme') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = value === 'dark' || (value === 'system' && prefersDark);
      setDarkMode(isDark);
      document.documentElement.classList.toggle('dark-mode', isDark);
      localStorage.setItem('theme', value);
    }
    setSettings(prevSettings => ({
      ...prevSettings,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const result = await window.api.saveSettings(settings);
      
      if (result.success) {
        setSaveMessage({ type: 'success', text: 'Settings saved successfully!' });
      } else {
        setSaveMessage({ type: 'error', text: `Failed to save settings: ${result.message}` });
      }
      
      setTimeout(() => {
        setSaveMessage({ type: '', text: '' });
      }, 3000);
    } catch (error) {
      console.error('Error saving settings:', error);
      setSaveMessage({ type: 'error', text: `Error saving settings: ${error.message}` });
    } finally {
      setSaving(false);
    }
  };

  const handleChangeModel = async (modelId) => {
    try {
      if (!window.api.changeLocalModel) {
        console.warn('Local AI models feature not available');
        setSaveMessage({ type: 'error', text: 'Local AI models feature not available' });
        return;
      }
      
      const result = await window.api.changeLocalModel(modelId);
      if (result?.success) {
        setSettings(prevSettings => ({
          ...prevSettings,
          preferredLocalModel: modelId
        }));
        setSaveMessage({ type: 'success', text: 'Model changed successfully!' });
      } else {
        setSaveMessage({ type: 'error', text: `Failed to change model: ${result?.message || 'Unknown error'}` });
      }
      
      setTimeout(() => {
        setSaveMessage({ type: '', text: '' });
      }, 3000);
    } catch (error) {
      console.error('Error changing model:', error);
      setSaveMessage({ type: 'error', text: `Error changing model: ${error.message}` });
    }
  };

  const handleClearModelCache = async () => {
    if (!window.confirm('Are you sure you want to clear the model cache? This will delete all downloaded models.')) {
      return;
    }
    
    try {
      if (!window.api.clearModelCache) {
        console.warn('Model cache clearing not available');
        setSaveMessage({ type: 'error', text: 'Model cache clearing not available' });
        return;
      }
      
      const result = await window.api.clearModelCache();
      if (result?.success) {
        setSaveMessage({ type: 'success', text: 'Model cache cleared successfully!' });
      } else {
        setSaveMessage({ type: 'error', text: `Failed to clear model cache: ${result?.message || 'Unknown error'}` });
      }
      
      setTimeout(() => {
        setSaveMessage({ type: '', text: '' });
      }, 3000);
    } catch (error) {
      console.error('Error clearing model cache:', error);
      setSaveMessage({ type: 'error', text: `Error clearing model cache: ${error.message}` });
    }
  };

  if (loading) {
    return (
      <div className="loading-indicator">
        <p>Loading settings...</p>
      </div>
    );
  }

  return (
    <div className="settings-container">
      <div className="section-header">
        <h2>Settings</h2>
        <button 
          className="btn btn-primary"
          onClick={handleSave}
          disabled={saving}
        >
          <FaSave /> {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {saveMessage.text && (
        <div className={`alert ${saveMessage.type === 'success' ? 'alert-success' : 'alert-error'}`}>
          {saveMessage.text}
        </div>
      )}

      <div className="settings-tabs">
        <button 
          className={`tab-button ${activeTab === 'general' ? 'active' : ''}`}
          onClick={() => setActiveTab('general')}
        >
          <FaCog /> General
        </button>
        <button 
          className={`tab-button ${activeTab === 'sync' ? 'active' : ''}`}
          onClick={() => setActiveTab('sync')}
        >
          <FaCloudUploadAlt /> Sync
        </button>
        <button 
          className={`tab-button ${activeTab === 'ai' ? 'active' : ''}`}
          onClick={() => setActiveTab('ai')}
        >
          <FaRobot /> AI
        </button>
        <button 
          className={`tab-button ${activeTab === 'notifications' ? 'active' : ''}`}
          onClick={() => setActiveTab('notifications')}
        >
          <FaBell /> Notifications
        </button>
        <button 
          className={`tab-button ${activeTab === 'appearance' ? 'active' : ''}`}
          onClick={() => setActiveTab('appearance')}
        >
          <FaPalette /> Appearance
        </button>
      </div>

      <div className="settings-content">
        {activeTab === 'general' && (
          <div className="settings-section">
            <h3>General Settings</h3>
            <div className="form-group">
              <label htmlFor="language">Language</label>
              <select 
                id="language"
                name="language"
                value={settings.language || 'en'}
                onChange={handleChange}
                className="form-control"
              >
                <option value="en">English</option>
                <option value="fr">French</option>
                <option value="es">Spanish</option>
                <option value="de">German</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="contactsPerPage">Contacts per page</label>
              <input 
                type="number"
                id="contactsPerPage"
                name="contactsPerPage"
                value={settings.contactsPerPage || 20}
                onChange={handleChange}
                min="10"
                max="100"
                className="form-control"
              />
            </div>

            <div className="form-check">
              <input 
                type="checkbox"
                id="showCompanyInContacts"
                name="showCompanyInContacts"
                checked={settings.showCompanyInContacts || false}
                onChange={handleChange}
                className="form-check-input"
              />
              <label htmlFor="showCompanyInContacts">Show company in contact lists</label>
            </div>

            <div className="form-check">
              <input 
                type="checkbox"
                id="showTitleInContacts"
                name="showTitleInContacts"
                checked={settings.showTitleInContacts || false}
                onChange={handleChange}
                className="form-check-input"
              />
              <label htmlFor="showTitleInContacts">Show job title in contact lists</label>
            </div>
          </div>
        )}

        {activeTab === 'sync' && (
          <div className="settings-section">
            <h3>Sync Settings</h3>

            <div className="form-check">
              <input 
                type="checkbox"
                id="syncEnabled"
                name="syncEnabled"
                checked={settings.syncEnabled || false}
                onChange={handleChange}
                className="form-check-input"
              />
              <label htmlFor="syncEnabled">Enable cloud synchronization</label>
            </div>

            <div className="form-group">
              <label htmlFor="syncFrequency">Sync frequency (minutes)</label>
              <input 
                type="number"
                id="syncFrequency"
                name="syncFrequency"
                value={settings.syncFrequency || 60}
                onChange={handleChange}
                min="15"
                max="1440"
                className="form-control"
                disabled={!settings.syncEnabled}
              />
            </div>

            <div className="sync-status">
              <p>Last synced: {settings.syncLastRun ? new Date(settings.syncLastRun).toLocaleString() : 'Never'}</p>
              <button 
                className="btn btn-outline"
                disabled={!settings.syncEnabled}
              >
                Sync Now
              </button>
            </div>
          </div>
        )}

        {activeTab === 'ai' && (
          <div className="settings-section">
            <h3>AI Settings</h3>

            <div className="form-check">
              <input 
                type="checkbox"
                id="aiEnabled"
                name="aiEnabled"
                checked={settings.aiEnabled || false}
                onChange={handleChange}
                className="form-check-input"
              />
              <label htmlFor="aiEnabled">Enable AI features</label>
            </div>

            <div className="form-group">
              <label htmlFor="aiModel">AI Service</label>
              <select 
                id="aiModel"
                name="aiModel"
                value={settings.aiModel || 'local'}
                onChange={handleChange}
                className="form-control"
                disabled={!settings.aiEnabled}
              >
                <option value="local">Local (Transformers.js)</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
                <option value="mistral">Mistral AI</option>
              </select>
            </div>

            {settings.aiModel === 'local' && (
              <>
                <h4>Local AI Settings</h4>
                
                <div className="form-check">
                  <input 
                    type="checkbox"
                    id="localAiEnabled"
                    name="localAiEnabled"
                    checked={settings.localAiEnabled || false}
                    onChange={handleChange}
                    className="form-check-input"
                  />
                  <label htmlFor="localAiEnabled">Enable local AI models</label>
                </div>

                <div className="form-group">
                  <label htmlFor="preferredLocalModel">Preferred Model</label>
                  <div className="model-selection">
                    {localModels.map(model => (
                      <div 
                        key={model.id}
                        className={`model-card ${settings.preferredLocalModel === model.id ? 'selected' : ''}`}
                        onClick={() => handleChangeModel(model.id)}
                      >
                        <h4>{model.name}</h4>
                        <div className="model-tags">
                          <span className={`model-tag ${model.size === 'large' ? 'large' : 'small'}`}>
                            {model.size === 'large' ? 'Large' : 'Small'}
                          </span>
                          {model.quantized && <span className="model-tag quantized">Quantized</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="form-group">
                  <label>Model Cache</label>
                  <button 
                    className="btn btn-danger"
                    onClick={handleClearModelCache}
                  >
                    Clear Model Cache
                  </button>
                  <p className="help-text">
                    This will delete all downloaded models from disk. Models will be re-downloaded
                    when needed.
                  </p>
                </div>
              </>
            )}

            {settings.aiModel === 'openai' && (
              <div className="form-group">
                <label htmlFor="openaiApiKey">OpenAI API Key</label>
                <input 
                  type="password"
                  id="openaiApiKey"
                  name="openaiApiKey"
                  value={settings.openaiApiKey || ''}
                  onChange={handleChange}
                  className="form-control"
                  placeholder="sk-..."
                  disabled={!settings.aiEnabled}
                />
              </div>
            )}

            {settings.aiModel === 'anthropic' && (
              <div className="form-group">
                <label htmlFor="anthropicApiKey">Anthropic API Key</label>
                <input 
                  type="password"
                  id="anthropicApiKey"
                  name="anthropicApiKey"
                  value={settings.anthropicApiKey || ''}
                  onChange={handleChange}
                  className="form-control"
                  placeholder="sk-ant-..."
                  disabled={!settings.aiEnabled}
                />
              </div>
            )}

            {settings.aiModel === 'mistral' && (
              <div className="form-group">
                <label htmlFor="mistralApiKey">Mistral API Key</label>
                <input 
                  type="password"
                  id="mistralApiKey"
                  name="mistralApiKey"
                  value={settings.mistralApiKey || ''}
                  onChange={handleChange}
                  className="form-control"
                  disabled={!settings.aiEnabled}
                />
              </div>
            )}
          </div>
        )}

        {activeTab === 'notifications' && (
          <div className="settings-section">
            <h3>Notification Settings</h3>

            <div className="form-check">
              <input 
                type="checkbox"
                id="remindersEnabled"
                name="remindersEnabled"
                checked={settings.remindersEnabled || false}
                onChange={handleChange}
                className="form-check-input"
              />
              <label htmlFor="remindersEnabled">Enable reminder notifications</label>
            </div>

            <div className="form-group">
              <label htmlFor="reminderAdvanceNotice">Reminder advance notice (hours)</label>
              <input 
                type="number"
                id="reminderAdvanceNotice"
                name="reminderAdvanceNotice"
                value={settings.reminderAdvanceNotice || 24}
                onChange={handleChange}
                min="0"
                max="168"
                className="form-control"
                disabled={!settings.remindersEnabled}
              />
            </div>
          </div>
        )}

        {activeTab === 'appearance' && (
          <div className="settings-section">
            <h3>Appearance Settings</h3>

            <div className="form-group">
              <label htmlFor="theme">Theme</label>
              <select 
                id="theme"
                name="theme"
                value={localStorage.getItem('theme') || 'system'}
                onChange={handleChange}
                className="form-control"
              >
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="system">System Default</option>
              </select>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Settings; 