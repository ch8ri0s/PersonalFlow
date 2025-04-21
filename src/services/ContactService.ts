import * as fs from 'fs/promises';
import * as fsSync from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { app } from 'electron';
import { Contact } from '../types/database';
import { SyncService } from '../types/services';
import { sqlEscape, serializeForStorage, deserializeFromStorage } from '../utils/dbHelpers';
import { logger } from '../utils/logger';
import type { ServiceResult } from '../types/services';

/**
 * Interface representing a database service
 */
interface DatabaseService {
  dbRun(query: string, params?: any[]): Promise<any>;
  dbGet(query: string, params?: any[]): Promise<any>;
  dbAll(query: string, params?: any[]): Promise<any[]>;
}

/**
 * ContactService handles all contact-related operations
 */
class ContactService {
  private db: DatabaseService;
  private syncService?: any;
  private attachmentsDir: string;
  private initialized: boolean;
  private userService?: any;
  private organizationService?: any;

  constructor(db: DatabaseService, syncService?: any) {
    this.db = db;
    this.syncService = syncService;
    this.attachmentsDir = path.join(app.getPath('userData'), 'attachments');
    this.initialized = false;
  }

  /**
   * Initialize the contact service
   */
  async initialize(): Promise<boolean> {
    try {
      await this.initializeTable();
      await this.migrateSchema();
      this.initialized = true;
      logger.info('Contact service initialized');
      return true;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error initializing ContactService:', { message: errorMessage });
      this.initialized = false;
      throw error;
    }
  }

  async initializeTable(): Promise<boolean> {
    try {
      // Create contacts table if it doesn't exist (include user_id and org_id)
      await this.db.dbRun(`
        CREATE TABLE IF NOT EXISTS contacts (
          id TEXT PRIMARY KEY,
          user_id TEXT,
          org_id TEXT,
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
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error initializing contacts table:', { message: errorMessage });
      throw error;
    }
  }

  /**
   * Migrate database schema to add missing columns
   */
  async migrateSchema(): Promise<boolean> {
    try {
      // Check what columns exist
      const tableInfo = await this.db.dbAll("PRAGMA table_info(contacts)");
      const columns = tableInfo.map(col => col.name);
      
      // Add missing columns if they don't exist (including user/org ownership)
      const requiredColumns: Record<string, string> = {
        'user_id': 'TEXT',
        'org_id': 'TEXT',
        'company': 'TEXT',
        'notes': 'TEXT',
        'linkedin': 'TEXT',
        'twitter': 'TEXT',
        'website': 'TEXT',
        'job_title': 'TEXT'
      };
      
      for (const [column, type] of Object.entries(requiredColumns)) {
        if (!columns.includes(column)) {
          logger.info(`Adding missing ${column} column to contacts table`);
          await this.db.dbRun(`ALTER TABLE contacts ADD COLUMN ${column} ${type}`);
        }
      }
      
      return true;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error migrating schema:', { message: errorMessage });
      throw error;
    }
  }

  /**
   * Ensure attachments directory exists
   */
  async ensureAttachmentsDirectory(): Promise<void> {
    try {
      // Check if directory exists using fsSync.existsSync to avoid try/catch
      if (!fsSync.existsSync(this.attachmentsDir)) {
        await fs.mkdir(this.attachmentsDir, { recursive: true });
        await logger.infoAsync('Created attachments directory', { dir: this.attachmentsDir });
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      await logger.errorAsync('Error creating attachments directory:', { message: errorMessage, dir: this.attachmentsDir });
      // We don't throw the error here as this is not a critical failure
      // Just log it and let the app continue
    }
  }

  /**
   * Create or update a contact
   * @param contactData - Contact data
   * @returns Saved contact
   */
  async saveContact(contactData: any): Promise<any> {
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
        this.syncService.sync().catch((error: Error) => {
          logger.error('Error during sync after contact save:', error);
        });
      }
      
      return this.getContact(contactId);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error saving contact:', { message: errorMessage });
      throw error;
    }
  }

  /**
   * Get all contacts
   * @param filters - Optional filters
   * @returns List of contacts
   */
  async getContacts(filters: Record<string, any> = {}): Promise<{ contacts: any[] }> {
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

      let userId = user_id;
      let orgId = org_id;

      // If user_id or org_id not provided, try to get current user/org
      if (!userId || !orgId) {
        try {
          if (!userId && this.userService) {
            const currentUser = await this.userService.getCurrentUser();
            if (currentUser?.id) {
              userId = currentUser.id;
              logger.info('Using current user ID for contacts query:', userId);
            } else {
              logger.warn('No current user found and no user_id provided');
            }
          }
          
          if (!orgId && this.organizationService) {
            const currentOrg = await this.organizationService.getCurrentOrganization();
            if (currentOrg?.id) {
              orgId = currentOrg.id;
              logger.info('Using current organization ID for contacts query:', orgId);
            } else {
              // Fallback to user's default org if available
              const currentUser = userId ? await this.userService?.getUserById(userId) : null;
              if (currentUser?.default_org_id) {
                orgId = currentUser.default_org_id;
                logger.info('Using default organization ID from user for contacts query:', orgId);
              } else {
                logger.warn('No current organization found and no org_id provided');
              }
            }
          }
        } catch (error) {
          logger.warn('Error getting current user/organization:', { error });
        }
      }

      // If we still don't have both user_id and org_id, return empty array to avoid errors
      if (!userId || !orgId) {
        logger.warn('Returning empty contacts array due to missing user_id or org_id');
        return { contacts: [] };
      }

      let query = `
        SELECT * FROM contacts 
        WHERE user_id = ? AND org_id = ?
      `;
      let params: any[] = [userId, orgId];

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

      const contacts = await this.db.dbAll(query, params);
      logger.info(`Retrieved ${contacts.length} contacts`);
      
      return { contacts };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error getting contacts:', { message: errorMessage });
      throw error;
    }
  }

  /**
   * Get a contact by ID
   * @param contactId - Contact ID
   * @returns Contact object
   */
  async getContactById(contactId: string): Promise<any> {
    return this.getContact(contactId);
  }

  /**
   * Get a contact by ID (internal implementation)
   * @param contactId - Contact ID
   * @returns Contact object
   */
  async getContact(contactId: string): Promise<any> {
    try {
      const contact = await this.db.dbGet('SELECT * FROM contacts WHERE id = ?', [contactId]);
      return this._formatContact(contact);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error(`Error getting contact with ID ${contactId}:`, { message: errorMessage });
      return null;
    }
  }

  /**
   * Delete a contact
   * @param contactId - Contact ID
   * @returns Success flag
   */
  async deleteContact(contactId: string): Promise<boolean> {
    try {
      logger.info(`Attempting to delete contact with ID: ${contactId}`);
      
      // Delete the contact record - notes and reminders will be deleted through CASCADE
      const result = await this.db.dbRun('DELETE FROM contacts WHERE id = ?', [contactId]);
      
      // Check if any rows were affected
      if (result && result.changes > 0) {
        logger.info(`Contact with ID ${contactId} successfully deleted (${result.changes} rows affected)`);
        return true;
      } else {
        logger.warn(`No contact found with ID ${contactId} to delete`);
        throw new Error(`Contact with ID ${contactId} not found`);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error(`Error deleting contact with ID ${contactId}:`, { message: errorMessage });
      throw error; // Re-throw the error so the IPC handler can catch it
    }
  }

  /**
   * Search contacts based on a query string
   * @param query - Search query
   * @returns List of matching contacts
   */
  async searchContacts(query: string): Promise<any[]> {
    try {
      if (!query || query.trim() === '') {
        const contacts = await this.getContacts();
        return contacts.contacts;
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
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error searching contacts:', { message: errorMessage });
      return [];
    }
  }

  /**
   * Get recent contacts
   * @param limit - Maximum number of contacts to return
   * @returns List of recent contacts
   */
  async getRecentContacts(limit: number = 5): Promise<any[]> {
    try {
      // Get all contacts and sort by updated_at in descending order
      const contacts = await this.db.dbAll(`
        SELECT * FROM contacts 
        ORDER BY updated_at DESC 
        LIMIT ?
      `, [limit]);
      
      return contacts || [];
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error getting recent contacts:', { message: errorMessage });
      return [];
    }
  }

  /**
   * Add a note to a contact
   * @param contactId - Contact ID
   * @param noteData - Note data
   * @returns Created note
   */
  async addNote(contactId: string, noteData: any): Promise<any> {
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
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error adding note:', { message: errorMessage });
      throw error;
    }
  }
  
  /**
   * Get a note by ID
   * @param noteId - Note ID
   * @returns Note object
   */
  async getNote(noteId: string): Promise<any> {
    try {
      return await this.db.dbGet('SELECT * FROM notes WHERE id = ?', [noteId]);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error(`Error getting note with ID ${noteId}:`, { message: errorMessage });
      return null;
    }
  }

  /**
   * Update a note
   * @param noteId - Note ID
   * @param noteData - Note data
   * @returns Updated note
   */
  async updateNote(noteId: string, noteData: any): Promise<any> {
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
      logger.error('Error updating note:', { error });
      throw error;
    }
  }
  
  /**
   * Delete a note
   * @param noteId - Note ID
   * @returns Success flag
   */
  async deleteNote(noteId: string): Promise<boolean> {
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
      logger.error(`Error deleting note with ID ${noteId}:`, { error });
      return false;
    }
  }
  
  /**
   * Get all notes for a contact
   * @param contactId - Contact ID
   * @returns List of notes
   */
  async getContactNotes(contactId: string): Promise<any[]> {
    try {
      return await this.db.dbAll(`
        SELECT * FROM notes 
        WHERE contact_id = ? 
        ORDER BY updated_at DESC
      `, [contactId]);
    } catch (error) {
      logger.error(`Error getting notes for contact ${contactId}:`, { error });
      return [];
    }
  }
  
  /**
   * Add a reminder for a contact
   * @param contactId - Contact ID
   * @param reminderData - Reminder data
   * @returns Created reminder
   */
  async addReminder(contactId: string, reminderData: any): Promise<any> {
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
      logger.error('Error adding reminder:', { error });
      throw error;
    }
  }
  
  /**
   * Get a reminder by ID
   * @param reminderId - Reminder ID
   * @returns Reminder object
   */
  async getReminder(reminderId: string): Promise<any> {
    try {
      return await this.db.dbGet('SELECT * FROM reminders WHERE id = ?', [reminderId]);
    } catch (error) {
      logger.error(`Error getting reminder with ID ${reminderId}:`, { error });
      return null;
    }
  }
  
  /**
   * Update a reminder
   * @param reminderId - Reminder ID
   * @param reminderData - Reminder data
   * @returns Updated reminder
   */
  async updateReminder(reminderId: string, reminderData: any): Promise<any> {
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
      logger.error('Error updating reminder:', { error });
      throw error;
    }
  }
  
  /**
   * Delete a reminder
   * @param reminderId - Reminder ID
   * @returns Success flag
   */
  async deleteReminder(reminderId: string): Promise<boolean> {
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
      logger.error(`Error deleting reminder with ID ${reminderId}:`, { error });
      return false;
    }
  }
  
  /**
   * Get all reminders for a contact
   * @param contactId - Contact ID
   * @returns List of reminders
   */
  async getContactReminders(contactId: string): Promise<any[]> {
    try {
      return await this.db.dbAll(`
        SELECT * FROM reminders 
        WHERE contact_id = ? 
        ORDER BY reminder_date ASC
      `, [contactId]);
    } catch (error) {
      logger.error(`Error getting reminders for contact ${contactId}:`, { error });
      return [];
    }
  }
  
  /**
   * Get upcoming reminders
   * @param limit - Maximum number of reminders to return
   * @returns List of reminders
   */
  async getUpcomingReminders(limit: number = 10): Promise<any[]> {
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
      logger.error('Error getting upcoming reminders:', { error });
      return [];
    }
  }

  /**
   * Get all notes for a contact
   * @param contactId - Contact ID
   * @returns List of notes
   */
  async getNotesByContactId(contactId: string): Promise<any[]> {
    return this.getContactNotes(contactId);
  }

  async createContact(contactData: {
    user_id: string;
    org_id: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    company?: string;
    jobTitle?: string;
    notes?: string;
    linkedin?: string;
    twitter?: string;
    website?: string;
  }): Promise<any> {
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
          id, user_id, org_id, first_name, last_name, email, phone, company, job_title, notes, linkedin, twitter, website, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          contactData.user_id,
          contactData.org_id,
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
      logger.error('Error creating contact:', { error });
      throw error;
    }
  }

  async updateContact(contactData: {
    id: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    company?: string;
    jobTitle?: string;
    notes?: string;
    linkedin?: string;
    twitter?: string;
    website?: string;
  }): Promise<any> {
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
      logger.error('Error updating contact:', { error });
      throw error;
    }
  }

  // Format the contact data to match the frontend requirements
  private _formatContact(row: any): any {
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

  // Expose CRUD interface methods for IPC handlers
  async getAll(): Promise<any[]> {
    const { contacts } = await this.getContacts();
    return contacts;
  }

  async getById(id: string): Promise<any> {
    return this.getContactById(id);
  }

  async getByUser(userId: string): Promise<any[]> {
    const rows = await this.db.dbAll(`
      SELECT * FROM contacts WHERE user_id = ? ORDER BY created_at DESC
    `, [userId]);
    return rows.map(r => this._formatContact(r));
  }

  async getByOrg(orgId: string): Promise<any[]> {
    const rows = await this.db.dbAll(`
      SELECT * FROM contacts WHERE org_id = ? ORDER BY created_at DESC
    `, [orgId]);
    return rows.map(r => this._formatContact(r));
  }

  async search(query: string): Promise<any[]> {
    return this.searchContacts(query);
  }

  async create(contactData: any): Promise<ServiceResult<any>> {
    try {
      const data = await this.createContact(contactData);
      return { success: true, data };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  async update(id: string, contactData: any): Promise<ServiceResult<any>> {
    try {
      const data = await this.updateContact({ id, ...contactData });
      return { success: true, data };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  async delete(id: string): Promise<ServiceResult<boolean>> {
    try {
      const success = await this.deleteContact(id);
      return { success: true, data: success };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }
}

export default ContactService; 