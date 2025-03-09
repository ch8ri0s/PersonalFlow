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
    contactCard.dataset.id = contact.id;
    
    const fullName = `${contact.firstName || ''} ${contact.lastName || ''}`.trim() || 'Unnamed Contact';
    
    contactCard.innerHTML = `
      <div class="contact-card-header">
        <div class="contact-avatar">${getInitials(contact.firstName, contact.lastName)}</div>
        <div class="contact-name">${fullName}</div>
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
    
    contactsGrid.appendChild(contactCard);
  });
  
  // Add event listeners to view and edit buttons
  document.querySelectorAll('.view-contact').forEach(button => {
    button.addEventListener('click', (event) => {
      const contactId = event.target.dataset.id;
      showContactDetails(contactId);
    });
  });
  
  document.querySelectorAll('.edit-contact').forEach(button => {
    button.addEventListener('click', (event) => {
      const contactId = event.target.dataset.id;
      showContactEdit(contactId);
    });
  });
  
  // Also allow clicking on the entire card to view details
  document.querySelectorAll('.contact-card').forEach(card => {
    card.addEventListener('click', (event) => {
      // Only trigger if not clicking a button
      if (!event.target.closest('button')) {
        const contactId = card.dataset.id;
        showContactDetails(contactId);
      }
    });
  });
}

// Show contact details
async function showContactDetails(contactId) {
  try {
    // Get contact details
    const response = await window.electronAPI.getContactById(contactId);
    
    if (!response.success) {
      showError('Error', `Failed to load contact details: ${response.message}`);
      return;
    }
    
    const contact = response.data;
    
    // Populate contact details modal
    document.getElementById('contactDetailName').textContent = `${contact.firstName || ''} ${contact.lastName || ''}`.trim();
    document.getElementById('contactDetailTitle').textContent = contact.jobTitle || '';
    document.getElementById('contactDetailCompany').textContent = contact.company || '';
    document.getElementById('contactDetailEmail').textContent = contact.email || 'No email provided';
    document.getElementById('contactDetailPhone').textContent = contact.phone || 'No phone provided';
    
    const linkedInLink = document.getElementById('contactDetailLinkedIn');
    if (contact.linkedInUrl) {
      linkedInLink.href = contact.linkedInUrl;
      linkedInLink.textContent = 'View Profile';
    } else {
      linkedInLink.href = '#';
      linkedInLink.textContent = 'No profile linked';
    }
    
    // Set avatar initials
    document.getElementById('contactDetailAvatar').textContent = getInitials(contact.firstName, contact.lastName);
    
    // Set up edit button
    document.getElementById('editContactButton').dataset.id = contact.id;
    
    // Set up enrich button
    const enrichButton = document.getElementById('enrichContactButton');
    enrichButton.dataset.id = contact.id;
    
    // Load notes
    await loadContactNotes(contactId);
    
    // Load reminders
    await loadContactReminders(contactId);
    
    // Show the modal
    const modal = document.getElementById('contactDetailModal');
    modal.classList.add('show');
    
    // Set up tab switching
    setupContactDetailTabs();
  } catch (error) {
    console.error('Error showing contact details:', error);
    showError('Error', 'Failed to load contact details.');
  }
}

// Setup contact detail tabs
function setupContactDetailTabs() {
  const tabButtons = document.querySelectorAll('.tab-button');
  const tabContents = document.querySelectorAll('.tab-content');
  
  tabButtons.forEach(button => {
    button.addEventListener('click', () => {
      // Remove active class from all buttons and contents
      tabButtons.forEach(btn => btn.classList.remove('active'));
      tabContents.forEach(content => content.classList.remove('active'));
      
      // Add active class to the clicked button
      button.classList.add('active');
      
      // Show the corresponding content
      const tabName = button.dataset.tab;
      document.getElementById(`${tabName}Tab`).classList.add('active');
    });
  });
}

// Load contact notes
async function loadContactNotes(contactId) {
  try {
    const response = await window.electronAPI.getNotesByContactId(contactId);
    
    const notesList = document.getElementById('contactNotesList');
    notesList.innerHTML = '';
    
    if (!response.success) {
      notesList.innerHTML = '<div class="empty-state">Failed to load notes</div>';
      return;
    }
    
    const notes = response.data;
    
    if (notes.length === 0) {
      notesList.innerHTML = '<div class="empty-state">No notes yet</div>';
      return;
    }
    
    // Sort notes by date (newest first)
    notes.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    
    // Create note elements
    notes.forEach(note => {
      const noteElement = document.createElement('div');
      noteElement.className = 'note-item';
      
      // Format date
      const date = new Date(note.createdAt);
      const formattedDate = date.toLocaleDateString() + ' ' + date.toLocaleTimeString();
      
      noteElement.innerHTML = `
        <div class="note-header">
          <span class="note-date">${formattedDate}</span>
          <div class="note-actions">
            <button class="btn-icon edit-note" data-id="${note.id}">✏️</button>
            <button class="btn-icon delete-note" data-id="${note.id}">🗑️</button>
          </div>
        </div>
        <div class="note-content">${note.content}</div>
      `;
      
      notesList.appendChild(noteElement);
    });
    
    // Add event listeners
    document.querySelectorAll('.edit-note').forEach(button => {
      button.addEventListener('click', (event) => {
        const noteId = event.target.dataset.id;
        const note = notes.find(n => n.id === noteId);
        if (note) {
          showNoteEdit(note);
        }
      });
    });
    
    document.querySelectorAll('.delete-note').forEach(button => {
      button.addEventListener('click', (event) => {
        const noteId = event.target.dataset.id;
        deleteNote(noteId, contactId);
      });
    });
    
    // Set up add note button
    document.getElementById('addNoteButton').dataset.contactId = contactId;
    document.getElementById('addNoteButton').addEventListener('click', () => {
      showNoteAdd(contactId);
    });
    
    // Set up summarize notes button
    document.getElementById('summarizeNotesButton').dataset.contactId = contactId;
    document.getElementById('summarizeNotesButton').addEventListener('click', () => {
      summarizeNotes(contactId);
    });
  } catch (error) {
    console.error('Error loading notes:', error);
    document.getElementById('contactNotesList').innerHTML = '<div class="empty-state">Failed to load notes</div>';
  }
}

// Load contact reminders
async function loadContactReminders(contactId) {
  try {
    const response = await window.electronAPI.getRemindersByContactId(contactId);
    
    const remindersList = document.getElementById('contactRemindersList');
    remindersList.innerHTML = '';
    
    if (!response.success) {
      remindersList.innerHTML = '<div class="empty-state">Failed to load reminders</div>';
      return;
    }
    
    const reminders = response.data;
    
    if (reminders.length === 0) {
      remindersList.innerHTML = '<div class="empty-state">No reminders yet</div>';
      return;
    }
    
    // Sort reminders by due date (earliest first)
    reminders.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    
    // Create reminder elements
    reminders.forEach(reminder => {
      const reminderElement = document.createElement('div');
      reminderElement.className = 'reminder-item';
      
      // Add class based on status
      if (reminder.completed) {
        reminderElement.classList.add('completed');
      } else if (new Date(reminder.dueDate) < new Date()) {
        reminderElement.classList.add('overdue');
      }
      
      // Format date
      const dueDate = new Date(reminder.dueDate);
      const formattedDate = dueDate.toLocaleDateString() + ' ' + dueDate.toLocaleTimeString();
      
      reminderElement.innerHTML = `
        <div class="reminder-header">
          <span class="reminder-title">${reminder.title}</span>
          <div class="reminder-actions">
            <button class="btn-icon toggle-reminder" data-id="${reminder.id}" title="${reminder.completed ? 'Mark as incomplete' : 'Mark as complete'}">
              ${reminder.completed ? '✅' : '⭕'}
            </button>
            <button class="btn-icon edit-reminder" data-id="${reminder.id}" title="Edit">✏️</button>
            <button class="btn-icon delete-reminder" data-id="${reminder.id}" title="Delete">🗑️</button>
          </div>
        </div>
        <div class="reminder-date">${formattedDate}</div>
        ${reminder.description ? `<div class="reminder-description">${reminder.description}</div>` : ''}
      `;
      
      remindersList.appendChild(reminderElement);
    });
    
    // Set up add reminder button
    document.getElementById('addReminderButton').dataset.contactId = contactId;
    document.getElementById('addReminderButton').addEventListener('click', () => {
      showReminderAdd(contactId);
    });
  } catch (error) {
    console.error('Error loading reminders:', error);
    document.getElementById('contactRemindersList').innerHTML = '<div class="empty-state">Failed to load reminders</div>';
  }
}

// Show contact edit form
function showContactEdit(contactId) {
  // Clear the form
  document.getElementById('contactForm').reset();
  
  // Set the form title
  const modalTitle = document.getElementById('contactModalTitle');
  
  if (contactId) {
    // Edit existing contact
    modalTitle.textContent = 'Edit Contact';
    
    // Find the contact
    const contact = contacts.find(c => c.id === contactId);
    
    if (contact) {
      // Fill the form
      document.getElementById('contactId').value = contact.id;
      document.getElementById('firstName').value = contact.firstName || '';
      document.getElementById('lastName').value = contact.lastName || '';
      document.getElementById('email').value = contact.email || '';
      document.getElementById('phone').value = contact.phone || '';
      document.getElementById('company').value = contact.company || '';
      document.getElementById('jobTitle').value = contact.jobTitle || '';
      document.getElementById('linkedInUrl').value = contact.linkedInUrl || '';
      document.getElementById('notes').value = contact.notes || '';
    }
  } else {
    // Add new contact
    modalTitle.textContent = 'Add Contact';
    document.getElementById('contactId').value = '';
  }
  
  // Show the modal
  const modal = document.getElementById('contactModal');
  modal.classList.add('show');
}

// Handle contact form submission
async function handleContactFormSubmit(event) {
  event.preventDefault();
  
  try {
    // Get form data
    const contactId = document.getElementById('contactId').value;
    const firstName = document.getElementById('firstName').value;
    const lastName = document.getElementById('lastName').value;
    const email = document.getElementById('email').value;
    const phone = document.getElementById('phone').value;
    const company = document.getElementById('company').value;
    const jobTitle = document.getElementById('jobTitle').value;
    const linkedInUrl = document.getElementById('linkedInUrl').value;
    const notes = document.getElementById('notes').value;
    
    // Create contact object
    const contactData = {
      firstName,
      lastName,
      email,
      phone,
      company,
      jobTitle,
      linkedInUrl,
      notes
    };
    
    // If editing, add the ID
    if (contactId) {
      contactData.id = contactId;
    }
    
    // Save contact
    const response = await window.electronAPI.saveContact(contactData);
    
    if (response.success) {
      // Hide the modal
      document.getElementById('contactModal').classList.remove('show');
      
      // Reload contacts
      await loadContactsData();
      
      // Show success message
      showNotification('Success', contactId ? 'Contact updated successfully' : 'Contact added successfully');
    } else {
      showError('Error', `Failed to save contact: ${response.message}`);
    }
  } catch (error) {
    console.error('Error saving contact:', error);
    showError('Error', 'Failed to save contact');
  }
}

// Delete a contact
async function deleteContact(contactId) {
  try {
    if (!confirm('Are you sure you want to delete this contact? This action cannot be undone.')) {
      return;
    }
    
    const response = await window.electronAPI.deleteContact(contactId);
    
    if (response.success) {
      // Close the detail modal if open
      document.getElementById('contactDetailModal').classList.remove('show');
      
      // Reload contacts
      await loadContactsData();
      
      // Show success message
      showNotification('Success', 'Contact deleted successfully');
    } else {
      showError('Error', `Failed to delete contact: ${response.message}`);
    }
  } catch (error) {
    console.error('Error deleting contact:', error);
    showError('Error', 'Failed to delete contact');
  }
}

// Show add note form
function showNoteAdd(contactId) {
  // Clear the form
  document.getElementById('noteForm').reset();
  
  // Set the contact ID
  document.getElementById('noteContactId').value = contactId;
  document.getElementById('noteId').value = '';
  
  // Set the form title
  document.getElementById('noteModalTitle').textContent = 'Add Note';
  
  // Show the modal
  const modal = document.getElementById('noteModal');
  modal.classList.add('show');
}

// Show edit note form
function showNoteEdit(note) {
  // Fill the form
  document.getElementById('noteId').value = note.id;
  document.getElementById('noteContactId').value = note.contactId;
  document.getElementById('noteContent').value = note.content;
  
  // Set the form title
  document.getElementById('noteModalTitle').textContent = 'Edit Note';
  
  // Show the modal
  const modal = document.getElementById('noteModal');
  modal.classList.add('show');
}

// Handle note form submission
async function handleNoteFormSubmit(event) {
  event.preventDefault();
  
  try {
    // Get form data
    const noteId = document.getElementById('noteId').value;
    const contactId = document.getElementById('noteContactId').value;
    const content = document.getElementById('noteContent').value;
    
    // Create note object
    const noteData = {
      content,
      contactId
    };
    
    // If editing, add the ID
    if (noteId) {
      noteData.id = noteId;
    }
    
    // Save note
    const response = await window.electronAPI.saveNote(noteData);
    
    if (response.success) {
      // Hide the modal
      document.getElementById('noteModal').classList.remove('show');
      
      // Reload notes
      await loadContactNotes(contactId);
      
      // Show success message
      showNotification('Success', noteId ? 'Note updated successfully' : 'Note added successfully');
    } else {
      showError('Error', `Failed to save note: ${response.message}`);
    }
  } catch (error) {
    console.error('Error saving note:', error);
    showError('Error', 'Failed to save note');
  }
}

// Delete a note
async function deleteNote(noteId, contactId) {
  try {
    if (!confirm('Are you sure you want to delete this note?')) {
      return;
    }
    
    const response = await window.electronAPI.deleteNote(noteId);
    
    if (response.success) {
      // Reload notes
      await loadContactNotes(contactId);
      
      // Show success message
      showNotification('Success', 'Note deleted successfully');
    } else {
      showError('Error', `Failed to delete note: ${response.message}`);
    }
  } catch (error) {
    console.error('Error deleting note:', error);
    showError('Error', 'Failed to delete note');
  }
}

// Summarize notes with AI
async function summarizeNotes(contactId) {
  try {
    showNotification('Processing', 'Summarizing notes with AI...');
    
    const response = await window.electronAPI.summarizeNotes(contactId);
    
    if (response.success) {
      // Show the summary in a modal or alert
      alert(`Notes Summary:\n\n${response.data}`);
    } else {
      showError('Error', `Failed to summarize notes: ${response.message}`);
    }
  } catch (error) {
    console.error('Error summarizing notes:', error);
    showError('Error', 'Failed to summarize notes');
  }
}

// Show add reminder form
function showReminderAdd(contactId) {
  // Clear the form
  document.getElementById('reminderForm').reset();
  
  // Set the contact ID
  document.getElementById('reminderContactId').value = contactId;
  document.getElementById('reminderId').value = '';
  
  // Set default due date to tomorrow
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  document.getElementById('reminderDueDate').value = tomorrow.toISOString().slice(0, 16);
  
  // Set the form title
  document.getElementById('reminderModalTitle').textContent = 'Add Reminder';
  
  // Show the modal
  const modal = document.getElementById('reminderModal');
  modal.classList.add('show');
}

// Handle reminder form submission
async function handleReminderFormSubmit(event) {
  event.preventDefault();
  
  try {
    // Get form data
    const reminderId = document.getElementById('reminderId').value;
    const contactId = document.getElementById('reminderContactId').value;
    const title = document.getElementById('reminderTitle').value;
    const description = document.getElementById('reminderDescription').value;
    const dueDate = document.getElementById('reminderDueDate').value;
    
    // Create reminder object
    const reminderData = {
      title,
      description,
      contactId,
      dueDate: new Date(dueDate).toISOString(),
      completed: false
    };
    
    // If editing, add the ID
    if (reminderId) {
      reminderData.id = reminderId;
    }
    
    // Save reminder
    const response = await window.electronAPI.saveReminder(reminderData);
    
    if (response.success) {
      // Hide the modal
      document.getElementById('reminderModal').classList.remove('show');
      
      // Reload reminders
      await loadContactReminders(contactId);
      
      // Show success message
      showNotification('Success', reminderId ? 'Reminder updated successfully' : 'Reminder added successfully');
    } else {
      showError('Error', `Failed to save reminder: ${response.message}`);
    }
  } catch (error) {
    console.error('Error saving reminder:', error);
    showError('Error', 'Failed to save reminder');
  }
}

// Helper function to get initials from name
function getInitials(firstName, lastName) {
  const firstInitial = firstName ? firstName.charAt(0) : '';
  const lastInitial = lastName ? lastName.charAt(0) : '';
  return (firstInitial + lastInitial).toUpperCase() || '?';
}

// Set up event listeners after the page loads
document.addEventListener('DOMContentLoaded', () => {
  // Set up contact form submission
  const contactForm = document.getElementById('contactForm');
  contactForm.addEventListener('submit', handleContactFormSubmit);
  
  // Cancel button for contact form
  document.getElementById('cancelContactForm').addEventListener('click', () => {
    document.getElementById('contactModal').classList.remove('show');
  });
  
  // Close button for contact modal
  document.getElementById('closeContactModal').addEventListener('click', () => {
    document.getElementById('contactModal').classList.remove('show');
  });
  
  // Close button for contact detail modal
  document.getElementById('closeContactDetailModal').addEventListener('click', () => {
    document.getElementById('contactDetailModal').classList.remove('show');
  });
  
  // Add contact button
  document.getElementById('addContactButton').addEventListener('click', () => {
    showContactEdit();
  });
  
  // Set up note form submission
  const noteForm = document.getElementById('noteForm');
  noteForm.addEventListener('submit', handleNoteFormSubmit);
  
  // Cancel button for note form
  document.getElementById('cancelNoteForm').addEventListener('click', () => {
    document.getElementById('noteModal').classList.remove('show');
  });
  
  // Close button for note modal
  document.getElementById('closeNoteModal').addEventListener('click', () => {
    document.getElementById('noteModal').classList.remove('show');
  });
  
  // Set up reminder form submission
  const reminderForm = document.getElementById('reminderForm');
  reminderForm.addEventListener('submit', handleReminderFormSubmit);
  
  // Cancel button for reminder form
  document.getElementById('cancelReminderForm').addEventListener('click', () => {
    document.getElementById('reminderModal').classList.remove('show');
  });
  
  // Close button for reminder modal
  document.getElementById('closeReminderModal').addEventListener('click', () => {
    document.getElementById('reminderModal').classList.remove('show');
  });
});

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

// ... more functions will be implemented later ... 