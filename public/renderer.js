// Global state
let currentView = 'dashboard';
let contacts = [];
let currentUser = null;
let subscriptionStatus = null;
let syncStatus = null;
let settings = null;

// Initialize the application
document.addEventListener('DOMContentLoaded', async () => {
  try {
    console.log('Initializing application...');
    
    // Set up navigation
    setupNavigation();
    
    // Initialize services
    await initializeApp();
    
    // Load data
    await loadDashboardData();
    
    // Set up modals
    setupModals();
    
    // Set up tabs
    setupTabs();
    
    // Set up dark mode
    setupDarkMode();
    
    // Set up filter tabs
    setupFilterTabs();
    
    console.log('Application initialized successfully');
  } catch (error) {
    console.error('Error initializing application:', error);
    showError('Failed to initialize the application. Please restart.', error.message);
  }
});

// Initialize the application services
async function initializeApp() {
  try {
    // Load user profile
    await loadUserProfile();
    
    // Load settings
    await loadSettings();
    
    // Check subscription status
    await checkSubscriptionStatus();
    
    // Check sync status
    await checkSyncStatus();
    
    // Set up event listeners
    setupEventListeners();
    
    // Start onboarding if needed
    await checkOnboarding();
  } catch (error) {
    console.error('Error during app initialization:', error);
    throw error;
  }
}

// Load user profile
async function loadUserProfile() {
  try {
    const response = await window.electronAPI.getCurrentUser();
    
    if (response.success) {
      currentUser = response.data;
      updateUserUI();
      console.log('User profile loaded:', currentUser);
    } else {
      console.error('Error loading user profile:', response.message);
    }
  } catch (error) {
    console.error('Error loading user profile:', error);
    throw error;
  }
}

// Load application settings
async function loadSettings() {
  try {
    const response = await window.electronAPI.getSettings();
    
    if (response.success) {
      settings = response.data;
      applySettings();
      console.log('Settings loaded:', settings);
    } else {
      console.error('Error loading settings:', response.message);
    }
  } catch (error) {
    console.error('Error loading settings:', error);
    throw error;
  }
}

// Check subscription status
async function checkSubscriptionStatus() {
  try {
    const response = await window.electronAPI.getSubscriptionStatus();
    
    if (response.success) {
      subscriptionStatus = response.data;
      updateSubscriptionUI();
      console.log('Subscription status:', subscriptionStatus);
    } else {
      console.error('Error checking subscription status:', response.message);
    }
  } catch (error) {
    console.error('Error checking subscription status:', error);
    throw error;
  }
}

// Check sync status
async function checkSyncStatus() {
  try {
    const response = await window.electronAPI.getSyncStatus();
    
    if (response.success) {
      syncStatus = response.data;
      updateSyncUI();
      console.log('Sync status:', syncStatus);
    } else {
      console.error('Error checking sync status:', response.message);
    }
  } catch (error) {
    console.error('Error checking sync status:', error);
    throw error;
  }
}

// Check if onboarding is needed
async function checkOnboarding() {
  try {
    const response = await window.electronAPI.getOnboardingStatus();
    
    if (response.success) {
      const onboardingStatus = response.data;
      
      if (!onboardingStatus.completed) {
        // Show onboarding if not completed
        showOnboarding(onboardingStatus.step);
      }
    } else {
      console.error('Error checking onboarding status:', response.message);
    }
  } catch (error) {
    console.error('Error checking onboarding status:', error);
    throw error;
  }
}

// Set up event listeners
function setupEventListeners() {
  // Listen for sync status changes
  window.electronAPI.onSyncStatusChange((event, data) => {
    syncStatus = data;
    updateSyncUI();
    console.log('Sync status changed:', syncStatus);
  });
  
  // Listen for export complete
  window.electronAPI.onExportComplete((event, data) => {
    showNotification('Export Complete', `Your data has been exported to: ${data.path}`);
  });
  
  // Listen for import complete
  window.electronAPI.onImportComplete((event, data) => {
    showNotification('Import Complete', `Your data has been imported successfully.`);
    loadDashboardData(); // Refresh data
  });
  
  // Listen for update available
  window.electronAPI.onUpdateAvailable((event, data) => {
    showUpdateNotification(data.version);
  });
  
  // Listen for reminder due
  window.electronAPI.onReminderDue((event, data) => {
    showReminderNotification(data);
  });
  
  // Set up sync button
  const syncButton = document.querySelector('.btn-icon[title="Sync"]');
  if (syncButton) {
    syncButton.addEventListener('click', handleSync);
  }
  
  // Contact buttons
  setupContactButtons();
  
  // Reminder buttons
  setupReminderButtons();
  
  // Listen for system color scheme changes
  if (window.matchMedia) {
    const darkModeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    
    darkModeMediaQuery.addEventListener('change', (e) => {
      // Only change if user hasn't explicitly set a preference
      if (settings && settings.darkModeUserSet !== true) {
        const darkModeOn = e.matches;
        updateDarkMode(darkModeOn);
      }
    });
  }
}

// Set up contact buttons
function setupContactButtons() {
  // New contact buttons
  const addContactButtons = document.querySelectorAll('.btn-primary');
  addContactButtons.forEach(button => {
    if (button.textContent.includes('New Contact')) {
      button.addEventListener('click', () => {
        openModal('new-contact-modal');
      });
    }
  });
  
  // Contact card clicks
  const contactCards = document.querySelectorAll('.contact-card');
  contactCards.forEach(card => {
    card.addEventListener('click', () => {
      openModal('contact-detail-modal');
    });
  });
  
  // View buttons
  const viewButtons = document.querySelectorAll('.btn-small.btn-outline');
  viewButtons.forEach(button => {
    if (button.textContent.includes('View')) {
      button.addEventListener('click', (e) => {
        e.stopPropagation(); // Prevent triggering card click
        openModal('contact-detail-modal');
      });
    }
  });
}

// Set up reminder buttons
function setupReminderButtons() {
  // New reminder buttons
  const addReminderButtons = document.querySelectorAll('.btn-primary');
  addReminderButtons.forEach(button => {
    if (button.textContent.includes('New Reminder')) {
      button.addEventListener('click', () => {
        openModal('new-reminder-modal');
      });
    }
  });
}

// Handle sync button click
async function handleSync() {
  try {
    const syncButton = document.querySelector('.btn-icon[title="Sync"]');
    syncButton.classList.add('syncing');
    
    const response = await window.electronAPI.startSync();
    
    if (response.success) {
      showNotification('Sync Started', 'Synchronization has started.');
    } else {
      showError('Sync Failed', response.message);
    }
  } catch (error) {
    console.error('Error starting sync:', error);
    showError('Sync Failed', error.message);
  } finally {
    const syncButton = document.querySelector('.btn-icon[title="Sync"]');
    syncButton.classList.remove('syncing');
  }
}

// Set up navigation
function setupNavigation() {
  const navLinks = document.querySelectorAll('.nav-link');
  
  navLinks.forEach(link => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const view = link.dataset.view;
      
      if (view) {
        showView(view);
      }
    });
  });
}

// Show a specific view
function showView(viewName) {
  // Hide all views
  const views = document.querySelectorAll('.view');
  views.forEach(view => view.classList.remove('active'));
  
  // Show the selected view
  const selectedView = document.getElementById(viewName);
  if (selectedView) {
    selectedView.classList.add('active');
    currentView = viewName;
    
    // Update navigation
    const navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach(link => {
      link.classList.remove('active');
      if (link.dataset.view === viewName) {
        link.classList.add('active');
      }
    });
    
    // Load view-specific data
    loadViewData(viewName);
  }
}

// Load data for the current view
async function loadViewData(viewName) {
  switch (viewName) {
    case 'dashboard':
      await loadDashboardData();
      break;
    case 'contacts':
      await loadContactsData();
      break;
    case 'reminders':
      await loadRemindersData();
      break;
    case 'settings':
      // Settings data is already loaded
      break;
  }
}

// Load dashboard data
async function loadDashboardData() {
  try {
    console.log('Loading dashboard data...');
    
    // Load recent contacts
    await loadRecentContacts();
    
    // Load upcoming reminders
    await loadUpcomingReminders();
    
    // Update metrics
    updateDashboardMetrics();
  } catch (error) {
    console.error('Error loading dashboard data:', error);
    showError('Loading Failed', 'Failed to load dashboard data.');
  }
}

// Set up modals
function setupModals() {
  // Close buttons for modals
  const closeButtons = document.querySelectorAll('.close-button');
  closeButtons.forEach(button => {
    button.addEventListener('click', function() {
      const modal = this.closest('.modal');
      closeModal(modal.id);
    });
  });
  
  // Close modal when clicking outside content
  const modals = document.querySelectorAll('.modal');
  modals.forEach(modal => {
    modal.addEventListener('click', function(e) {
      if (e.target === this) {
        closeModal(this.id);
      }
    });
  });
  
  // Handle form submissions
  const newContactForm = document.getElementById('new-contact-form');
  if (newContactForm) {
    newContactForm.addEventListener('submit', async function(e) {
      e.preventDefault();
      await handleContactSubmit(this);
    });
  }
  
  const newReminderForm = document.getElementById('new-reminder-form');
  if (newReminderForm) {
    newReminderForm.addEventListener('submit', async function(e) {
      e.preventDefault();
      await handleReminderSubmit(this);
    });
  }
}

// Open a modal by ID
function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.add('show');
  }
}

// Close a modal by ID
function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.remove('show');
  }
}

// Handle contact form submission
async function handleContactSubmit(form) {
  try {
    const formData = new FormData(form);
    const contactData = {
      name: formData.get('contact-name'),
      email: formData.get('contact-email'),
      phone: formData.get('contact-phone'),
      company: formData.get('contact-company'),
      jobTitle: formData.get('contact-job-title'),
      linkedIn: formData.get('contact-linkedin'),
      notes: formData.get('contact-notes')
    };
    
    console.log('Creating contact:', contactData);
    
    // Call API to create contact
    const response = await window.electronAPI.createContact(contactData);
    
    if (response.success) {
      showNotification('Contact Created', 'Contact was created successfully.');
      closeModal('new-contact-modal');
      form.reset();
      
      // Reload contacts data
      if (currentView === 'contacts') {
        await loadContactsData();
      } else if (currentView === 'dashboard') {
        await loadRecentContacts();
        updateDashboardMetrics();
      }
    } else {
      showError('Failed to Create Contact', response.message);
    }
  } catch (error) {
    console.error('Error creating contact:', error);
    showError('Contact Creation Failed', error.message);
  }
}

// Handle reminder form submission
async function handleReminderSubmit(form) {
  try {
    const formData = new FormData(form);
    
    const reminderDate = formData.get('reminder-date');
    const reminderTime = formData.get('reminder-time');
    const dueDate = new Date(`${reminderDate}T${reminderTime}`);
    
    const reminderData = {
      title: formData.get('reminder-title'),
      description: formData.get('reminder-description'),
      dueDate: dueDate.toISOString(),
      contactId: formData.get('reminder-contact') || null
    };
    
    console.log('Creating reminder:', reminderData);
    
    // Call API to create reminder
    const response = await window.electronAPI.createReminder(reminderData);
    
    if (response.success) {
      showNotification('Reminder Created', 'Reminder was created successfully.');
      closeModal('new-reminder-modal');
      form.reset();
      
      // Reload reminders data
      if (currentView === 'reminders') {
        await loadRemindersData();
      } else if (currentView === 'dashboard') {
        await loadUpcomingReminders();
        updateDashboardMetrics();
      }
    } else {
      showError('Failed to Create Reminder', response.message);
    }
  } catch (error) {
    console.error('Error creating reminder:', error);
    showError('Reminder Creation Failed', error.message);
  }
}

// Set up tabs
function setupTabs() {
  const tabButtons = document.querySelectorAll('.tab-button');
  tabButtons.forEach(button => {
    button.addEventListener('click', function() {
      const tabGroup = this.closest('.contact-tabs');
      const tabContainer = this.closest('.tab-header');
      const tabButtons = tabContainer.querySelectorAll('.tab-button');
      const tabContents = tabGroup.querySelectorAll('.tab-content');
      
      // Remove active class from all tabs
      tabButtons.forEach(btn => btn.classList.remove('active'));
      tabContents.forEach(content => content.classList.remove('active'));
      
      // Add active class to clicked tab and corresponding content
      this.classList.add('active');
      const tabId = this.getAttribute('data-tab');
      const tabContent = document.getElementById(`${tabId}-tab`);
      if (tabContent) {
        tabContent.classList.add('active');
      }
    });
  });
}

// Set up dark mode
function setupDarkMode() {
  const darkModeToggle = document.querySelector('#settings .setting-item:first-child input[type="checkbox"]');
  if (darkModeToggle) {
    darkModeToggle.addEventListener('change', function() {
      const darkModeOn = this.checked;
      updateDarkMode(darkModeOn, true); // true means user explicitly set it
    });
    
    // Initialize dark mode based on settings or system preference
    initializeDarkMode(darkModeToggle);
  }
}

// Initialize dark mode based on settings or system preference
function initializeDarkMode(darkModeToggle) {
  // First check if we have a saved setting
  if (settings && settings.darkMode !== undefined) {
    darkModeToggle.checked = settings.darkMode;
    updateDarkMode(settings.darkMode);
  } 
  // If no saved setting, check system preference
  else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    darkModeToggle.checked = true;
    updateDarkMode(true);
  }
  // Default to light mode
  else {
    darkModeToggle.checked = false;
    updateDarkMode(false);
  }
}

// Update dark mode
function updateDarkMode(darkModeOn, userSet = false) {
  if (darkModeOn) {
    document.body.classList.add('dark-mode');
  } else {
    document.body.classList.remove('dark-mode');
  }
  
  // Save the setting
  if (window.electronAPI) {
    // Use the API to save the setting
    window.electronAPI.updateSetting('darkMode', darkModeOn);
    
    // If user explicitly set it, save that info too
    if (userSet) {
      window.electronAPI.updateSetting('darkModeUserSet', true);
    }
    
    // Update local settings object
    if (!settings) settings = {};
    settings.darkMode = darkModeOn;
    if (userSet) settings.darkModeUserSet = true;
  } else {
    // Fallback to localStorage if electronAPI is not available
    localStorage.setItem('darkMode', darkModeOn ? 'true' : 'false');
    if (userSet) localStorage.setItem('darkModeUserSet', 'true');
  }
  
  // Update the toggle in settings if it exists and doesn't match current state
  const darkModeToggle = document.querySelector('#settings .setting-item:first-child input[type="checkbox"]');
  if (darkModeToggle && darkModeToggle.checked !== darkModeOn) {
    darkModeToggle.checked = darkModeOn;
  }
}

// Set up filter tabs
function setupFilterTabs() {
  const filterTabs = document.querySelectorAll('.filter-tabs .tab');
  filterTabs.forEach(tab => {
    tab.addEventListener('click', function() {
      // Remove active class from all tabs
      const tabs = this.closest('.filter-tabs').querySelectorAll('.tab');
      tabs.forEach(t => t.classList.remove('active'));
      
      // Add active class to clicked tab
      this.classList.add('active');
      
      // Filter reminders
      const filter = this.textContent.trim().toLowerCase();
      filterReminders(filter);
    });
  });
}

// Filter reminders
function filterReminders(filterType) {
  const reminderItems = document.querySelectorAll('.reminders-list .reminder-item');
  
  reminderItems.forEach(item => {
    item.style.display = 'block';
    
    if (filterType === 'all') {
      // Show all reminders
      return;
    }
    
    if (filterType === 'completed' && !item.classList.contains('completed')) {
      item.style.display = 'none';
      return;
    }
    
    if (filterType === 'upcoming' && (item.classList.contains('completed') || item.classList.contains('overdue'))) {
      item.style.display = 'none';
      return;
    }
    
    if (filterType === 'overdue' && !item.classList.contains('overdue')) {
      item.style.display = 'none';
      return;
    }
  });
}

// Apply settings to UI
function applySettings() {
  if (!settings) return;
  
  // Apply dark mode if set
  if (settings.darkMode !== undefined) {
    updateDarkMode(settings.darkMode);
  }
  
  // Apply other settings
  // Cloud sync setting
  const cloudSyncToggle = document.querySelector('#settings .settings-group:nth-child(2) .setting-item:first-child input[type="checkbox"]');
  if (cloudSyncToggle && settings.cloudSync !== undefined) {
    cloudSyncToggle.checked = settings.cloudSync;
  }
  
  // Background sync setting
  const bgSyncToggle = document.querySelector('#settings .settings-group:nth-child(2) .setting-item:nth-child(2) input[type="checkbox"]');
  if (bgSyncToggle && settings.backgroundSync !== undefined) {
    bgSyncToggle.checked = settings.backgroundSync;
  }
  
  // Sync frequency
  const syncFrequency = document.querySelector('#sync-frequency');
  if (syncFrequency && settings.syncFrequency) {
    syncFrequency.value = settings.syncFrequency;
  }
  
  // AI Features
  const aiToggle = document.querySelector('#settings .settings-group:nth-child(3) .setting-item:first-child input[type="checkbox"]');
  if (aiToggle && settings.useAI !== undefined) {
    aiToggle.checked = settings.useAI;
  }
  
  // AI Model
  const aiModel = document.querySelector('#ai-model');
  if (aiModel && settings.aiModel) {
    aiModel.value = settings.aiModel;
  }
  
  // API Key (just check if it exists, don't show the actual key)
  const apiKey = document.querySelector('#api-key');
  if (apiKey && settings.apiKey) {
    apiKey.value = 'sk-*******************';
  }
  
  // Encrypt Database
  const encryptDbToggle = document.querySelector('#settings .settings-group:nth-child(4) .setting-item:first-child input[type="checkbox"]');
  if (encryptDbToggle && settings.encryptDatabase !== undefined) {
    encryptDbToggle.checked = settings.encryptDatabase;
  }
  
  // Biometric Authentication
  const biometricToggle = document.querySelector('#settings .settings-group:nth-child(4) .setting-item:nth-child(2) input[type="checkbox"]');
  if (biometricToggle && settings.biometricAuth !== undefined) {
    biometricToggle.checked = settings.biometricAuth;
  }
}

// Update user UI
function updateUserUI() {
  if (!currentUser) return;
  
  // Update user profile elements
  // ...
}

// Update subscription UI
function updateSubscriptionUI() {
  if (!subscriptionStatus) return;
  
  // Update subscription elements
  // ...
}

// Update sync UI
function updateSyncUI() {
  if (!syncStatus) return;
  
  // Update sync status elements
  // ...
}

// Show notification
function showNotification(title, message) {
  // Browser notification if supported
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body: message });
  }
  
  // Also show in-app notification
  // Create a notification element
  const notification = document.createElement('div');
  notification.className = 'app-notification';
  notification.innerHTML = `
    <div class="notification-title">${title}</div>
    <div class="notification-message">${message}</div>
    <button class="notification-close">&times;</button>
  `;
  
  // Add to document
  document.body.appendChild(notification);
  
  // Add event listener to close button
  notification.querySelector('.notification-close').addEventListener('click', () => {
    notification.classList.add('notification-hide');
    setTimeout(() => notification.remove(), 300);
  });
  
  // Auto-hide after 5 seconds
  setTimeout(() => {
    notification.classList.add('notification-hide');
    setTimeout(() => notification.remove(), 300);
  }, 5000);
}

// Show error
function showError(title, message) {
  console.error(`${title}: ${message}`);
  
  // Show error notification
  // Create an error notification element
  const notification = document.createElement('div');
  notification.className = 'app-notification notification-error';
  notification.innerHTML = `
    <div class="notification-title">${title}</div>
    <div class="notification-message">${message}</div>
    <button class="notification-close">&times;</button>
  `;
  
  // Add to document
  document.body.appendChild(notification);
  
  // Add event listener to close button
  notification.querySelector('.notification-close').addEventListener('click', () => {
    notification.classList.add('notification-hide');
    setTimeout(() => notification.remove(), 300);
  });
  
  // Auto-hide after 8 seconds (longer for errors)
  setTimeout(() => {
    notification.classList.add('notification-hide');
    setTimeout(() => notification.remove(), 300);
  }, 8000);
}

// Update dashboard metrics
function updateDashboardMetrics() {
  // Update metrics based on loaded data
  // ...
}

// Load recent contacts
async function loadRecentContacts() {
  try {
    if (window.electronAPI) {
      const response = await window.electronAPI.getRecentContacts();
      
      if (response.success) {
        // Update recent contacts UI
        // ...
      } else {
        console.error('Error loading recent contacts:', response.message);
      }
    }
  } catch (error) {
    console.error('Error loading recent contacts:', error);
    throw error;
  }
}

// Load upcoming reminders
async function loadUpcomingReminders() {
  try {
    if (window.electronAPI) {
      const response = await window.electronAPI.getUpcomingReminders();
      
      if (response.success) {
        // Update upcoming reminders UI
        // ...
      } else {
        console.error('Error loading upcoming reminders:', response.message);
      }
    }
  } catch (error) {
    console.error('Error loading upcoming reminders:', error);
    throw error;
  }
}

// Load contacts data
async function loadContactsData() {
  try {
    console.log('Loading contacts data...');
    
    if (window.electronAPI) {
      const response = await window.electronAPI.getAllContacts();
      
      if (response.success) {
        contacts = response.data;
        renderContacts(contacts);
      } else {
        console.error('Error loading contacts:', response.message);
        showError('Loading Failed', 'Failed to load contacts.');
      }
    }
  } catch (error) {
    console.error('Error loading contacts data:', error);
    showError('Loading Failed', 'Failed to load contacts data.');
  }
}

// Render contacts
function renderContacts(contactsData) {
  const contactsGrid = document.querySelector('.contacts-grid');
  
  if (!contactsGrid || !contactsData) return;
  
  // Clear existing content
  contactsGrid.innerHTML = '';
  
  if (contactsData.length === 0) {
    contactsGrid.innerHTML = '<div class="empty-state">No contacts yet</div>';
    return;
  }
  
  // Render each contact
  contactsData.forEach(contact => {
    const contactCard = createContactCard(contact);
    contactsGrid.appendChild(contactCard);
  });
  
  // Re-attach event listeners
  setupContactButtons();
}

// Create contact card
function createContactCard(contact) {
  // Create card element from contact data
  // ...
}

// Load reminders data
async function loadRemindersData() {
  try {
    console.log('Loading reminders data...');
    
    if (window.electronAPI) {
      const response = await window.electronAPI.getAllReminders();
      
      if (response.success) {
        const reminders = response.data;
        renderReminders(reminders);
      } else {
        console.error('Error loading reminders:', response.message);
        showError('Loading Failed', 'Failed to load reminders.');
      }
    }
  } catch (error) {
    console.error('Error loading reminders data:', error);
    showError('Loading Failed', 'Failed to load reminders data.');
  }
}

// Render reminders
function renderReminders(remindersData) {
  const remindersList = document.querySelector('.reminders-list');
  
  if (!remindersList || !remindersData) return;
  
  // Clear existing content
  remindersList.innerHTML = '';
  
  if (remindersData.length === 0) {
    remindersList.innerHTML = '<div class="empty-state">No reminders yet</div>';
    return;
  }
  
  // Render each reminder
  remindersData.forEach(reminder => {
    const reminderItem = createReminderItem(reminder);
    remindersList.appendChild(reminderItem);
  });
}

// Create reminder item
function createReminderItem(reminder) {
  // Create reminder element from reminder data
  // ...
}

// Show onboarding
function showOnboarding(step) {
  // Show onboarding flow based on current step
  // ...
}

// Show update notification
function showUpdateNotification(version) {
  // Show notification about app update
  // ...
}

// Show reminder notification
function showReminderNotification(reminder) {
  // Show notification for due reminder
  // ...
}

// ... more functions will be implemented later ... 