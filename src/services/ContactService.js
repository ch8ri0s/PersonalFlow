import { join } from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { app } from 'electron';
import { sqlEscape, serializeForStorage, deserializeFromStorage } from '../utils/dbHelpers.js';
import { logger } from '../utils/logger.js';

/**
 * ContactService handles all contact-related operations
 */
export default class ContactService {
  constructor(db, userService, organizationService) {
    this.db = db;
    this.userService = userService;
    this.organizationService = organizationService;
    this.attachmentsDir = join(app.getPath('userData'), 'attachments');
    this._initialized = false;
    this._initializing = false;
  }

  /**
   * Initialize the contact service
   * @returns {Promise<void>}
   */
  async initialize() {
    if (this._initialized) {
      return;
    }

    if (this._initializing) {
      // Wait for initialization to complete
      while (this._initializing) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      return;
    }

    this._initializing = true;
    try {
      // Validate dependencies
      if (!this.userService?.initialized) {
        throw new Error('UserService must be initialized before ContactService');
      }
      if (!this.organizationService?.initialized) {
        throw new Error('OrganizationService must be initialized before ContactService');
      }

      // Create/update contact table schema
      this.db.dbRun(`
        CREATE TABLE IF NOT EXISTS contacts (
          id TEXT PRIMARY KEY,
          first_name TEXT NOT NULL,
          last_name TEXT,
          email TEXT,
          phone TEXT,
          company TEXT,
          title TEXT,
          notes TEXT,
          user_id TEXT NOT NULL,
          org_id TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
        )
      `);

      // Create indexes
      this.db.dbRun('CREATE INDEX IF NOT EXISTS idx_contacts_user_id ON contacts(user_id)');
      this.db.dbRun('CREATE INDEX IF NOT EXISTS idx_contacts_org_id ON contacts(org_id)');
      this.db.dbRun('CREATE INDEX IF NOT EXISTS idx_contacts_updated_at ON contacts(updated_at DESC)');

      this._initialized = true;
      logger.info('ContactService initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize ContactService:', error);
      throw error;
    } finally {
      this._initializing = false;
    }
  }

  /**
   * Ensure initialization before performing operations
   * @private
   */
  async _ensureInitialized() {
    if (!this._initialized) {
      await this.initialize();
    }
  }

  async initializeTable() {
    try {
      // Create contacts table if it doesn't exist
      this.db.dbRun(`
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
          user_id TEXT NOT NULL,
          org_id TEXT NOT NULL,
          created_at TEXT,
          updated_at TEXT,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
        )
      `);
      
      // Create reminders table if it doesn't exist
      this.db.dbRun(`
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
      this.db.dbRun(`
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
      this.db.dbRun(`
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
      
      // Create indexes
      this.db.dbRun('CREATE INDEX IF NOT EXISTS idx_contacts_user_id ON contacts(user_id)');
      this.db.dbRun('CREATE INDEX IF NOT EXISTS idx_contacts_org_id ON contacts(org_id)');
      this.db.dbRun('CREATE INDEX IF NOT EXISTS idx_contacts_updated_at ON contacts(updated_at DESC)');
      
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
      const tableInfo = this.db.dbAll("PRAGMA table_info(contacts)");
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
          this.db.dbRun(`ALTER TABLE contacts ADD COLUMN ${column} ${type}`);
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
        const result = this.db.dbRun(`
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
        this.db.dbRun(`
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
  async getContacts(filters = {}) {
    try {
      const {
        user_id,
        org_id,
        search,
        sort = 'updated_at',
        order = 'DESC',
        limit = 50,
        offset = 0
      } = filters;

      if (!user_id || !org_id) {
        throw new Error('User ID and Organization ID are required');
      }

      let query = `
        SELECT * FROM contacts 
        WHERE user_id = ? AND org_id = ?
      `;
      let params = [user_id, org_id];

      if (search) {
        query += ` AND (
          first_name LIKE ? OR 
          last_name LIKE ? OR 
          email LIKE ? OR 
          company LIKE ?
        )`;
        const searchParam = `%${search}%`;
        params = [...params, searchParam, searchParam, searchParam, searchParam];
      }

      // Add sorting
      const validSortColumns = ['first_name', 'last_name', 'email', 'company', 'updated_at'];
      const validOrders = ['ASC', 'DESC'];
      
      const sortColumn = validSortColumns.includes(sort) ? sort : 'updated_at';
      const sortOrder = validOrders.includes(order.toUpperCase()) ? order.toUpperCase() : 'DESC';
      
      query += ` ORDER BY ${sortColumn} ${sortOrder}`;

      // Add pagination
      query += ` LIMIT ? OFFSET ?`;
      params = [...params, limit, offset];

      const contacts = this.db.dbAll(query, params);
      logger.info(`Retrieved ${contacts.length} contacts`);
      
      return contacts;
    } catch (error) {
      logger.error('Error getting contacts:', error);
      throw error;
    }
  }

  /**
   * Get a contact by ID
   * @param {string} id - Contact ID
   * @returns {Promise<Object>} - Contact object
   */
  async getContactById(id, { user_id, org_id } = {}) {
    try {
      if (!user_id || !org_id) {
        throw new Error('User ID and Organization ID are required');
      }

      const contact = this.db.dbGet(`
        SELECT * FROM contacts 
        WHERE id = ? AND user_id = ? AND org_id = ?
      `, [id, user_id, org_id]);

      if (!contact) {
        throw new Error('Contact not found');
      }

      return contact;
    } catch (error) {
      logger.error('Error getting contact by ID:', error);
      throw error;
    }
  }

  /**
   * Get a contact by ID (internal implementation)
   * @param {string} contactId - Contact ID
   * @returns {Promise<Object>} - Contact object
   */
  async getContact(contactId) {
    try {
      const contact = this.db.dbGet('SELECT * FROM contacts WHERE id = ?', [contactId]);
      return this._formatContact(contact);
    } catch (error) {
      console.error(`Error getting contact with ID ${contactId}:`, error);
      return null;
    }
  }

  /**
   * Delete a contact
   * @param {string} id - Contact ID
   * @returns {Promise<boolean>} - Success indicator
   */
  async deleteContact(id) {
    await this._ensureInitialized();
    try {
      console.log(`Attempting to delete contact with ID: ${id}`);
      
      // Delete the contact record - notes and reminders will be deleted through CASCADE
      const result = this.db.dbRun('DELETE FROM contacts WHERE id = ?', [id]);
      
      // Check if any rows were affected
      if (result && result.changes > 0) {
        console.log(`Contact with ID ${id} successfully deleted (${result.changes} rows affected)`);
        return true;
      } else {
        console.warn(`No contact found with ID ${id} to delete`);
        throw new Error(`Contact with ID ${id} not found`);
      }
    } catch (error) {
      console.error(`Error deleting contact with ID ${id}:`, error);
      throw error; // Re-throw the error so the IPC handler can catch it
    }
  }

  /**
   * Search contacts based on a query string
   * @param {string} query - Search query
   * @returns {Promise<Array>} - List of matching contacts
   */
  async searchContacts(query) {
    await this._ensureInitialized();
    try {
      if (!query || query.trim() === '') {
        return this.getContacts();
      }
      
      const searchTerm = `%${query.trim()}%`;
      
      // Search across multiple fields
      return this.db.dbAll(`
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
    if (!this._initialized) {
      throw new Error('ContactService not initialized');
    }

    try {
      const currentUser = await this.userService.getCurrentUser();
      const currentOrg = await this.organizationService.getCurrentOrganization();

      if (!currentUser?.id || !currentOrg?.id) {
        throw new Error('No current user or organization');
      }

      const contacts = this.db.dbAll(`
        SELECT * FROM contacts 
        WHERE user_id = ? AND org_id = ?
        ORDER BY updated_at DESC 
        LIMIT ?
      `, [currentUser.id, currentOrg.id, limit]);

      return contacts;
    } catch (error) {
      logger.error('Error getting recent contacts:', error);
      throw error;
    }
  }

  /**
   * Add a note to a contact
   * @param {string} contactId - Contact ID
   * @param {Object} noteData - Note data
   * @returns {Promise<Object>} - Created note
   */
  async addNote(contactId, noteData) {
    await this._ensureInitialized();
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
      const result = this.db.dbRun(
        'INSERT INTO notes (contact_id, content, created_at, updated_at) VALUES (?, ?, ?, ?)',
        [contactId, noteData.content, now, now]
      );
      
      // Update contact timestamp
      this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?', 
        [now, contactId]
      );
      
      return this.getNote(result.lastInsertRowid);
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
    await this._ensureInitialized();
    try {
      return this.db.dbGet('SELECT * FROM notes WHERE id = ?', [noteId]);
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
    await this._ensureInitialized();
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
      this.db.dbRun(`
        UPDATE notes 
        SET content = ?, updated_at = ? 
        WHERE id = ?
      `, [
        noteData.content,
        now,
        noteId
      ]);
      
      // Update contact timestamp
      this.db.dbRun(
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
    await this._ensureInitialized();
    try {
      // Get existing note to get contact_id
      const existingNote = await this.getNote(noteId);
      if (!existingNote) {
        throw new Error(`Note with ID ${noteId} not found`);
      }
      
      // Delete the note
      this.db.dbRun('DELETE FROM notes WHERE id = ?', [noteId]);
      
      // Update contact timestamp
      const now = new Date().toISOString();
      this.db.dbRun(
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
    await this._ensureInitialized();
    try {
      return this.db.dbAll(`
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
    await this._ensureInitialized();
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
      const result = this.db.dbRun(`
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
      this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?', 
        [now, contactId]
      );
      
      return this.getReminder(result.lastInsertRowid);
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
    await this._ensureInitialized();
    try {
      return this.db.dbGet('SELECT * FROM reminders WHERE id = ?', [reminderId]);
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
    await this._ensureInitialized();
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
      this.db.dbRun(`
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
      this.db.dbRun(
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
    await this._ensureInitialized();
    try {
      // Get existing reminder to get contact_id
      const existingReminder = await this.getReminder(reminderId);
      if (!existingReminder) {
        throw new Error(`Reminder with ID ${reminderId} not found`);
      }
      
      // Delete the reminder
      this.db.dbRun('DELETE FROM reminders WHERE id = ?', [reminderId]);
      
      // Update contact timestamp
      const now = new Date().toISOString();
      this.db.dbRun(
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
    await this._ensureInitialized();
    try {
      return this.db.dbAll(`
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
   * @returns {Promise<Array>} - List of upcoming reminders
   */
  async getUpcomingReminders() {
    await this._ensureInitialized();
    try {
      // Get reminders with contact information
      return this.db.dbAll(`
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
      `);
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
    await this._ensureInitialized();
    return this.getContactNotes(contactId);
  }

  /**
   * Create a new contact
   * @param {Object} contactData - Contact data
   * @returns {Promise<Object>} - Created contact
   */
  async createContact(contactData) {
    try {
      const { 
        first_name, last_name, email, phone, company, 
        job_title, notes, linkedin, twitter, website,
        user_id, org_id 
      } = contactData;

      if (!user_id || !org_id) {
        throw new Error('User ID and Organization ID are required');
      }

      const now = new Date().toISOString();
      const result = this.db.dbRun(`
        INSERT INTO contacts (
          first_name, last_name, email, phone, company,
          job_title, notes, linkedin, twitter, website,
          user_id, org_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        first_name, last_name, email, phone, company,
        job_title, notes, linkedin, twitter, website,
        user_id, org_id, now, now
      ]);

      if (result.lastID) {
        logger.info(`Created new contact with ID: ${result.lastID}`);
        return { id: result.lastID, ...contactData, created_at: now, updated_at: now };
      }
      throw new Error('Failed to create contact');
    } catch (error) {
      logger.error('Error creating contact:', error);
      throw error;
    }
  }

  /**
   * Update an existing contact
   * @param {Object} contactData - Contact data with ID
   * @returns {Promise<Object>} - Updated contact
   */
  async updateContact(id, contactData) {
    try {
      const { 
        first_name, last_name, email, phone, company,
        job_title, notes, linkedin, twitter, website,
        user_id, org_id 
      } = contactData;

      if (!user_id || !org_id) {
        throw new Error('User ID and Organization ID are required');
      }

      const now = new Date().toISOString();
      const result = this.db.dbRun(`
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
          user_id = ?,
          org_id = ?,
          updated_at = ?
        WHERE id = ?
      `, [
        first_name, last_name, email, phone, company,
        job_title, notes, linkedin, twitter, website,
        user_id, org_id, now, id
      ]);

      if (result.changes > 0) {
        logger.info(`Updated contact with ID: ${id}`);
        return { id, ...contactData, updated_at: now };
      }
      throw new Error('Contact not found or no changes made');
    } catch (error) {
      logger.error('Error updating contact:', error);
      throw error;
    }
  }

  /**
   * Format the contact data to match the frontend requirements
   * @private
   */
  _formatContact(row) {
    if (!row) return null;
    
    return {
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      fullName: `${row.first_name || ''} ${row.last_name || ''}`.trim(),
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