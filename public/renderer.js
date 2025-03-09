// Global state
let currentView = 'dashboard';
let contacts = [];
let organizations = [];
let reminders = []; // Add global reminders array
let currentUser = null;
let subscriptionStatus = null;
let syncStatus = null;
let settings = null;
let currentEntityType = 'contact'; // 'contact' or 'organization'
let isDarkMode = false; // Track dark mode state

// Initialize the application
document.addEventListener('DOMContentLoaded', async () => {
  try {
    console.log('Initializing application...');
    
    // First check for system or stored dark mode preference and apply immediately
    checkAndApplyDarkMode();
    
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
    
    // Set up dark mode toggle
    setupDarkMode();
    
    // Set up filter tabs
    setupFilterTabs();
    
    // Set up entity type toggle
    setupEntityTypeToggle();
    
    // Set up new entity button
    setupNewEntityButton();
    
    console.log('Application initialized successfully');
  } catch (error) {
    console.error('Error initializing application:', error);
    showError('Failed to initialize the application. Please restart.', error.message);
  }
});

// Check and apply dark mode immediately on page load
function checkAndApplyDarkMode() {
  // Check if user has explicitly set a preference
  const userSetPref = localStorage.getItem('darkModeUserSet') === 'true';
  
  // First check localStorage (fallback for when electronAPI isn't available)
  const storedDarkMode = localStorage.getItem('darkMode');
  
  // If the user has set a preference, use it
  if (userSetPref) {
    if (storedDarkMode === 'true' || storedDarkMode === true) {
      applyDarkMode(true);
      return;
    } else if (storedDarkMode === 'false' || storedDarkMode === false) {
      applyDarkMode(false);
      return;
    }
  }
  
  // If no stored preference or not set by user, check system preference
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    applyDarkMode(true);
    console.log('Applied dark mode based on system preference');
  } else {
    applyDarkMode(false);
    console.log('Applied light mode based on system preference');
  }
}

// Simple function to just apply dark mode without saving settings
function applyDarkMode(enable) {
  if (enable) {
    document.body.classList.add('dark-mode');
    document.body.classList.remove('light-mode');
    isDarkMode = true;
    
    // Update the moon icon to sun if it exists
    const quickToggleIcon = document.querySelector('#quickDarkModeToggle i');
    if (quickToggleIcon) {
      quickToggleIcon.classList.remove('fa-moon');
      quickToggleIcon.classList.add('fa-sun');
    }
  } else {
    document.body.classList.remove('dark-mode');
    document.body.classList.add('light-mode');
    isDarkMode = false;
    
    // Update the sun icon to moon if it exists
    const quickToggleIcon = document.querySelector('#quickDarkModeToggle i');
    if (quickToggleIcon) {
      quickToggleIcon.classList.remove('fa-sun');
      quickToggleIcon.classList.add('fa-moon');
    }
  }
}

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
  
  // Organization buttons
  setupOrganizationButtons();
  
  // Reminder buttons
  setupReminderButtons();
  
  // Listen for system color scheme changes
  if (window.matchMedia) {
    const darkModeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    
    darkModeMediaQuery.addEventListener('change', (e) => {
      // Only change if user hasn't explicitly set a preference
      if (!localStorage.getItem('darkModeUserSet')) {
        updateDarkMode(e.matches);
      }
    });
  }
}

// Set up entity type toggle
function setupEntityTypeToggle() {
  const toggleButtons = document.querySelectorAll('.entity-type-toggle-btn');
  const contactForm = document.getElementById('new-contact-form');
  const organizationForm = document.getElementById('new-organization-form');
  
  toggleButtons.forEach(button => {
    button.addEventListener('click', function() {
      const entityType = this.getAttribute('data-type');
      
      // Update the UI
      toggleButtons.forEach(btn => btn.classList.remove('active'));
      this.classList.add('active');
      
      // Show the appropriate form
      if (entityType === 'contact') {
        contactForm.style.display = 'block';
        organizationForm.style.display = 'none';
        currentEntityType = 'contact';
        
        // Update modal title
        const modalTitle = this.closest('.modal-content').querySelector('.modal-header h3');
        if (modalTitle) modalTitle.textContent = 'New Contact';
      } else {
        contactForm.style.display = 'none';
        organizationForm.style.display = 'block';
        currentEntityType = 'organization';
        
        // Update modal title
        const modalTitle = this.closest('.modal-content').querySelector('.modal-header h3');
        if (modalTitle) modalTitle.textContent = 'New Organization';
      }
    });
  });
}

// Set up new entity button in the header
function setupNewEntityButton() {
  const newEntityButton = document.getElementById('newEntityButton');
  if (newEntityButton) {
    newEntityButton.addEventListener('click', function() {
      // Check which view is active to determine what to create
      if (currentView === 'organizations') {
        openNewEntityModal('organization');
      } else {
        openNewEntityModal('contact');
      }
    });
    
    // Update button text based on current view
    document.querySelectorAll('.nav-link').forEach(link => {
      link.addEventListener('click', function() {
        const view = this.getAttribute('data-view');
        if (view === 'organizations') {
          newEntityButton.innerHTML = '<i class="fas fa-plus"></i> New Organization';
        } else {
          newEntityButton.innerHTML = '<i class="fas fa-plus"></i> New Contact';
        }
      });
    });
  }
}

// Open the new entity modal with the correct type selected
function openNewEntityModal(entityType) {
  const modal = document.getElementById('new-contact-modal');
  const contactForm = document.getElementById('new-contact-form');
  const organizationForm = document.getElementById('new-organization-form');
  const toggleButtons = modal.querySelectorAll('.entity-type-toggle-btn');
  
  // Set the correct entity type
  toggleButtons.forEach(btn => {
    if (btn.getAttribute('data-type') === entityType) {
      btn.click(); // Simulate click to trigger the handler
    }
  });
  
  // Reset forms
  contactForm.reset();
  organizationForm.reset();
  
  // Show the modal
  openModal('new-contact-modal');
}

// Set up contact buttons
function setupContactButtons() {
  // New contact buttons in contact view
  const addContactButtons = document.querySelectorAll('.btn-primary');
  addContactButtons.forEach(button => {
    if (button.textContent.includes('New Contact') && button.closest('#contacts')) {
      button.addEventListener('click', () => {
        openNewEntityModal('contact');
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
  const viewButtons = document.querySelectorAll('.contact-card .btn-small.btn-outline');
  viewButtons.forEach(button => {
    if (button.textContent.includes('View')) {
      button.addEventListener('click', (e) => {
        e.stopPropagation(); // Prevent triggering card click
        openModal('contact-detail-modal');
      });
    }
  });
}

// Set up organization buttons
function setupOrganizationButtons() {
  // New organization buttons in organization view
  const addOrgButtons = document.querySelectorAll('.btn-primary');
  addOrgButtons.forEach(button => {
    if (button.textContent.includes('New Organization') && button.closest('#organizations')) {
      button.addEventListener('click', () => {
        openNewEntityModal('organization');
      });
    }
  });
  
  // Organization card clicks
  const orgCards = document.querySelectorAll('.organization-card');
  orgCards.forEach(card => {
    card.addEventListener('click', () => {
      openModal('organization-detail-modal');
    });
  });
  
  // View buttons
  const viewButtons = document.querySelectorAll('.organization-card .btn-small.btn-outline');
  viewButtons.forEach(button => {
    if (button.textContent.includes('View')) {
      button.addEventListener('click', (e) => {
        e.stopPropagation(); // Prevent triggering card click
        openModal('organization-detail-modal');
      });
    }
  });
  
  // Contact buttons in organization cards
  const contactButtons = document.querySelectorAll('.organization-card .btn-small.btn-primary');
  contactButtons.forEach(button => {
    if (button.textContent.includes('Contacts')) {
      button.addEventListener('click', (e) => {
        e.stopPropagation(); // Prevent triggering card click
        openModal('organization-detail-modal');
        
        // Switch to contacts tab
        const contactsTab = document.querySelector('#organization-detail-modal .tab-button[data-tab="org-contacts"]');
        if (contactsTab) contactsTab.click();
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
    case 'organizations':
      await loadOrganizationsData();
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
  // Define variables outside try block to ensure they're available in finally
  const submitBtn = form.querySelector('button[type="submit"]');
  // Use a safer approach for originalBtnText
  const originalBtnText = submitBtn ? (submitBtn.innerHTML || 'Save') : 'Save'; 
  console.log('Form submission starting. Button:', submitBtn, 'Original text:', originalBtnText);
  
  try {
    // Show loading state
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
    }
    
    // Different handling based on entity type
    if (currentEntityType === 'contact') {
      const formData = new FormData(form);
      
      // Debug logging for form data
      console.log('Form Data Contents:');
      for (const [key, value] of formData.entries()) {
        console.log(`  ${key}: ${value}`);
      }
      
      // Prepare contact data with the correct format for the backend
      const contactData = {
        id: formData.get('contact-id') || null, // Changed to use formData instead of dataset
        full_name: formData.get('contact-name'),
        email: formData.get('contact-email') || null,
        phone: formData.get('contact-phone') || null,
        company: formData.get('contact-organization') || null,
        job_title: formData.get('contact-job-title') || null,
        linkedin_url: formData.get('contact-linkedin') || null,
        profile_image_path: null, // Add missing field
        notes: formData.get('contact-notes') || null
      };
      
      console.log('Saving contact:', contactData);
      
      // Check if backend API is available
      if (window.electronAPI && typeof window.electronAPI.saveContact === 'function') {
        try {
          const savedContact = await window.electronAPI.saveContact(contactData);
          console.log('Contact saved:', savedContact);
          
          showNotification('Success', contactData.id ? 'Contact updated successfully.' : 'Contact created successfully.');
          closeModal('new-contact-modal');
          form.reset();
          
          // Reload contacts data
          if (currentView === 'contacts') {
            await loadContactsData();
          } else if (currentView === 'dashboard') {
            await loadDashboardData();
          }
        } catch (error) {
          console.error('Error saving contact:', error);
          showError('Save Failed', 'Failed to save contact. ' + error.message);
        }
      } else {
        // Browser mode - simulate success
        console.log('Browser mode - simulating contact save');
        
        // Generate a random ID for new contacts
        if (!contactData.id) {
          contactData.id = 'temp_' + Math.random().toString(36).substring(2, 15);
          contactData.created_at = new Date().toISOString();
        }
        contactData.updated_at = new Date().toISOString();
        
        // Add to local contacts array
        const existingIndex = contacts.findIndex(c => c.id === contactData.id);
        if (existingIndex >= 0) {
          contacts[existingIndex] = contactData;
        } else {
          contacts.unshift(contactData);
        }
        
        // Show success notification
        showNotification('Success', contactData.id ? 'Contact updated successfully.' : 'Contact created successfully.');
        closeModal('new-contact-modal');
        form.reset();
        
        // Re-render contacts if on contacts view
        if (currentView === 'contacts') {
          renderContacts(contacts);
        } else if (currentView === 'dashboard') {
          await loadDashboardData();
        }
      }
    } else if (currentEntityType === 'organization') {
      const formData = new FormData(form);
      
      // Prepare organization data
      const organizationData = {
        id: form.dataset.organizationId || null, // For updates
        name: formData.get('organization-name'),
        industry: formData.get('organization-industry') || null,
        website: formData.get('organization-website') || null,
        location: formData.get('organization-location') || null,
        size: formData.get('organization-size') || null,
        linkedin_url: formData.get('organization-linkedin') || null,
        notes: formData.get('organization-notes') || null
      };
      
      console.log('Saving organization:', organizationData);
      
      // Check if backend API is available
      if (window.electronAPI && typeof window.electronAPI.saveOrganization === 'function') {
        try {
          const savedOrg = await window.electronAPI.saveOrganization(organizationData);
          console.log('Organization saved:', savedOrg);
          
          showNotification('Success', organizationData.id ? 'Organization updated successfully.' : 'Organization created successfully.');
          closeModal('new-contact-modal');
          form.reset();
          
          // Reload organizations data if on organizations view
          if (currentView === 'organizations') {
            await loadOrganizationsData();
          }
        } catch (error) {
          console.error('Error saving organization:', error);
          showError('Save Failed', 'Failed to save organization. ' + error.message);
        }
      } else {
        // Browser mode - simulate success
        console.log('Browser mode - simulating organization save');
        
        // Generate a random ID for new organizations
        if (!organizationData.id) {
          organizationData.id = 'temp_' + Math.random().toString(36).substring(2, 15);
          organizationData.created_at = new Date().toISOString();
        }
        organizationData.updated_at = new Date().toISOString();
        
        // Add to local organizations array
        const existingIndex = organizations.findIndex(o => o.id === organizationData.id);
        if (existingIndex >= 0) {
          organizations[existingIndex] = organizationData;
        } else {
          organizations.unshift(organizationData);
        }
        
        // Show success notification
        showNotification('Success', organizationData.id ? 'Organization updated successfully.' : 'Organization created successfully.');
        closeModal('new-contact-modal');
        form.reset();
        
        // Re-render organizations if on organizations view
        if (currentView === 'organizations') {
          renderOrganizations(organizations);
        }
      }
    }
  } catch (error) {
    console.error('Error handling form submission:', error);
    showError('Submission Error', 'There was an error processing your submission.');
  } finally {
    // Restore button state
    if (submitBtn) {
      // Create a local copy of the button text to be ultra-safe
      const textToRestore = typeof originalBtnText !== 'undefined' ? originalBtnText : 'Save';
      console.log('Restoring button state with text:', textToRestore);
      
      submitBtn.disabled = false;
      submitBtn.innerHTML = textToRestore;
    }
  }
}

// Handle reminder form submission
async function handleReminderSubmit(form) {
  // Define variables outside try block to ensure they're available in finally
  const submitBtn = form.querySelector('button[type="submit"]');
  // Use a safer approach for originalBtnText
  const originalBtnText = submitBtn ? (submitBtn.innerHTML || 'Save') : 'Save';
  console.log('Reminder form submission starting. Button:', submitBtn, 'Original text:', originalBtnText);
  
  try {
    // Show loading state
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
    }
    
    const formData = new FormData(form);
    
    // Combine date and time into a single datetime
    const reminderDate = formData.get('reminder-date');
    const reminderTime = formData.get('reminder-time');
    const dueDate = new Date(`${reminderDate}T${reminderTime}`);
    
    // Determine which entity this reminder is associated with
    const contactId = formData.get('reminder-contact') || null;
    const organizationId = formData.get('reminder-organization') || null;
    
    // Prepare reminder data
    const reminderData = {
      id: form.dataset.reminderId || null, // For updates
      title: formData.get('reminder-title'),
      description: formData.get('reminder-description') || null,
      due_date: dueDate.toISOString(),
      contact_id: contactId,
      organization_id: organizationId,
      status: 'pending'
    };
    
    console.log('Saving reminder:', reminderData);
    
    if (window.electronAPI && typeof window.electronAPI.saveReminder === 'function') {
      try {
        const savedReminder = await window.electronAPI.saveReminder(reminderData);
        console.log('Reminder saved:', savedReminder);
        
        showNotification('Success', reminderData.id ? 'Reminder updated successfully.' : 'Reminder created successfully.');
        closeModal('new-reminder-modal');
        form.reset();
        
        // Reload reminders data
        if (currentView === 'reminders') {
          await loadRemindersData();
        } else if (currentView === 'dashboard') {
          await loadDashboardData();
        }
        
        // If opened from a contact detail, refresh the contact's reminders
        const contactDetailModal = document.getElementById('contact-detail-modal');
        if (contactDetailModal && contactDetailModal.classList.contains('show') && contactId) {
          loadContactReminders(contactId);
        }
        
        // If opened from an organization detail, refresh the organization's reminders
        const orgDetailModal = document.getElementById('organization-detail-modal');
        if (orgDetailModal && orgDetailModal.classList.contains('show') && organizationId) {
          loadOrganizationReminders(organizationId);
        }
      } catch (error) {
        console.error('Error saving reminder:', error);
        showError('Save Failed', 'Failed to save reminder. ' + error.message);
      }
    } else {
      // Browser mode - simulate success
      console.log('Browser mode - simulating reminder save');
      
      // Generate a random ID for new reminders
      if (!reminderData.id) {
        reminderData.id = 'temp_' + Math.random().toString(36).substring(2, 15);
        reminderData.created_at = new Date().toISOString();
      }
      reminderData.updated_at = new Date().toISOString();
      
      // Show success notification
      showNotification('Success', reminderData.id ? 'Reminder updated successfully.' : 'Reminder created successfully.');
      closeModal('new-reminder-modal');
      form.reset();
      
      // If in reminders view, would typically reload data here
      if (currentView === 'reminders') {
        // In a real implementation, we would update the UI
        showNotification('Demo Mode', 'Reminder would appear in the reminders list.');
      }
    }
  } catch (error) {
    console.error('Error handling reminder submission:', error);
    showError('Submission Error', 'There was an error processing your reminder submission.');
  } finally {
    // Restore button state
    if (submitBtn) {
      // Create a local copy of the button text to be ultra-safe
      const textToRestore = typeof originalBtnText !== 'undefined' ? originalBtnText : 'Save';
      console.log('Restoring button state with text:', textToRestore);
      
      submitBtn.disabled = false;
      submitBtn.innerHTML = textToRestore;
    }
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
  // Main settings toggle
  const darkModeToggle = document.getElementById('darkModeToggle');
  if (darkModeToggle) {
    // Make sure the checkbox state matches the current mode
    darkModeToggle.checked = isDarkMode;
    
    darkModeToggle.addEventListener('change', function() {
      updateDarkMode(this.checked, true); // true = user explicitly set it
    });
  }
  
  // Quick toggle in header
  const quickDarkModeToggle = document.getElementById('quickDarkModeToggle');
  if (quickDarkModeToggle) {
    quickDarkModeToggle.addEventListener('click', function() {
      updateDarkMode(!isDarkMode, true); // Toggle the current state
    });
  }
  
  // Listen for system color scheme changes
  if (window.matchMedia) {
    const darkModeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    
    darkModeMediaQuery.addEventListener('change', (e) => {
      // Only change if user hasn't explicitly set a preference
      if (!localStorage.getItem('darkModeUserSet')) {
        updateDarkMode(e.matches);
      }
    });
  }
}

// Update dark mode - both applies it and saves the setting
function updateDarkMode(darkModeOn, userSet = false) {
  // Apply the mode
  applyDarkMode(darkModeOn);
  
  // Save the setting
  if (window.electronAPI && typeof window.electronAPI.updateSetting === 'function') {
    // Use the API to save the setting
    window.electronAPI.updateSetting('darkMode', darkModeOn);
    
    // If user explicitly set it, save that info too
    if (userSet) {
      window.electronAPI.updateSetting('darkModeUserSet', true);
    }
  } else {
    // Fallback to localStorage when electronAPI is not available
    localStorage.setItem('darkMode', darkModeOn ? 'true' : 'false');
    
    // If user explicitly set it, save that info too
    if (userSet) {
      localStorage.setItem('darkModeUserSet', 'true');
    }
  }
  
  // Update checkbox if it exists
  const darkModeToggle = document.getElementById('darkModeToggle');
  if (darkModeToggle) {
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
      const response = await window.electronAPI.getRecentContacts(5);
      
      if (response.success) {
        const recentContacts = response.data;
        const recentContactsContainer = document.querySelector('.recent-contacts-list');
        
        if (recentContactsContainer) {
          // Clear existing content
          recentContactsContainer.innerHTML = '';
          
          if (recentContacts.length === 0) {
            recentContactsContainer.innerHTML = '<div class="empty-state">No contacts yet. Create your first contact to get started.</div>';
            return;
          }
          
          // Add each contact to the list
          recentContacts.forEach(contact => {
            const contactElement = document.createElement('div');
            contactElement.className = 'recent-contact-item';
            contactElement.dataset.id = contact.id;
            
            // Create avatar with initials
            const initials = contact.full_name
              .split(' ')
              .map(name => name.charAt(0))
              .join('')
              .substring(0, 2)
              .toUpperCase();
            
            contactElement.innerHTML = `
              <div class="contact-avatar">${initials}</div>
              <div class="contact-details">
                <div class="contact-name">${contact.full_name}</div>
                <div class="contact-info">${contact.job_title || ''} ${contact.company ? 'at ' + contact.company : ''}</div>
              </div>
            `;
            
            // Add click event to open contact details
            contactElement.addEventListener('click', () => {
              openContactDetails(contact.id);
            });
            
            recentContactsContainer.appendChild(contactElement);
          });
        }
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
        const upcomingReminders = response.data;
        const remindersContainer = document.querySelector('.upcoming-reminders-list');
        
        if (remindersContainer) {
          // Clear existing content
          remindersContainer.innerHTML = '';
          
          if (upcomingReminders.length === 0) {
            remindersContainer.innerHTML = '<div class="empty-state">No upcoming reminders. Schedule a reminder to stay on top of your follow-ups.</div>';
            return;
          }
          
          // Add each reminder to the list
          upcomingReminders.forEach(reminder => {
            const reminderElement = document.createElement('div');
            reminderElement.className = 'reminder-item';
            reminderElement.dataset.id = reminder.id;
            
            // Format the due date
            const dueDate = new Date(reminder.due_date);
            const today = new Date();
            const tomorrow = new Date(today);
            tomorrow.setDate(tomorrow.getDate() + 1);
            
            let dateDisplay = '';
            if (dueDate.toDateString() === today.toDateString()) {
              dateDisplay = 'Today';
            } else if (dueDate.toDateString() === tomorrow.toDateString()) {
              dateDisplay = 'Tomorrow';
            } else {
              dateDisplay = dueDate.toLocaleDateString();
            }
            
            // Format the time
            const timeDisplay = dueDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            
            reminderElement.innerHTML = `
              <div class="reminder-details">
                <div class="reminder-title">${reminder.title}</div>
                <div class="reminder-contact">For: ${reminder.contact_name}</div>
                <div class="reminder-time">${dateDisplay} at ${timeDisplay}</div>
              </div>
              <div class="reminder-actions">
                <button class="btn btn-sm btn-outline complete-reminder" title="Mark as Complete">
                  <i class="fas fa-check"></i>
                </button>
              </div>
            `;
            
            // Add click event to open reminder details
            reminderElement.querySelector('.reminder-details').addEventListener('click', () => {
              openContactDetails(reminder.contact_id, 'reminders');
            });
            
            // Add click event to mark reminder as complete
            reminderElement.querySelector('.complete-reminder').addEventListener('click', (e) => {
              e.stopPropagation();
              markReminderComplete(reminder.id);
            });
            
            remindersContainer.appendChild(reminderElement);
          });
        }
      } else {
        console.error('Error loading upcoming reminders:', response.message);
      }
    }
  } catch (error) {
    console.error('Error loading upcoming reminders:', error);
    throw error;
  }
}

// Open contact details
function openContactDetails(contactId, activeTab = null) {
  if (contactId) {
    window.electronAPI.getContactById(contactId)
      .then(response => {
        if (response.success) {
          openContactDetailModal(response.data, activeTab);
        } else {
          showError('Error', 'Failed to load contact details.');
        }
      })
      .catch(error => {
        console.error('Error opening contact details:', error);
        showError('Error', 'Failed to load contact details.');
      });
  }
}

// Mark reminder as complete
async function markReminderComplete(reminderId) {
  try {
    if (window.electronAPI) {
      // Get the reminder first
      const reminderResponse = await window.electronAPI.getReminderById(reminderId);
      
      if (reminderResponse.success) {
        const reminder = reminderResponse.data;
        
        // Update the reminder to mark it as completed
        reminder.completed = true;
        
        // Save the updated reminder
        const saveResponse = await window.electronAPI.saveReminder(reminder);
        
        if (saveResponse.success) {
          // Show success notification
          showNotification('Reminder Completed', 'The reminder has been marked as complete.');
          
          // Reload dashboard data to update the UI
          loadDashboardData();
        } else {
          showError('Error', 'Failed to mark reminder as complete.');
        }
      } else {
        showError('Error', 'Failed to find the reminder.');
      }
    }
  } catch (error) {
    console.error('Error marking reminder as complete:', error);
    showError('Error', 'Failed to mark reminder as complete.');
  }
}

// Load contacts data
async function loadContactsData() {
  try {
    console.log('Loading contacts data...');
    
    // Clear any existing error notifications
    document.querySelectorAll('.app-notification').forEach(notification => {
      notification.remove();
    });
    
    // Show loading indicator
    const contactsGrid = document.querySelector('.contacts-grid');
    if (contactsGrid) {
      contactsGrid.innerHTML = '<div class="loading-indicator">Loading contacts...</div>';
    }
    
    // If Electron API is available, use real data
    if (window.electronAPI && typeof window.electronAPI.getContacts === 'function') {
      try {
        const response = await window.electronAPI.getContacts();
        console.log('Contacts loaded:', response);
        
        if (response.success) {
          // Extract the contacts array from the response and update global state
          contacts = response.data;
          console.log('Updated global contacts array:', contacts);
          renderContacts(response.data);
        } else {
          console.error('Error loading contacts:', response.message);
          showError('Loading Failed', 'Failed to load contacts. ' + response.message);
          
          // Render empty state
          if (contactsGrid) {
            contactsGrid.innerHTML = '<div class="empty-state">Could not load contacts</div>';
          }
        }
      } catch (error) {
        console.error('Error loading contacts:', error);
        showError('Loading Failed', 'Failed to load contacts. ' + error.message);
        
        // Render empty state
        if (contactsGrid) {
          contactsGrid.innerHTML = '<div class="empty-state">Could not load contacts</div>';
        }
      }
    } else {
      // If no API is available (running in browser), use sample data
      console.log('Using sample contact data (no backend API detected)');
      const sampleContacts = [
        {
          id: '1',
          full_name: 'John Doe',
          email: 'john.doe@acme.com',
          phone: '(555) 123-4567',
          company: 'Acme Inc',
          job_title: 'Product Manager',
          created_at: '2023-05-01T12:00:00Z',
          updated_at: '2023-05-15T14:30:00Z'
        },
        {
          id: '2',
          full_name: 'Alice Smith',
          email: 'alice.smith@techco.com',
          phone: '(555) 987-6543',
          company: 'Tech Co',
          job_title: 'Senior Developer',
          created_at: '2023-04-15T10:00:00Z',
          updated_at: '2023-05-10T09:15:00Z'
        },
        {
          id: '3',
          full_name: 'Robert Johnson',
          email: 'robert.j@marketingpro.com',
          phone: '(555) 456-7890',
          company: 'Marketing Pro',
          job_title: 'Marketing Director',
          created_at: '2023-03-20T15:30:00Z',
          updated_at: '2023-05-05T11:45:00Z'
        },
        {
          id: '4',
          full_name: 'Emily Williams',
          email: 'emily@designstudio.com',
          phone: '(555) 234-5678',
          company: 'Design Studio',
          job_title: 'UX Designer',
          created_at: '2023-02-10T09:45:00Z',
          updated_at: '2023-04-28T16:20:00Z'
        }
      ];
      
      contacts = sampleContacts;
      renderContacts(sampleContacts);
    }
  } catch (error) {
    console.error('Error loading contacts data:', error);
    showError('Loading Failed', 'Failed to load contacts data.');
    
    // Render empty state
    const contactsGrid = document.querySelector('.contacts-grid');
    if (contactsGrid) {
      contactsGrid.innerHTML = '<div class="empty-state">Could not load contacts</div>';
    }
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
  // Create the card element
  const card = document.createElement('div');
  card.className = 'contact-card';
  card.dataset.id = contact.id;
  
  // Get initials for the avatar
  const initials = getInitialsFromName(contact.full_name);
  
  // Format content
  const jobTitle = contact.job_title || '';
  const company = contact.company || '';
  const email = contact.email || '';
  const phone = contact.phone || '';
  
  // Create card HTML content
  card.innerHTML = `
    <div class="contact-card-header">
      <div class="contact-avatar">${initials}</div>
      <div>
        <div class="contact-name">${contact.full_name}</div>
        <div class="contact-job-title">${jobTitle}</div>
      </div>
    </div>
    <div class="contact-card-body">
      <div class="contact-company">${company}</div>
      <div class="contact-email">${email}</div>
      <div class="contact-phone">${phone}</div>
    </div>
    <div class="contact-card-footer">
      <button class="btn btn-small btn-outline view-contact">View</button>
      <button class="btn btn-small btn-primary contact-contact">Contact</button>
    </div>
  `;
  
  // Add event listeners
  const viewButton = card.querySelector('.view-contact');
  if (viewButton) {
    viewButton.addEventListener('click', function(e) {
      e.stopPropagation();
      openContactDetailModal(contact);
    });
  }
  
  const contactButton = card.querySelector('.contact-contact');
  if (contactButton) {
    contactButton.addEventListener('click', function(e) {
      e.stopPropagation();
      // Show contact options (email, phone, etc.)
      showContactOptions(contact);
    });
  }
  
  // Make the entire card clickable
  card.addEventListener('click', function() {
    openContactDetailModal(contact);
  });
  
  return card;
}

// Load organizations data
async function loadOrganizationsData() {
  try {
    console.log('Loading organizations data...');
    
    // Clear any existing error notifications
    document.querySelectorAll('.app-notification').forEach(notification => {
      notification.remove();
    });
    
    // Show loading indicator
    const organizationsGrid = document.querySelector('.organizations-grid');
    if (organizationsGrid) {
      organizationsGrid.innerHTML = '<div class="loading-indicator">Loading organizations...</div>';
    }
    
    // If Electron API is available, use real data
    if (window.electronAPI && typeof window.electronAPI.getOrganizations === 'function') {
      try {
        const response = await window.electronAPI.getOrganizations();
        console.log('Organizations loaded:', response);
        
        if (response.success) {
          // Extract the organizations array from the response and update global state
          organizations = response.data;
          console.log('Updated global organizations array:', organizations);
          renderOrganizations(response.data);
        } else {
          console.error('Error loading organizations:', response.message);
          showError('Loading Failed', 'Failed to load organizations. ' + response.message);
          
          // Render empty state
          if (organizationsGrid) {
            organizationsGrid.innerHTML = '<div class="empty-state">Could not load organizations</div>';
          }
        }
      } catch (error) {
        console.error('Error loading organizations:', error);
        showError('Loading Failed', 'Failed to load organizations. ' + error.message);
        
        // Render empty state
        if (organizationsGrid) {
          organizationsGrid.innerHTML = '<div class="empty-state">Could not load organizations</div>';
        }
      }
    } else {
      // If no API is available (running in browser), use sample data
      console.log('Using sample organization data (no backend API detected)');
      const sampleOrganizations = [
        {
          id: '1',
          name: 'Acme Inc',
          industry: 'Technology',
          location: 'San Francisco, CA',
          website: 'www.acmeinc.com',
          size: '250+ employees',
          created_at: '2023-01-15T10:00:00Z',
          updated_at: '2023-05-20T14:30:00Z'
        },
        {
          id: '2',
          name: 'Tech Co',
          industry: 'Software Development',
          location: 'Austin, TX',
          website: 'www.techco.com',
          size: '50-100 employees',
          created_at: '2023-02-10T11:15:00Z',
          updated_at: '2023-05-18T09:45:00Z'
        },
        {
          id: '3',
          name: 'Marketing Pro',
          industry: 'Marketing',
          location: 'Chicago, IL',
          website: 'www.marketingpro.com',
          size: '10-50 employees',
          created_at: '2023-03-05T13:30:00Z',
          updated_at: '2023-05-15T16:20:00Z'
        },
        {
          id: '4',
          name: 'Design Studio',
          industry: 'Design',
          location: 'New York, NY',
          website: 'www.designstudio.com',
          size: '5-10 employees',
          created_at: '2023-04-20T09:00:00Z',
          updated_at: '2023-05-10T11:10:00Z'
        }
      ];
      
      organizations = sampleOrganizations;
      renderOrganizations(sampleOrganizations);
    }
  } catch (error) {
    console.error('Error loading organizations data:', error);
    showError('Loading Failed', 'Failed to load organizations data.');
    
    // Render empty state
    const organizationsGrid = document.querySelector('.organizations-grid');
    if (organizationsGrid) {
      organizationsGrid.innerHTML = '<div class="empty-state">Could not load organizations</div>';
    }
  }
}

// Render organizations
function renderOrganizations(organizationsData) {
  const organizationsGrid = document.querySelector('.organizations-grid');
  
  if (!organizationsGrid || !organizationsData) return;
  
  // Clear existing content
  organizationsGrid.innerHTML = '';
  
  if (organizationsData.length === 0) {
    organizationsGrid.innerHTML = '<div class="empty-state">No organizations yet</div>';
    return;
  }
  
  // Render each organization
  organizationsData.forEach(org => {
    const orgCard = createOrganizationCard(org);
    organizationsGrid.appendChild(orgCard);
  });
  
  // Re-attach event listeners
  setupOrganizationButtons();
}

// Create organization card
function createOrganizationCard(organization) {
  // Create a new organization card element
  const card = document.createElement('div');
  card.className = 'organization-card';
  card.dataset.id = organization.id;
  
  // Get organization initials
  const initials = getInitialsFromName(organization.name);
  
  // Format content
  const industryText = organization.industry || 'Unknown Industry';
  const locationText = organization.location || '';
  const websiteText = organization.website || '';
  const sizeText = organization.size || '';
  
  // Build card HTML
  card.innerHTML = `
    <div class="organization-card-header">
      <div class="organization-avatar">${initials}</div>
      <div>
        <div class="organization-name">${organization.name}</div>
        <div class="organization-industry">${industryText}</div>
      </div>
    </div>
    <div class="organization-card-body">
      <div class="organization-location">${locationText}</div>
      <div class="organization-website">${websiteText}</div>
      <div class="organization-employees">${sizeText}</div>
    </div>
    <div class="organization-card-footer">
      <button class="btn btn-small btn-outline view-org">View</button>
      <button class="btn btn-small btn-primary contacts-org">Contacts (${organization.contactCount || 0})</button>
    </div>
  `;
  
  // Add event listeners
  const viewButton = card.querySelector('.view-org');
  if (viewButton) {
    viewButton.addEventListener('click', function(e) {
      e.stopPropagation();
      openOrganizationDetailModal(organization);
    });
  }
  
  const contactsButton = card.querySelector('.contacts-org');
  if (contactsButton) {
    contactsButton.addEventListener('click', function(e) {
      e.stopPropagation();
      openOrganizationDetailModal(organization, 'contacts');
    });
  }
  
  // Make the entire card clickable
  card.addEventListener('click', function() {
    openOrganizationDetailModal(organization);
  });
  
  return card;
}

// Get initials from a name (organization or contact)
function getInitialsFromName(name) {
  if (!name) return '??';
  
  const words = name.trim().split(/\s+/);
  if (words.length === 1) {
    // For single word, take first two letters
    return words[0].substring(0, 2).toUpperCase();
  } else {
    // For multiple words, take first letter of first and last words
    return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
  }
}

// Open organization detail modal
function openOrganizationDetailModal(organization, activeTab = null) {
  // Get the modal element
  const modal = document.getElementById('organization-detail-modal');
  if (!modal) return;
  
  // Format data for display
  const orgName = organization.name || '';
  const industry = organization.industry || '';
  const location = organization.location || '';
  const initials = getInitialsFromName(orgName);
  
  // Populate modal with organization details
  
  // Set avatar and name
  const avatar = modal.querySelector('.organization-avatar');
  if (avatar) avatar.textContent = initials;
  
  const name = modal.querySelector('.organization-meta h4');
  if (name) name.textContent = orgName;
  
  const details = modal.querySelector('.organization-meta p');
  if (details) {
    let detailsText = '';
    if (industry) detailsText += industry;
    if (industry && location) detailsText += ' • ';
    if (location) detailsText += location;
    details.textContent = detailsText;
  }
  
  // Set info fields
  const websiteValue = modal.querySelector('.info-item:nth-child(1) .info-value a');
  if (websiteValue) {
    if (organization.website) {
      websiteValue.textContent = organization.website;
      websiteValue.href = organization.website.startsWith('http') ? 
        organization.website : 'https://' + organization.website;
      websiteValue.parentElement.style.display = 'block';
    } else {
      websiteValue.parentElement.style.display = 'none';
    }
  }
  
  const industryValue = modal.querySelector('.info-item:nth-child(2) .info-value');
  if (industryValue) industryValue.textContent = industry;
  
  const locationValue = modal.querySelector('.info-item:nth-child(3) .info-value');
  if (locationValue) locationValue.textContent = location;
  
  const sizeValue = modal.querySelector('.info-item:nth-child(4) .info-value');
  if (sizeValue) sizeValue.textContent = organization.size || '';
  
  const linkedinValue = modal.querySelector('.info-item:nth-child(5) .info-value a');
  if (linkedinValue) {
    if (organization.linkedin_url) {
      linkedinValue.textContent = organization.linkedin_url.replace('https://linkedin.com/company/', '');
      linkedinValue.href = organization.linkedin_url;
      linkedinValue.parentElement.style.display = 'block';
    } else {
      linkedinValue.parentElement.style.display = 'none';
    }
  }
  
  const lastContactValue = modal.querySelector('.info-item:nth-child(6) .info-value');
  if (lastContactValue) {
    if (organization.last_contact_date) {
      const date = new Date(organization.last_contact_date);
      lastContactValue.textContent = date.toLocaleDateString();
    } else {
      lastContactValue.textContent = 'Never';
    }
  }
  
  // Set up action buttons
  const websiteButton = modal.querySelector('.organization-actions button:nth-child(1)');
  if (websiteButton) {
    if (organization.website) {
      websiteButton.onclick = function() {
        const url = organization.website.startsWith('http') ? 
          organization.website : 'https://' + organization.website;
        window.open(url, '_blank');
      };
      websiteButton.disabled = false;
    } else {
      websiteButton.disabled = true;
    }
  }
  
  const editButton = modal.querySelector('.organization-actions button:nth-child(2)');
  if (editButton) {
    editButton.onclick = function() {
      openEditOrganizationModal(organization);
    };
  }
  
  // If an active tab was specified, activate it
  if (activeTab) {
    const tabButton = modal.querySelector(`.tab-button[data-tab="org-${activeTab}"]`);
    if (tabButton) {
      // Remove active class from all tab buttons and content
      modal.querySelectorAll('.tab-button').forEach(btn => btn.classList.remove('active'));
      modal.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
      
      // Add active class to selected tab button and content
      tabButton.classList.add('active');
      const tabContent = document.getElementById(`org-${activeTab}-tab`);
      if (tabContent) tabContent.classList.add('active');
    }
  }
  
  // Load organization-related data
  loadOrganizationContacts(organization.id);
  loadOrganizationNotes(organization.id);
  loadOrganizationReminders(organization.id);
  loadOrganizationAttachments(organization.id);
  
  // Show the modal
  openModal('organization-detail-modal');
}

// Placeholder functions for loading organization-related data
function loadOrganizationContacts(orgId) {
  // Implementation will be added later
  const contactsTab = document.getElementById('org-contacts-tab');
  const contactsList = contactsTab?.querySelector('.org-contacts-list');
  
  if (!contactsList) return;
  contactsList.innerHTML = '<div class="empty-state">Coming soon</div>';
}

function loadOrganizationNotes(orgId) {
  // Implementation will be added later
  const notesTab = document.getElementById('org-notes-tab');
  const notesList = notesTab?.querySelector('.notes-list');
  
  if (!notesList) return;
  notesList.innerHTML = '<div class="empty-state">Coming soon</div>';
}

function loadOrganizationReminders(orgId) {
  // Implementation will be added later
  const remindersTab = document.getElementById('org-reminders-tab');
  const remindersList = remindersTab?.querySelector('.reminders-list');
  
  if (!remindersList) return;
  remindersList.innerHTML = '<div class="empty-state">Coming soon</div>';
}

function loadOrganizationAttachments(orgId) {
  // Implementation will be added later
  const attachmentsTab = document.getElementById('org-attachments-tab');
  const attachmentsList = attachmentsTab?.querySelector('.attachments-list');
  
  if (!attachmentsList) return;
  attachmentsList.innerHTML = '<div class="empty-state">Coming soon</div>';
}

// Load reminders data
async function loadRemindersData() {
  try {
    console.log('Loading reminders data...');
    
    if (window.electronAPI) {
      const response = await window.electronAPI.getAllReminders();
      
      if (response.success) {
        const loadedReminders = response.data;
        reminders = loadedReminders;
        console.log('Updated global reminders array:', reminders);
        renderReminders(loadedReminders);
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

// Open contact detail modal
function openContactDetailModal(contact, activeTab = null) {
  // Get the modal
  const modal = document.getElementById('contact-detail-modal');
  
  if (!modal) return;
  
  // Format data for display
  const contactName = contact.full_name || '';
  const jobTitle = contact.job_title || '';
  const company = contact.company || '';
  const initials = getInitialsFromName(contactName);
  
  // Populate the modal with contact details
  
  // Set avatar and name
  const avatar = modal.querySelector('.contact-avatar');
  if (avatar) avatar.textContent = initials;
  
  const name = modal.querySelector('.contact-meta h4');
  if (name) name.textContent = contactName;
  
  const jobAndCompany = modal.querySelector('.contact-meta p');
  if (jobAndCompany) {
    let jobCompanyText = '';
    if (jobTitle) jobCompanyText += jobTitle;
    if (jobTitle && company) jobCompanyText += ' at ';
    if (company) jobCompanyText += company;
    jobAndCompany.textContent = jobCompanyText;
  }
  
  // Set contact info fields
  const emailValue = modal.querySelector('.info-item:nth-child(1) .info-value a');
  if (emailValue && contact.email) {
    emailValue.textContent = contact.email;
    emailValue.href = `mailto:${contact.email}`;
  }
  
  const phoneValue = modal.querySelector('.info-item:nth-child(2) .info-value a');
  if (phoneValue && contact.phone) {
    phoneValue.textContent = contact.phone;
    phoneValue.href = `tel:${contact.phone.replace(/[^0-9+]/g, '')}`;
  }
  
  const companyValue = modal.querySelector('.info-item:nth-child(3) .info-value');
  if (companyValue) companyValue.textContent = company;
  
  const jobTitleValue = modal.querySelector('.info-item:nth-child(4) .info-value');
  if (jobTitleValue) jobTitleValue.textContent = jobTitle;
  
  const linkedInValue = modal.querySelector('.info-item:nth-child(5) .info-value a');
  if (linkedInValue) {
    if (contact.linkedin_url) {
      linkedInValue.textContent = 'View Profile';
      linkedInValue.href = contact.linkedin_url;
      linkedInValue.style.display = 'inline';
    } else {
      linkedInValue.style.display = 'none';
    }
  }
  
  // Store contact ID in the modal for reference
  modal.dataset.contactId = contact.id;
  
  // Load contact notes, reminders, and attachments
  loadContactNotes(contact.id);
  loadContactReminders(contact.id);
  loadContactAttachments(contact.id);
  
  // Set up edit button
  const editButton = modal.querySelector('.edit-contact-btn');
  if (editButton) {
    editButton.onclick = () => {
      // Close the detail modal
      closeModal('contact-detail-modal');
      
      // Open the edit modal with this contact's data
      const editModal = document.getElementById('new-contact-modal');
      if (editModal) {
        // Set form values
        const form = editModal.querySelector('form');
        if (form) {
          form.reset();
          form.elements['contact-id'].value = contact.id;
          form.elements['contact-name'].value = contactName;
          form.elements['contact-email'].value = contact.email || '';
          form.elements['contact-phone'].value = contact.phone || '';
          form.elements['contact-company'].value = company;
          form.elements['contact-job-title'].value = jobTitle;
          form.elements['contact-linkedin'].value = contact.linkedin_url || '';
          form.elements['contact-notes'].value = contact.notes || '';
        }
        
        // Update modal title
        const modalTitle = editModal.querySelector('.modal-title');
        if (modalTitle) modalTitle.textContent = 'Edit Contact';
        
        // Show the modal
        openModal('new-contact-modal');
      }
    };
  }
  
  // If activeTab is specified, activate that tab
  if (activeTab) {
    const tabButton = modal.querySelector(`.tab-button[data-tab="${activeTab}"]`);
    if (tabButton) {
      // Deactivate all tabs
      modal.querySelectorAll('.tab-button').forEach(btn => {
        btn.classList.remove('active');
      });
      
      // Hide all tab content
      modal.querySelectorAll('.tab-content').forEach(content => {
        content.classList.remove('active');
      });
      
      // Activate the specified tab
      tabButton.classList.add('active');
      
      // Show the corresponding tab content
      const tabContent = modal.querySelector(`.tab-content[data-tab="${activeTab}"]`);
      if (tabContent) {
        tabContent.classList.add('active');
      }
    }
  }
  
  // Show the modal
  openModal('contact-detail-modal');
}

// Show contact options dropdown
function showContactOptions(contact) {
  // Create a dropdown for contact options (email, phone, etc.)
  const dropdown = document.createElement('div');
  dropdown.className = 'contact-options-dropdown';
  
  // Add options based on available contact methods
  let options = '';
  
  if (contact.email) {
    options += `<div class="contact-option" data-action="email" data-value="${contact.email}">
      <i class="fas fa-envelope"></i> Email
    </div>`;
  }
  
  if (contact.phone) {
    options += `<div class="contact-option" data-action="phone" data-value="${contact.phone}">
      <i class="fas fa-phone"></i> Call
    </div>`;
  }
  
  if (contact.linkedin_url) {
    options += `<div class="contact-option" data-action="linkedin" data-value="${contact.linkedin_url}">
      <i class="fab fa-linkedin"></i> LinkedIn
    </div>`;
  }
  
  // Add "Add Reminder" option
  options += `<div class="contact-option" data-action="reminder" data-id="${contact.id}">
    <i class="fas fa-bell"></i> Add Reminder
  </div>`;
  
  dropdown.innerHTML = options;
  
  // Position the dropdown
  const rect = event.target.getBoundingClientRect();
  dropdown.style.position = 'absolute';
  dropdown.style.top = `${rect.bottom + window.scrollY}px`;
  dropdown.style.left = `${rect.left + window.scrollX}px`;
  
  // Add the dropdown to the document
  document.body.appendChild(dropdown);
  
  // Add event listeners to options
  dropdown.querySelectorAll('.contact-option').forEach(option => {
    option.addEventListener('click', function() {
      const action = this.dataset.action;
      const value = this.dataset.value;
      const id = this.dataset.id;
      
      switch (action) {
        case 'email':
          window.location.href = `mailto:${value}`;
          break;
        case 'phone':
          window.location.href = `tel:${value.replace(/[^0-9+]/g, '')}`;
          break;
        case 'linkedin':
          window.open(value, '_blank');
          break;
        case 'reminder':
          openNewReminderModal(id);
          break;
      }
      
      // Remove the dropdown
      document.body.removeChild(dropdown);
    });
  });
  
  // Remove dropdown when clicking outside
  document.addEventListener('click', function removeDropdown(e) {
    if (!dropdown.contains(e.target) && e.target !== event.target) {
      if (document.body.contains(dropdown)) {
        document.body.removeChild(dropdown);
      }
      document.removeEventListener('click', removeDropdown);
    }
  });
}

// Function to load contact notes
async function loadContactNotes(contactId) {
  const notesTab = document.getElementById('notes-tab');
  const notesList = notesTab?.querySelector('.notes-list');
  
  if (!notesList) return;
  
  // Clear existing notes
  notesList.innerHTML = '<div class="loading-indicator">Loading notes...</div>';
  
  try {
    // If backend API is available, load real notes
    if (window.electronAPI && typeof window.electronAPI.getNotesByContactId === 'function') {
      const notes = await window.electronAPI.getNotesByContactId(contactId);
      
      if (notes && notes.length > 0) {
        notesList.innerHTML = '';
        notes.forEach(note => {
          const noteElement = createNoteElement(note);
          notesList.appendChild(noteElement);
        });
      } else {
        notesList.innerHTML = '<div class="empty-state">No notes yet</div>';
      }
    } else {
      // Sample data for demonstration
      setTimeout(() => {
        const sampleNotes = [
          {
            id: '1',
            content: 'Initial meeting about the new project. Interested in our services and wants to set up a follow-up meeting next week with the team.',
            created_at: '2023-05-15T14:30:00Z'
          },
          {
            id: '2',
            content: 'Introduction call. Mentioned looking for a new solution for the team\'s project management needs.',
            created_at: '2023-04-28T09:15:00Z'
          }
        ];
        
        if (sampleNotes.length > 0) {
          notesList.innerHTML = '';
          sampleNotes.forEach(note => {
            const noteElement = createNoteElement(note);
            notesList.appendChild(noteElement);
          });
        } else {
          notesList.innerHTML = '<div class="empty-state">No notes yet</div>';
        }
      }, 500);
    }
  } catch (error) {
    console.error('Error loading notes:', error);
    notesList.innerHTML = '<div class="empty-state">Failed to load notes</div>';
  }
}

// Create note element
function createNoteElement(note) {
  const noteDate = new Date(note.created_at).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  
  const noteElement = document.createElement('div');
  noteElement.className = 'note-item';
  noteElement.dataset.id = note.id;
  
  noteElement.innerHTML = `
    <div class="note-header">
      <div class="note-date">${noteDate}</div>
      <div class="note-actions">
        <button class="btn btn-icon"><i class="fas fa-pen"></i></button>
        <button class="btn btn-icon"><i class="fas fa-trash"></i></button>
      </div>
    </div>
    <div class="note-content">${note.content}</div>
  `;
  
  // Add event listeners
  const editButton = noteElement.querySelector('.note-actions button:nth-child(1)');
  if (editButton) {
    editButton.addEventListener('click', function() {
      // Implement edit note functionality
      editNote(note);
    });
  }
  
  const deleteButton = noteElement.querySelector('.note-actions button:nth-child(2)');
  if (deleteButton) {
    deleteButton.addEventListener('click', function() {
      // Implement delete note functionality
      deleteNote(note.id);
    });
  }
  
  return noteElement;
}

// Functions for loading reminders and attachments
// Similar to loadContactNotes but will be implemented as needed

function loadContactReminders(contactId) {
  // This will be implemented similar to loadContactNotes
  const remindersTab = document.getElementById('reminders-tab');
  const remindersList = remindersTab?.querySelector('.reminders-list');
  
  if (!remindersList) return;
  remindersList.innerHTML = '<div class="empty-state">Coming soon</div>';
}

function loadContactAttachments(contactId) {
  // This will be implemented similar to loadContactNotes
  const attachmentsTab = document.getElementById('attachments-tab');
  const attachmentsList = attachmentsTab?.querySelector('.attachments-list');
  
  if (!attachmentsList) return;
  attachmentsList.innerHTML = '<div class="empty-state">Coming soon</div>';
}

// ... more functions will be implemented later ... 