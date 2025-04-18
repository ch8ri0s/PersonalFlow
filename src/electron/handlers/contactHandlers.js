/**
 * Contact management IPC handlers
 * Handles all IPC requests related to contacts, notes, and reminders
 */
const logger = require('../../utils/logger');

/**
 * Register all contact-related IPC handlers
 * @param {Electron.IpcMain} ipcMain - The Electron IPC main instance
 * @param {Object} services - The services container
 */
function registerContactHandlers(ipcMain, services) {
  const { contactService } = services;
  
  if (!contactService) {
    logger.warn('Contact service not available, skipping contact handlers registration');
    return;
  }
  
  // Contact management handlers
  ipcMain.handle('save-contact', async (event, contactData) => {
    try {
      const result = await contactService.saveContact(contactData);
      return { success: true, data: result };
    } catch (error) {
      logger.error('Error saving contact:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-contacts', async () => {
    try {
      return { success: true, data: await contactService.getContacts() };
    } catch (error) {
      logger.error('Error getting contacts:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-recent-contacts', async (_, limit = 5) => {
    try {
      const contacts = await contactService.getContacts();
      // Sort contacts by updated_at and get the most recent ones
      const sortedContacts = contacts
        .sort((a, b) => new Date(b.updatedAt || b.updated_at) - new Date(a.updatedAt || a.updated_at))
        .slice(0, limit);
      
      return { success: true, data: sortedContacts };
    } catch (error) {
      logger.error('Error getting recent contacts:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-contact-by-id', async (_, id) => {
    try {
      return { success: true, data: await contactService.getContactById(id) };
    } catch (error) {
      logger.error('Error getting contact by id:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('create-contact', async (_, contactData) => {
    try {
      return { success: true, data: await contactService.createContact(contactData) };
    } catch (error) {
      logger.error('Error creating contact:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('update-contact', async (_, contactData) => {
    try {
      return { success: true, data: await contactService.updateContact(contactData) };
    } catch (error) {
      logger.error('Error updating contact:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('delete-contact', async (_, id) => {
    try {
      await contactService.deleteContact(id);
      return { success: true };
    } catch (error) {
      logger.error('Error deleting contact:', error);
      return { success: false, message: error.message };
    }
  });

  // Notes handlers
  ipcMain.handle('save-note', async (event, note) => {
    try {
      const result = await contactService.saveNote(note);
      return { success: true, data: result };
    } catch (error) {
      logger.error('Error saving note:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-notes-by-contact-id', async (event, contactId) => {
    try {
      const notes = await contactService.getNotesByContactId(contactId);
      return { success: true, data: notes };
    } catch (error) {
      logger.error(`Error getting notes for contact #${contactId}:`, error);
      return { success: false, message: error.message };
    }
  });

  // Reminder handlers
  ipcMain.handle('save-reminder', async (event, reminder) => {
    try {
      const result = await contactService.saveReminder(reminder);
      return { success: true, data: result };
    } catch (error) {
      logger.error('Error saving reminder:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-upcoming-reminders', async (event) => {
    try {
      if (!contactService) {
        logger.error('Contact service is not initialized');
        return { success: false, message: 'Contact service is not available' };
      }
      const reminders = await contactService.getUpcomingReminders();
      return { success: true, data: reminders };
    } catch (error) {
      logger.error('Error getting upcoming reminders:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-reminder-by-id', async (event, id) => {
    try {
      const reminder = await contactService.getReminder(id);
      return { success: true, data: reminder };
    } catch (error) {
      logger.error(`Error getting reminder #${id}:`, error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-reminders-by-contact-id', async (event, contactId) => {
    try {
      const reminders = await contactService.getContactReminders(contactId);
      return { success: true, data: reminders };
    } catch (error) {
      logger.error(`Error getting reminders for contact #${contactId}:`, error);
      return { success: false, message: error.message };
    }
  });

  logger.info('Contact handlers registered successfully');
}

module.exports = {
  registerContactHandlers
}; 