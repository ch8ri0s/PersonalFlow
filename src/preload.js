const { contextBridge, ipcRenderer } = require('electron');

// Expose a limited set of functionality to the renderer process
contextBridge.exposeInMainWorld('electronAPI', {
  // Contact management
  saveContact: (contactData) => ipcRenderer.invoke('save-contact', contactData),
  getContacts: () => ipcRenderer.invoke('get-contacts'),
  getContactById: (id) => ipcRenderer.invoke('get-contact-by-id', id),
  deleteContact: (id) => ipcRenderer.invoke('delete-contact', id),
  getRecentContacts: (limit) => ipcRenderer.invoke('get-recent-contacts', limit),
  
  // Notes and attachments
  saveNote: (note) => ipcRenderer.invoke('save-note', note),
  getNotesByContactId: (contactId) => ipcRenderer.invoke('get-notes-by-contact-id', contactId),
  deleteNote: (id) => ipcRenderer.invoke('delete-note', id),
  
  // Attachments
  saveAttachment: (attachment) => ipcRenderer.invoke('save-attachment', attachment),
  getAttachmentsByContactId: (contactId) => ipcRenderer.invoke('get-attachments-by-contact-id', contactId),
  deleteAttachment: (id) => ipcRenderer.invoke('delete-attachment', id),
  
  // Follow-up reminders
  saveReminder: (reminder) => ipcRenderer.invoke('save-reminder', reminder),
  getRemindersByContactId: (contactId) => ipcRenderer.invoke('get-reminders-by-contact-id', contactId),
  getUpcomingReminders: () => ipcRenderer.invoke('get-upcoming-reminders'),
  getReminderById: (id) => ipcRenderer.invoke('get-reminder-by-id', id),
  deleteReminder: (id) => ipcRenderer.invoke('delete-reminder', id),
  
  // LinkedIn enrichment
  enrichContactFromLinkedIn: (contactId, linkedInUrl) => 
    ipcRenderer.invoke('enrich-contact-from-linkedin', contactId, linkedInUrl),
  
  // AI assistance
  generateOutreachTemplate: (contactId, purpose) => 
    ipcRenderer.invoke('generate-outreach-template', contactId, purpose),
  summarizeNotes: (contactId) => ipcRenderer.invoke('summarize-notes', contactId),
  
  // Sync and cloud operations
  startSync: () => ipcRenderer.invoke('start-sync'),
  getSyncStatus: () => ipcRenderer.invoke('get-sync-status'),
  configureSyncSettings: (settings) => ipcRenderer.invoke('configure-sync-settings', settings),
  
  // Subscription management
  getSubscriptionStatus: () => ipcRenderer.invoke('get-subscription-status'),
  openSubscriptionPortal: () => ipcRenderer.invoke('open-subscription-portal'),
  createCheckoutSession: () => ipcRenderer.invoke('create-checkout-session'),
  getSubscriptionPlans: () => ipcRenderer.invoke('get-subscription-plans'),
  checkFeatureAvailability: (featureName) => ipcRenderer.invoke('check-feature-availability', featureName),
  
  // User profile management
  getCurrentUser: () => ipcRenderer.invoke('get-current-user'),
  updateUserProfile: (profileData) => ipcRenderer.invoke('update-user-profile', profileData),
  getOnboardingStatus: () => ipcRenderer.invoke('get-onboarding-status'),
  updateOnboardingStatus: (step, completed) => ipcRenderer.invoke('update-onboarding-status', step, completed),
  setProfilePicture: (filePath) => ipcRenderer.invoke('set-profile-picture', filePath),
  
  // Reporting and analytics
  generateDashboard: () => ipcRenderer.invoke('generate-dashboard'),
  getContactGrowth: (options) => ipcRenderer.invoke('get-contact-growth', options),
  getActivityMetrics: (options) => ipcRenderer.invoke('get-activity-metrics', options),
  getContactSegmentation: () => ipcRenderer.invoke('get-contact-segmentation'),
  getFollowupEffectiveness: () => ipcRenderer.invoke('get-followup-effectiveness'),
  exportContacts: (options) => ipcRenderer.invoke('export-contacts', options),
  
  // Settings and user preferences
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  
  // System operations
  exportData: (options) => ipcRenderer.invoke('export-data', options),
  importData: (options) => ipcRenderer.invoke('import-data', options),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  
  // Event listeners
  onSyncStatusChange: (callback) => ipcRenderer.on('sync-status-change', callback),
  onExportComplete: (callback) => ipcRenderer.on('export-complete', callback),
  onImportComplete: (callback) => ipcRenderer.on('import-complete', callback),
  onUpdateAvailable: (callback) => ipcRenderer.on('update-available', callback),
  onReminderDue: (callback) => ipcRenderer.on('reminder-due', callback)
});

// Additional initialization code can go here if needed 