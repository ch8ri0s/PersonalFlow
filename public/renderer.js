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
  const syncButton = document.getElementById('syncButton');
  if (syncButton) {
    syncButton.addEventListener('click', handleSync);
  }
}

// Handle sync button click
async function handleSync() {
  try {
    const syncButton = document.getElementById('syncButton');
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
    const syncButton = document.getElementById('syncButton');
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
      await loadSettingsData();
      break;
    // Add more cases for other views
  }
}

// Load dashboard data
async function loadDashboardData() {
  try {
    // Get contacts count
    const contactsResponse = await window.electronAPI.getContacts();
    if (contactsResponse.success) {
      contacts = contactsResponse.data;
      updateDashboardMetrics();
    }
    
    // Get upcoming reminders
    const remindersResponse = await window.electronAPI.getUpcomingReminders();
    if (remindersResponse.success) {
      updateUpcomingReminders(remindersResponse.data);
    }
    
    // Get recent contacts
    updateRecentContacts();
  } catch (error) {
    console.error('Error loading dashboard data:', error);
    showError('Error', 'Failed to load dashboard data.');
  }
}

// Update dashboard metrics
function updateDashboardMetrics() {
  // Update total contacts count
  const totalContactsElement = document.getElementById('totalContacts');
  if (totalContactsElement) {
    totalContactsElement.textContent = contacts.length;
  }
  
  // More metrics updates can be added here
}

// Update recent contacts list
function updateRecentContacts() {
  const recentContactsList = document.getElementById('recentContactsList');
  if (!recentContactsList) return;
  
  // Clear current list
  recentContactsList.innerHTML = '';
  
  // Sort contacts by created date (descending)
  const sortedContacts = [...contacts].sort((a, b) => {
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });
  
  // Take the first 5
  const recentContacts = sortedContacts.slice(0, 5);
  
  if (recentContacts.length === 0) {
    recentContactsList.innerHTML = '<li class="empty-state">No contacts yet</li>';
    return;
  }
  
  // Add to list
  recentContacts.forEach(contact => {
    const li = document.createElement('li');
    li.className = 'contact-item';
    li.innerHTML = `
      <div class="contact-name">${contact.firstName} ${contact.lastName}</div>
      <div class="contact-details">${contact.company || ''}</div>
    `;
    li.addEventListener('click', () => showContactDetails(contact.id));
    recentContactsList.appendChild(li);
  });
}

// Update upcoming reminders
function updateUpcomingReminders(reminders) {
  const remindersList = document.getElementById('upcomingRemindersList');
  if (!remindersList) return;
  
  // Clear current list
  remindersList.innerHTML = '';
  
  if (!reminders || reminders.length === 0) {
    remindersList.innerHTML = '<li class="empty-state">No reminders</li>';
    return;
  }
  
  // Add to list
  reminders.forEach(reminder => {
    const li = document.createElement('li');
    li.className = 'reminder-item';
    
    // Find contact name
    const contact = contacts.find(c => c.id === reminder.contactId);
    const contactName = contact ? `${contact.firstName} ${contact.lastName}` : 'Unknown Contact';
    
    // Format date
    const dueDate = new Date(reminder.dueDate);
    const formattedDate = dueDate.toLocaleDateString();
    
    li.innerHTML = `
      <div class="reminder-title">${reminder.title}</div>
      <div class="reminder-details">
        <span class="reminder-contact">${contactName}</span>
        <span class="reminder-date">${formattedDate}</span>
      </div>
    `;
    remindersList.appendChild(li);
  });
}

// Load contacts data
async function loadContactsData() {
  try {
    const response = await window.electronAPI.getContacts();
    
    if (response.success) {
      contacts = response.data;
      updateContactsGrid();
    } else {
      console.error('Error loading contacts:', response.message);
      showError('Error', 'Failed to load contacts.');
    }
  } catch (error) {
    console.error('Error loading contacts:', error);
    showError('Error', 'Failed to load contacts.');
  }
}

// Update contacts grid
function updateContactsGrid() {
  const contactsGrid = document.getElementById('contactsGrid');
  if (!contactsGrid) return;
  
  // Clear current grid
  contactsGrid.innerHTML = '';
  
  if (contacts.length === 0) {
    contactsGrid.innerHTML = '<div class="empty-state">No contacts yet</div>';
    return;
  }
  
  // Add contacts to grid
  contacts.forEach(contact => {
    const contactCard = document.createElement('div');
    contactCard.className = 'contact-card';
    contactCard.innerHTML = `
      <div class="contact-card-header">
        <div class="contact-avatar">${getInitials(contact.firstName, contact.lastName)}</div>
        <div class="contact-name">${contact.firstName} ${contact.lastName}</div>
      </div>
      <div class="contact-card-body">
        ${contact.jobTitle ? `<div class="contact-job-title">${contact.jobTitle}</div>` : ''}
        ${contact.company ? `<div class="contact-company">${contact.company}</div>` : ''}
        ${contact.email ? `<div class="contact-email">${contact.email}</div>` : ''}
        ${contact.phone ? `<div class="contact-phone">${contact.phone}</div>` : ''}
      </div>
      <div class="contact-card-footer">
        <button class="btn btn-small view-contact" data-id="${contact.id}">View</button>
        <button class="btn btn-small btn-outline edit-contact" data-id="${contact.id}">Edit</button>
      </div>
    `;
    
    // Add event listeners
    contactCard.querySelector('.view-contact').addEventListener('click', () => {
      showContactDetails(contact.id);
    });
    
    contactCard.querySelector('.edit-contact').addEventListener('click', () => {
      showContactEdit(contact.id);
    });
    
    contactsGrid.appendChild(contactCard);
  });
}

// Show contact details
function showContactDetails(contactId) {
  // Implementation will be added later
  console.log('Show contact details:', contactId);
}

// Show contact edit
function showContactEdit(contactId) {
  // Implementation will be added later
  console.log('Edit contact:', contactId);
}

// Load reminders data
async function loadRemindersData() {
  try {
    const response = await window.electronAPI.getUpcomingReminders();
    
    if (response.success) {
      updateRemindersView(response.data);
    } else {
      console.error('Error loading reminders:', response.message);
      showError('Error', 'Failed to load reminders.');
    }
  } catch (error) {
    console.error('Error loading reminders:', error);
    showError('Error', 'Failed to load reminders.');
  }
}

// Update reminders view
function updateRemindersView(reminders) {
  // Implementation will be added later
  console.log('Update reminders view:', reminders);
}

// Load settings data
async function loadSettingsData() {
  try {
    const settingsResponse = await window.electronAPI.getSettings();
    
    if (settingsResponse.success) {
      settings = settingsResponse.data;
      populateSettingsForm();
    } else {
      console.error('Error loading settings:', settingsResponse.message);
      showError('Error', 'Failed to load settings.');
    }
    
    // Also load subscription plans if on settings page
    const plansResponse = await window.electronAPI.getSubscriptionPlans();
    
    if (plansResponse.success) {
      updateSubscriptionPlans(plansResponse.data);
    }
  } catch (error) {
    console.error('Error loading settings data:', error);
    showError('Error', 'Failed to load settings data.');
  }
}

// Populate settings form
function populateSettingsForm() {
  // Implementation will be added later
  console.log('Populate settings form:', settings);
}

// Update subscription plans display
function updateSubscriptionPlans(plans) {
  // Implementation will be added later
  console.log('Update subscription plans:', plans);
}

// Update user UI elements
function updateUserUI() {
  // Implementation will be added later
  console.log('Update user UI:', currentUser);
}

// Apply settings to UI
function applySettings() {
  // Implementation will be added later
  console.log('Apply settings to UI:', settings);
}

// Update subscription UI
function updateSubscriptionUI() {
  // Implementation will be added later
  console.log('Update subscription UI:', subscriptionStatus);
}

// Update sync UI
function updateSyncUI() {
  const syncButton = document.getElementById('syncButton');
  
  if (syncButton) {
    // Update sync button state based on sync status
    if (syncStatus && syncStatus.syncing) {
      syncButton.classList.add('syncing');
    } else {
      syncButton.classList.remove('syncing');
    }
    
    // Update tooltip with last sync time
    if (syncStatus && syncStatus.lastSync) {
      const lastSyncDate = new Date(syncStatus.lastSync);
      syncButton.title = `Last synced: ${lastSyncDate.toLocaleString()}`;
    } else {
      syncButton.title = 'Sync';
    }
  }
}

// Show onboarding wizard
function showOnboarding(step) {
  // Implementation will be added later
  console.log('Show onboarding at step:', step);
}

// Show notification
function showNotification(title, message) {
  // Simple implementation for now
  console.log('NOTIFICATION:', title, message);
  
  // Create notification element
  const notification = document.createElement('div');
  notification.className = 'notification';
  notification.innerHTML = `
    <div class="notification-title">${title}</div>
    <div class="notification-message">${message}</div>
  `;
  
  // Add to document
  document.body.appendChild(notification);
  
  // Remove after timeout
  setTimeout(() => {
    notification.classList.add('notification-hide');
    setTimeout(() => {
      notification.remove();
    }, 300);
  }, 5000);
}

// Show error notification
function showError(title, message) {
  console.error(title, message);
  
  // Create error notification element
  const notification = document.createElement('div');
  notification.className = 'notification notification-error';
  notification.innerHTML = `
    <div class="notification-title">${title}</div>
    <div class="notification-message">${message}</div>
  `;
  
  // Add to document
  document.body.appendChild(notification);
  
  // Remove after timeout
  setTimeout(() => {
    notification.classList.add('notification-hide');
    setTimeout(() => {
      notification.remove();
    }, 300);
  }, 8000);
}

// Show update notification
function showUpdateNotification(version) {
  // Implementation will be added later
  console.log('Show update notification for version:', version);
}

// Show reminder notification
function showReminderNotification(reminder) {
  // Implementation will be added later
  console.log('Show reminder notification:', reminder);
}

// Helper function to get initials from name
function getInitials(firstName, lastName) {
  const firstInitial = firstName ? firstName.charAt(0) : '';
  const lastInitial = lastName ? lastName.charAt(0) : '';
  return (firstInitial + lastInitial).toUpperCase();
}

// ... more functions will be implemented later ... 