const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');
const { sqlEscape, serializeForStorage, deserializeFromStorage } = require('../utils/dbHelpers');
const logger = require('../utils/logger');

/**
 * ContactService handles all contact-related operations
 */
class ContactService {
  constructor(db, syncService) {
    this.db = db;
    this.syncService = syncService;
    this.attachmentsDir = path.join(app.getPath('userData'), 'attachments');
    this.initialized = false;
  }

  /**
   * Initialize the contact service
   */
  async initialize() {
    try {
      await this.initializeTable();
      await this.migrateSchema();
      this.initialized = true;
      console.log('Contact service initialized');
      return true;
    } catch (error) {
      console.error('Error initializing ContactService:', error);
      this.initialized = false;
      throw error;
    }
  }

  async initializeTable() {
    try {
      // Create contacts table if it doesn't exist
      await this.db.dbRun(`
        CREATE TABLE IF NOT EXISTS contacts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          first_name TEXT,
          last_name TEXT,
          email TEXT,
          phone TEXT,
          company TEXT,
          job_title TEXT,
          notes TEXT,
          linkedin TEXT,
          twitter TEXT,
          website TEXT,
          created_at TEXT,
          updated_at TEXT
        )
      `);
      
      // Create reminders table if it doesn't exist
      await this.db.dbRun(`
        CREATE TABLE IF NOT EXISTS reminders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          contact_id INTEGER,
          title TEXT,
          description TEXT,
          reminder_date TEXT,
          completed INTEGER DEFAULT 0,
          created_at TEXT,
          updated_at TEXT,
          FOREIGN KEY (contact_id) REFERENCES contacts(id)
        )
      `);
      
      // Create notes table if it doesn't exist
      await this.db.dbRun(`
        CREATE TABLE IF NOT EXISTS notes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          contact_id INTEGER,
          content TEXT,
          created_at TEXT,
          updated_at TEXT,
          FOREIGN KEY (contact_id) REFERENCES contacts(id)
        )
      `);
      
      // Create attachments table if it doesn't exist
      await this.db.dbRun(`
        CREATE TABLE IF NOT EXISTS attachments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          contact_id INTEGER,
          filename TEXT,
          original_filename TEXT,
          mime_type TEXT,
          size INTEGER,
          created_at TEXT,
          FOREIGN KEY (contact_id) REFERENCES contacts(id)
        )
      `);
      
      return true;
    } catch (error) {
      console.error('Error initializing contacts table:', error);
      throw error;
    }
  }

  /**
   * Migrate database schema to add missing columns
   */
  async migrateSchema() {
    try {
      // Check what columns exist
      const tableInfo = await this.db.dbAll("PRAGMA table_info(contacts)");
      const columns = tableInfo.map(col => col.name);
      
      // Add missing columns if they don't exist
      const requiredColumns = {
        'company': 'TEXT',
        'notes': 'TEXT',
        'linkedin': 'TEXT',
        'twitter': 'TEXT',
        'website': 'TEXT',
        'job_title': 'TEXT'
      };
      
      for (const [column, type] of Object.entries(requiredColumns)) {
        if (!columns.includes(column)) {
          console.log(`Adding missing ${column} column to contacts table`);
          await this.db.dbRun(`ALTER TABLE contacts ADD COLUMN ${column} ${type}`);
        }
      }
      
      return true;
    } catch (error) {
      console.error('Error migrating schema:', error);
      throw error;
    }
  }

  /**
   * Ensure attachments directory exists
   */
  ensureAttachmentsDirectory() {
    try {
      if (!fs.existsSync(this.attachmentsDir)) {
        fs.mkdirSync(this.attachmentsDir, { recursive: true });
      }
    } catch (error) {
      console.error('Error creating attachments directory:', error);
    }
  }

  /**
   * Create or update a contact
   * @param {Object} contactData - Contact data
   * @returns {Promise<Object>} - Saved contact
   */
  async saveContact(contactData) {
    try {
      // Validate required fields - either first_name or last_name is required
      if (!contactData || (!contactData.first_name && !contactData.last_name)) {
        throw new Error('At least first name or last name is required');
      }
      
      // Generate ID if not provided (new contact)
      const isNewContact = !contactData.id;
      const contactId = contactData.id || crypto.randomUUID();
      const now = new Date().toISOString();
      
      // Get first and last name, defaulting to empty strings if not provided
      const firstName = contactData.first_name || '';
      const lastName = contactData.last_name || '';
      
      // Insert or update the contact
      if (isNewContact) {
        // Insert new contact
        const result = await this.db.dbRun(`
          INSERT INTO contacts (
            id, first_name, last_name, email, phone, company, job_title,
            notes, linkedin, twitter, website, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          contactId,
          firstName,
          lastName,
          contactData.email || null,
          contactData.phone || null,
          contactData.company || null,
          contactData.job_title || null,
          contactData.notes || null,
          contactData.linkedin || null,
          contactData.twitter || null,
          contactData.website || null,
          now,
          now
        ]);
      } else {
        // Update existing contact
        await this.db.dbRun(`
          UPDATE contacts SET
            first_name = ?,
            last_name = ?,
            email = ?,
            phone = ?,
            company = ?,
            job_title = ?,
            notes = ?,
            linkedin = ?,
            twitter = ?,
            website = ?,
            updated_at = ?
          WHERE id = ?
        `, [
          firstName,
          lastName,
          contactData.email || null,
          contactData.phone || null,
          contactData.company || null,
          contactData.job_title || null,
          contactData.notes || null,
          contactData.linkedin || null,
          contactData.twitter || null,
          contactData.website || null,
          now,
          contactId
        ]);
      }
      
      // If sync service is available, trigger sync
      if (this.syncService) {
        this.syncService.sync().catch(error => {
          console.error('Error during sync after contact save:', error);
        });
      }
      
      return this.getContact(contactId);
    } catch (error) {
      console.error('Error saving contact:', error);
      throw error;
    }
  }

  /**
   * Get all contacts
   * @returns {Promise<Array>} - List of contacts
   */
  async getContacts() {
    if (!this.initialized) {
      console.error('Contact service is not initialized');
      throw new Error('Contact service is not available');
    }
    
    try {
      const rows = await this.db.dbAll('SELECT * FROM contacts ORDER BY first_name, last_name');
      return rows.map(row => this._formatContact(row));
    } catch (error) {
      console.error('Error getting contacts:', error);
      throw error;
    }
  }

  /**
   * Get a contact by ID
   * @param {string} contactId - Contact ID
   * @returns {Promise<Object>} - Contact object
   */
  async getContactById(contactId) {
    return this.getContact(contactId);
  }

  /**
   * Get a contact by ID (internal implementation)
   * @param {string} contactId - Contact ID
   * @returns {Promise<Object>} - Contact object
   */
  async getContact(contactId) {
    try {
      const contact = await this.db.dbGet('SELECT * FROM contacts WHERE id = ?', [contactId]);
      return this._formatContact(contact);
    } catch (error) {
      console.error(`Error getting contact with ID ${contactId}:`, error);
      return null;
    }
  }

  /**
   * Delete a contact
   * @param {string} contactId - Contact ID
   * @returns {Promise<boolean>} - Success flag
   */
  async deleteContact(contactId) {
    try {
      console.log(`Attempting to delete contact with ID: ${contactId}`);
      
      // Delete the contact record - notes and reminders will be deleted through CASCADE
      const result = await this.db.dbRun('DELETE FROM contacts WHERE id = ?', [contactId]);
      
      // Check if any rows were affected
      if (result && result.changes > 0) {
        console.log(`Contact with ID ${contactId} successfully deleted (${result.changes} rows affected)`);
        return true;
      } else {
        console.warn(`No contact found with ID ${contactId} to delete`);
        throw new Error(`Contact with ID ${contactId} not found`);
      }
    } catch (error) {
      console.error(`Error deleting contact with ID ${contactId}:`, error);
      throw error; // Re-throw the error so the IPC handler can catch it
    }
  }

  /**
   * Search contacts based on a query string
   * @param {string} query - Search query
   * @returns {Promise<Array>} - List of matching contacts
   */
  async searchContacts(query) {
    try {
      if (!query || query.trim() === '') {
        return this.getContacts();
      }
      
      const searchTerm = `%${query.trim()}%`;
      
      // Search across multiple fields
      return await this.db.dbAll(`
        SELECT * FROM contacts 
        WHERE first_name LIKE ? 
        OR last_name LIKE ? 
        OR email LIKE ? 
        OR phone LIKE ? 
        OR job_title LIKE ?
        OR company LIKE ?
        ORDER BY first_name, last_name
      `, [searchTerm, searchTerm, searchTerm, searchTerm, searchTerm, searchTerm]);
    } catch (error) {
      console.error('Error searching contacts:', error);
      return [];
    }
  }

  /**
   * Get recent contacts
   * @param {number} limit - Maximum number of contacts to return
   * @returns {Promise<Array>} - List of recent contacts
   */
  async getRecentContacts(limit = 5) {
    try {
      // Get all contacts and sort by updated_at in descending order
      const contacts = await this.db.dbAll(`
        SELECT * FROM contacts 
        ORDER BY updated_at DESC 
        LIMIT ?
      `, [limit]);
      
      return contacts || [];
    } catch (error) {
      console.error('Error getting recent contacts:', error);
      return [];
    }
  }

  /**
   * Add a note to a contact
   * @param {string} contactId - Contact ID
   * @param {Object} noteData - Note data
   * @returns {Promise<Object>} - Created note
   */
  async addNote(contactId, noteData) {
    try {
      // Validate contact exists
      const contact = await this.getContact(contactId);
      if (!contact) {
        throw new Error(`Contact with ID ${contactId} not found`);
      }
      
      // Validate note content
      if (!noteData || !noteData.content) {
        throw new Error('Note content is required');
      }
      
      // Generate ID and timestamp
      const noteId = noteData.id || crypto.randomUUID();
      const now = new Date().toISOString();
      
      // Create the note
      await this.db.dbRun(`
        INSERT INTO notes (
          id, 
          contact_id, 
          content, 
          created_at, 
          updated_at
        ) 
        VALUES (?, ?, ?, ?, ?)
      `, [
        noteId,
        contactId,
        noteData.content,
        now,
        now
      ]);
      
      // Update contact timestamp
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?', 
        [now, contactId]
      );
      
      return this.getNote(noteId);
    } catch (error) {
      console.error('Error adding note:', error);
      throw error;
    }
  }
  
  /**
   * Get a note by ID
   * @param {string} noteId - Note ID
   * @returns {Promise<Object>} - Note object
   */
  async getNote(noteId) {
    try {
      return await this.db.dbGet('SELECT * FROM notes WHERE id = ?', [noteId]);
    } catch (error) {
      console.error(`Error getting note with ID ${noteId}:`, error);
      return null;
    }
  }

  /**
   * Update a note
   * @param {string} noteId - Note ID
   * @param {Object} noteData - Note data
   * @returns {Promise<Object>} - Updated note
   */
  async updateNote(noteId, noteData) {
    try {
      // Get existing note
      const existingNote = await this.getNote(noteId);
      if (!existingNote) {
        throw new Error(`Note with ID ${noteId} not found`);
      }
      
      // Validate note content
      if (!noteData || !noteData.content) {
        throw new Error('Note content is required');
      }
      
      // Update timestamp
      const now = new Date().toISOString();
      
      // Update the note
      await this.db.dbRun(`
        UPDATE notes 
        SET content = ?, updated_at = ? 
        WHERE id = ?
      `, [
        noteData.content,
        now,
        noteId
      ]);
      
      // Update contact timestamp
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?', 
        [now, existingNote.contact_id]
      );
      
      return this.getNote(noteId);
    } catch (error) {
      console.error('Error updating note:', error);
      throw error;
    }
  }
  
  /**
   * Delete a note
   * @param {string} noteId - Note ID
   * @returns {Promise<boolean>} - Success flag
   */
  async deleteNote(noteId) {
    try {
      // Get existing note to get contact_id
      const existingNote = await this.getNote(noteId);
      if (!existingNote) {
        throw new Error(`Note with ID ${noteId} not found`);
      }
      
      // Delete the note
      await this.db.dbRun('DELETE FROM notes WHERE id = ?', [noteId]);
      
      // Update contact timestamp
      const now = new Date().toISOString();
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?', 
        [now, existingNote.contact_id]
      );
      
      return true;
    } catch (error) {
      console.error(`Error deleting note with ID ${noteId}:`, error);
      return false;
    }
  }
  
  /**
   * Get all notes for a contact
   * @param {string} contactId - Contact ID
   * @returns {Promise<Array>} - List of notes
   */
  async getContactNotes(contactId) {
    try {
      return await this.db.dbAll(`
        SELECT * FROM notes 
        WHERE contact_id = ? 
        ORDER BY updated_at DESC
      `, [contactId]);
    } catch (error) {
      console.error(`Error getting notes for contact ${contactId}:`, error);
      return [];
    }
  }
  
  /**
   * Add a reminder for a contact
   * @param {string} contactId - Contact ID
   * @param {Object} reminderData - Reminder data
   * @returns {Promise<Object>} - Created reminder
   */
  async addReminder(contactId, reminderData) {
    try {
      // Validate contact exists
      const contact = await this.getContact(contactId);
      if (!contact) {
        throw new Error(`Contact with ID ${contactId} not found`);
      }
      
      // Validate reminder data
      if (!reminderData || !reminderData.title) {
        throw new Error('Reminder title is required');
      }
      
      if (!reminderData.reminder_date) {
        throw new Error('Reminder date is required');
      }
      
      // Generate ID and timestamp
      const reminderId = reminderData.id || crypto.randomUUID();
      const now = new Date().toISOString();
      
      // Create the reminder
      await this.db.dbRun(`
        INSERT INTO reminders (
          id, 
          contact_id, 
          title, 
          description, 
          reminder_date, 
          completed, 
          created_at, 
          updated_at
        ) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        reminderId,
        contactId,
        reminderData.title,
        reminderData.description || null,
        reminderData.reminder_date,
        reminderData.completed || 0,
        now,
        now
      ]);
      
      // Update contact timestamp
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?', 
        [now, contactId]
      );
      
      return this.getReminder(reminderId);
    } catch (error) {
      console.error('Error adding reminder:', error);
      throw error;
    }
  }
  
  /**
   * Get a reminder by ID
   * @param {string} reminderId - Reminder ID
   * @returns {Promise<Object>} - Reminder object
   */
  async getReminder(reminderId) {
    try {
      return await this.db.dbGet('SELECT * FROM reminders WHERE id = ?', [reminderId]);
    } catch (error) {
      console.error(`Error getting reminder with ID ${reminderId}:`, error);
      return null;
    }
  }
  
  /**
   * Update a reminder
   * @param {string} reminderId - Reminder ID
   * @param {Object} reminderData - Reminder data
   * @returns {Promise<Object>} - Updated reminder
   */
  async updateReminder(reminderId, reminderData) {
    try {
      // Get existing reminder
      const existingReminder = await this.getReminder(reminderId);
      if (!existingReminder) {
        throw new Error(`Reminder with ID ${reminderId} not found`);
      }
      
      // Validate reminder data
      if (!reminderData || !reminderData.title) {
        throw new Error('Reminder title is required');
      }
      
      if (!reminderData.reminder_date) {
        throw new Error('Reminder date is required');
      }
      
      // Update timestamp
      const now = new Date().toISOString();
      
      // Update the reminder
      await this.db.dbRun(`
        UPDATE reminders 
        SET 
          title = ?, 
          description = ?, 
          reminder_date = ?, 
          completed = ?, 
          updated_at = ? 
        WHERE id = ?
      `, [
        reminderData.title,
        reminderData.description || null,
        reminderData.reminder_date,
        reminderData.completed || 0,
        now,
        reminderId
      ]);
      
      // Update contact timestamp
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?', 
        [now, existingReminder.contact_id]
      );
      
      return this.getReminder(reminderId);
    } catch (error) {
      console.error('Error updating reminder:', error);
      throw error;
    }
  }
  
  /**
   * Delete a reminder
   * @param {string} reminderId - Reminder ID
   * @returns {Promise<boolean>} - Success flag
   */
  async deleteReminder(reminderId) {
    try {
      // Get existing reminder to get contact_id
      const existingReminder = await this.getReminder(reminderId);
      if (!existingReminder) {
        throw new Error(`Reminder with ID ${reminderId} not found`);
      }
      
      // Delete the reminder
      await this.db.dbRun('DELETE FROM reminders WHERE id = ?', [reminderId]);
      
      // Update contact timestamp
      const now = new Date().toISOString();
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?', 
        [now, existingReminder.contact_id]
      );
      
      return true;
    } catch (error) {
      console.error(`Error deleting reminder with ID ${reminderId}:`, error);
      return false;
    }
  }
  
  /**
   * Get all reminders for a contact
   * @param {string} contactId - Contact ID
   * @returns {Promise<Array>} - List of reminders
   */
  async getContactReminders(contactId) {
    try {
      return await this.db.dbAll(`
        SELECT * FROM reminders 
        WHERE contact_id = ? 
        ORDER BY reminder_date ASC
      `, [contactId]);
    } catch (error) {
      console.error(`Error getting reminders for contact ${contactId}:`, error);
      return [];
    }
  }
  
  /**
   * Get upcoming reminders
   * @param {number} limit - Maximum number of reminders to return
   * @returns {Promise<Array>} - List of reminders
   */
  async getUpcomingReminders(limit = 10) {
    try {
      // Get reminders with contact information
      return await this.db.dbAll(`
        SELECT 
          r.*,
          c.first_name,
          c.last_name,
          c.email,
          c.phone
        FROM reminders r
        JOIN contacts c ON r.contact_id = c.id
        WHERE r.completed = 0
        ORDER BY r.reminder_date ASC
        LIMIT ?
      `, [limit]);
    } catch (error) {
      console.error('Error getting upcoming reminders:', error);
      return [];
    }
  }

  /**
   * Get all notes for a contact
   * @param {string} contactId - Contact ID
   * @returns {Promise<Array>} - List of notes
   */
  async getNotesByContactId(contactId) {
    return this.getContactNotes(contactId);
  }

  async createContact(contactData) {
    try {
      // Check if at least first name or last name is provided
      if (!contactData.firstName && !contactData.lastName) {
        throw new Error('At least first name or last name is required');
      }

      // Generate a unique ID for the contact
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      
      const result = await this.db.dbRun(
        `INSERT INTO contacts (
          id, first_name, last_name, email, phone, company, job_title, notes, linkedin, twitter, website, 
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          contactData.firstName || '', 
          contactData.lastName || '', 
          contactData.email || null, 
          contactData.phone || null, 
          contactData.company || null, 
          contactData.jobTitle || null, 
          contactData.notes || null, 
          contactData.linkedin || null, 
          contactData.twitter || null, 
          contactData.website || null, 
          now, 
          now
        ]
      );
      
      logger.info(`Contact created with ID: ${id}`);
      return this.getContactById(id);
    } catch (error) {
      logger.error('Error creating contact:', error);
      throw error;
    }
  }

  async updateContact(contactData) {
    const { id, firstName, lastName, email, phone, company, jobTitle, notes, linkedin, twitter, website } = contactData;
    const now = new Date().toISOString();
    
    try {
      await this.db.dbRun(
        `UPDATE contacts SET 
          first_name = ?, 
          last_name = ?, 
          email = ?, 
          phone = ?, 
          company = ?, 
          job_title = ?, 
          notes = ?, 
          linkedin = ?, 
          twitter = ?, 
          website = ?, 
          updated_at = ? 
        WHERE id = ?`,
        [firstName, lastName, email, phone, company, jobTitle, notes, linkedin, twitter, website, now, id]
      );
      
      return this.getContactById(id);
    } catch (error) {
      console.error('Error updating contact:', error);
      throw error;
    }
  }

  // Format the contact data to match the frontend requirements
  _formatContact(row) {
    if (!row) return null;
    
    return {
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      full_name: `${row.first_name || ''} ${row.last_name || ''}`.trim(),
      email: row.email,
      phone: row.phone,
      company: row.company,
      jobTitle: row.job_title,
      notes: row.notes,
      linkedin: row.linkedin,
      twitter: row.twitter,
      website: row.website,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }
}

module.exports = ContactService; 