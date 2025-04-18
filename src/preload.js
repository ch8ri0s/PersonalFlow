const { contextBridge, ipcRenderer } = require('electron');

// Expose IPC functions to the renderer process
contextBridge.exposeInMainWorld('api', {
  // Contact management
  getContacts: () => ipcRenderer.invoke('contact:getAll'),
  getContactById: (id) => ipcRenderer.invoke('contact:getById', id),
  createContact: (contactData) => ipcRenderer.invoke('contact:create', contactData),
  updateContact: (contactData) => ipcRenderer.invoke('contact:update', contactData),
  deleteContact: (id) => ipcRenderer.invoke('contact:delete', id),
  
  // Notes
  getNotesByContactId: (contactId) => ipcRenderer.invoke('get-notes-by-contact-id', contactId),
  saveNote: (note) => ipcRenderer.invoke('save-note', note),
  
  // Reminders
  getUpcomingReminders: () => ipcRenderer.invoke('get-upcoming-reminders'),
  getReminderById: (id) => ipcRenderer.invoke('get-reminder-by-id', id),
  getRemindersByContactId: (contactId) => ipcRenderer.invoke('get-reminders-by-contact-id', contactId),
  saveReminder: (reminder) => ipcRenderer.invoke('save-reminder', reminder),
  
  // Organization Management
  getOrganizations: () => ipcRenderer.invoke('organization:getAll'),
  getOrganizationById: (id) => ipcRenderer.invoke('organization:getById', id),
  createOrganization: (orgData) => ipcRenderer.invoke('organization:create', orgData),
  updateOrganization: (id, orgData) => ipcRenderer.invoke('organization:update', id, orgData),
  deleteOrganization: (id) => ipcRenderer.invoke('organization:delete', id),
  
  // AI features
  generateOutreachTemplate: (contactId, purpose) => 
    ipcRenderer.invoke('generate-outreach-template', contactId, purpose),
  summarizeNotes: (contactId) => ipcRenderer.invoke('summarize-notes', contactId),
  
  // Local AI models
  getAvailableLocalModels: () => ipcRenderer.invoke('get-available-local-models'),
  changeLocalModel: (modelId) => ipcRenderer.invoke('change-local-model', modelId),
  clearModelCache: () => ipcRenderer.invoke('clear-model-cache'),
  
  // Settings
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  
  // Sync
  startSync: () => ipcRenderer.invoke('start-sync'),
  getSyncStatus: () => ipcRenderer.invoke('get-sync-status'),
  
  // User profile
  getCurrentUser: () => ipcRenderer.invoke('get-current-user'),
  updateUserProfile: (profileData) => ipcRenderer.invoke('update-user-profile', profileData),
  getOnboardingStatus: () => ipcRenderer.invoke('get-onboarding-status'),
  updateOnboardingStatus: (step, completed) => 
    ipcRenderer.invoke('update-onboarding-status', step, completed),
  
  // Event listeners
  on: (channel, callback) => {
    const validChannels = [
      'sync-status-change', 
      'reminder-notification', 
      'export-complete', 
      'import-progress',
      'enrich-progress',
      'org-progress',
      'services-init-failed'
    ];
    
    if (validChannels.includes(channel)) {
      // Deliberately strip event as it includes `sender` 
      ipcRenderer.on(channel, (event, ...args) => callback(...args));
      return () => {
        ipcRenderer.removeListener(channel, callback);
      };
    }
    
    return null;
  },
  
  // Utilities
  resetDatabase: (options) => ipcRenderer.invoke('reset-database', options),
  
  // App information
  appVersion: process.env.npm_package_version || '0.1.0',
  isDev: process.env.NODE_ENV !== 'production' || process.env.ELECTRON_DEV === 'true'
});

// Additional initialization code can go here if needed 