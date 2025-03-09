const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');

/**
 * ContactService handles all contact-related operations
 */
class ContactService {
  constructor(db, syncService) {
    this.db = db;
    this.syncService = syncService;
    this.userDataPath = app.getPath('userData');
    this.attachmentsDir = path.join(this.userDataPath, 'attachments');
  }

  /**
   * Initialize the contact service
   */
  async initialize() {
    try {
      // Ensure attachments directory exists
      this.ensureAttachmentsDirectory();
      console.log('Contact service initialized');
      return true;
    } catch (error) {
      console.error('Failed to initialize contact service:', error);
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
      // Validate required fields
      if (!contactData || !contactData.full_name) {
        throw new Error('Contact name is required');
      }
      
      // Generate ID if not provided (new contact)
      const isNewContact = !contactData.id;
      const contactId = contactData.id || crypto.randomUUID();
      const now = new Date().toISOString();
      const encrypted = contactData.encrypt !== false; // Default to true
      
      console.log('ContactService.saveContact - Input data:', JSON.stringify(contactData));
      
      // Prepare contact data
      const contact = {
        id: contactId,
        full_name: encrypted ? this.db.encrypt(contactData.full_name) : contactData.full_name,
        email: contactData.email ? (encrypted ? this.db.encrypt(contactData.email) : contactData.email) : null,
        phone: contactData.phone ? (encrypted ? this.db.encrypt(contactData.phone) : contactData.phone) : null,
        company: contactData.company ? (encrypted ? this.db.encrypt(contactData.company) : contactData.company) : null,
        job_title: contactData.job_title ? (encrypted ? this.db.encrypt(contactData.job_title) : contactData.job_title) : null,
        linkedin_url: contactData.linkedin_url || null,
        profile_image_path: contactData.profile_image_path || null,
        notes: contactData.notes ? (encrypted ? this.db.encrypt(contactData.notes) : contactData.notes) : null,
        encrypted: encrypted ? 1 : 0, // Ensure boolean is converted to integer for DuckDB
        updated_at: now
      };
      
      console.log('ContactService.saveContact - Prepared contact:', {
        id: contactId,
        full_name: contactData.full_name, // Show unencrypted value for debugging
        email: contactData.email || null,
        phone: contactData.phone || null,
        company: contactData.company || null,
        job_title: contactData.job_title || null,
        linkedin_url: contactData.linkedin_url || null,
        profile_image_path: contactData.profile_image_path || null,
        notes: contactData.notes ? 'has notes' : null, // Don't log full notes
        encrypted: encrypted ? 1 : 0,
        updated_at: now,
        created_at: isNewContact ? now : undefined
      });
      
      if (isNewContact) {
        // Insert new contact
        contact.created_at = now;
        
        // Prepare parameter array
        const insertParams = [
          contact.id,
          contact.full_name,
          contact.email,
          contact.phone,
          contact.company,
          contact.job_title,
          contact.linkedin_url,
          contact.profile_image_path,
          contact.notes,
          contact.encrypted,
          contact.created_at,
          contact.updated_at
        ];
        
        console.log('ContactService.saveContact - INSERT query with', insertParams.length, 'parameters:', 
          insertParams.map((param, index) => `Param ${index+1}: ${param === null ? 'NULL' : (typeof param)}`));
        
        await this.db.dbRun(
          `INSERT INTO contacts (
            id, full_name, email, phone, company, job_title, 
            linkedin_url, profile_image_path, notes, encrypted, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          insertParams
        );
        
        // Add to sync log
        await this.db.addToSyncLog('INSERT', 'contact', contact.id);
      } else {
        // Update existing contact
        console.log('ContactService.saveContact - UPDATE query parameters:', [
          typeof contact.full_name,
          typeof contact.email,
          typeof contact.phone,
          typeof contact.company,
          typeof contact.job_title,
          typeof contact.linkedin_url,
          typeof contact.profile_image_path,
          typeof contact.notes,
          contact.encrypted ? 1 : 0,
          typeof contact.updated_at,
          contact.id
        ]);
        
        // Prepare parameter array
        const updateParams = [
          contact.full_name,
          contact.email,
          contact.phone,
          contact.company,
          contact.job_title,
          contact.linkedin_url,
          contact.profile_image_path,
          contact.notes,
          contact.encrypted,
          contact.updated_at,
          contact.id
        ];
        
        console.log('ContactService.saveContact - UPDATE query with', updateParams.length, 'parameters:', 
          updateParams.map((param, index) => `Param ${index+1}: ${param === null ? 'NULL' : (typeof param)}`));
        
        await this.db.dbRun(
          `UPDATE contacts SET
            full_name = ?,
            email = ?,
            phone = ?,
            company = ?,
            job_title = ?,
            linkedin_url = ?,
            profile_image_path = ?,
            notes = ?,
            encrypted = ?,
            updated_at = ?
          WHERE id = ?`,
          updateParams
        );
        
        // Add to sync log
        await this.db.addToSyncLog('UPDATE', 'contact', contact.id);
      }
      
      // If sync service is available, trigger sync
      if (this.syncService) {
        this.syncService.sync().catch(error => {
          console.error('Error during sync after contact save:', error);
        });
      }
      
      return this.getContact(contact.id);
    } catch (error) {
      console.error('Error saving contact:', error);
      console.error('Contact data that caused the error:', JSON.stringify({
        ...contactData,
        // Don't log the actual notes content for privacy
        notes: contactData.notes ? '(notes content omitted)' : null
      }));
      throw error;
    }
  }

  /**
   * Get all contacts
   * @returns {Promise<Array>} - List of contacts
   */
  async getContacts() {
    try {
      const contacts = await this.db.dbAll('SELECT * FROM contacts ORDER BY full_name');
      
      // Decrypt sensitive data
      return contacts.map(contact => {
        if (contact.encrypted) {
          return {
            ...contact,
            full_name: this.db.decrypt(contact.full_name),
            email: contact.email ? this.db.decrypt(contact.email) : null,
            phone: contact.phone ? this.db.decrypt(contact.phone) : null,
            company: contact.company ? this.db.decrypt(contact.company) : null,
            job_title: contact.job_title ? this.db.decrypt(contact.job_title) : null,
            notes: contact.notes ? this.db.decrypt(contact.notes) : null
          };
        }
        return contact;
      });
    } catch (error) {
      console.error('Error getting contacts:', error);
      return [];
    }
  }

  /**
   * Get a single contact by ID
   * @param {string} contactId - Contact ID
   * @returns {Promise<Object>} - Contact data
   */
  async getContact(contactId) {
    try {
      const contact = await this.db.dbGet('SELECT * FROM contacts WHERE id = ?', [contactId]);
      
      if (!contact) {
        return null;
      }
      
      // Decrypt sensitive data
      if (contact.encrypted) {
        return {
          ...contact,
          full_name: this.db.decrypt(contact.full_name),
          email: contact.email ? this.db.decrypt(contact.email) : null,
          phone: contact.phone ? this.db.decrypt(contact.phone) : null,
          company: contact.company ? this.db.decrypt(contact.company) : null,
          job_title: contact.job_title ? this.db.decrypt(contact.job_title) : null,
          notes: contact.notes ? this.db.decrypt(contact.notes) : null
        };
      }
      
      return contact;
    } catch (error) {
      console.error(`Error getting contact ${contactId}:`, error);
      return null;
    }
  }

  /**
   * Delete a contact
   * @param {string} contactId - Contact ID
   * @returns {Promise<boolean>} - Success status
   */
  async deleteContact(contactId) {
    try {
      // Begin transaction
      await this.db.dbRun('BEGIN TRANSACTION');
      
      try {
        // Get attachments to delete files
        const attachments = await this.getContactAttachments(contactId);
        
        // Delete related notes
        await this.db.dbRun('DELETE FROM notes WHERE contact_id = ?', [contactId]);
        
        // Delete related reminders
        await this.db.dbRun('DELETE FROM reminders WHERE contact_id = ?', [contactId]);
        
        // Delete attachments records
        await this.db.dbRun('DELETE FROM attachments WHERE contact_id = ?', [contactId]);
        
        // Delete the contact
        await this.db.dbRun('DELETE FROM contacts WHERE id = ?', [contactId]);
        
        // Add to sync log
        await this.db.addToSyncLog('DELETE', 'contact', contactId);
        
        // Delete attachment files
        for (const attachment of attachments) {
          if (attachment.file_path) {
            const filePath = path.join(this.userDataPath, attachment.file_path);
            if (fs.existsSync(filePath)) {
              fs.unlinkSync(filePath);
            }
          }
        }
        
        // Commit transaction
        await this.db.dbRun('COMMIT');
        
        // If sync service is available, trigger sync
        if (this.syncService) {
          this.syncService.sync().catch(error => {
            console.error('Error during sync after contact delete:', error);
          });
        }
        
        return true;
      } catch (error) {
        // Rollback transaction on error
        await this.db.dbRun('ROLLBACK');
        throw error;
      }
    } catch (error) {
      console.error(`Error deleting contact ${contactId}:`, error);
      return false;
    }
  }

  /**
   * Search contacts
   * @param {string} query - Search query
   * @returns {Promise<Array>} - Search results
   */
  async searchContacts(query) {
    try {
      if (!query || query.trim() === '') {
        return this.getContacts();
      }
      
      // This is a simplified search since we need to decrypt data first
      // In a real implementation, you might use full-text search capabilities
      const contacts = await this.getContacts();
      
      const searchTerms = query.toLowerCase().split(' ');
      
      return contacts.filter(contact => {
        for (const term of searchTerms) {
          if (
            (contact.full_name && contact.full_name.toLowerCase().includes(term)) ||
            (contact.email && contact.email.toLowerCase().includes(term)) ||
            (contact.phone && contact.phone.toLowerCase().includes(term)) ||
            (contact.company && contact.company.toLowerCase().includes(term)) ||
            (contact.job_title && contact.job_title.toLowerCase().includes(term)) ||
            (contact.notes && contact.notes.toLowerCase().includes(term))
          ) {
            return true;
          }
        }
        return false;
      });
    } catch (error) {
      console.error('Error searching contacts:', error);
      return [];
    }
  }

  /**
   * Get recent contacts (last updated)
   * @param {number} limit - Maximum number of contacts to return
   * @returns {Promise<Array>} - Recent contacts
   */
  async getRecentContacts(limit = 5) {
    try {
      const contacts = await this.db.dbAll(
        'SELECT * FROM contacts ORDER BY updated_at DESC LIMIT ?',
        [limit]
      );
      
      // Decrypt sensitive data
      return contacts.map(contact => {
        if (contact.encrypted) {
          return {
            ...contact,
            full_name: this.db.decrypt(contact.full_name),
            email: contact.email ? this.db.decrypt(contact.email) : null,
            phone: contact.phone ? this.db.decrypt(contact.phone) : null,
            company: contact.company ? this.db.decrypt(contact.company) : null,
            job_title: contact.job_title ? this.db.decrypt(contact.job_title) : null,
            notes: contact.notes ? this.db.decrypt(contact.notes) : null
          };
        }
        return contact;
      });
    } catch (error) {
      console.error('Error getting recent contacts:', error);
      return [];
    }
  }

  /**
   * Add a note to a contact
   * @param {string} contactId - Contact ID
   * @param {Object} noteData - Note data
   * @returns {Promise<Object>} - Saved note
   */
  async addNote(contactId, noteData) {
    try {
      // Verify contact exists
      const contact = await this.getContact(contactId);
      if (!contact) {
        throw new Error(`Contact not found: ${contactId}`);
      }
      
      const noteId = noteData.id || crypto.randomUUID();
      const now = new Date().toISOString();
      const encrypted = noteData.encrypt !== false; // Default to true
      
      // Prepare note data
      const note = {
        id: noteId,
        contact_id: contactId,
        title: noteData.title ? (encrypted ? this.db.encrypt(noteData.title) : noteData.title) : null,
        content: encrypted ? this.db.encrypt(noteData.content) : noteData.content,
        encrypted: encrypted,
        created_at: now,
        updated_at: now
      };
      
      // Insert note
      await this.db.dbRun(
        `INSERT INTO notes (
          id, contact_id, title, content, encrypted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          note.id,
          note.contact_id,
          note.title,
          note.content,
          note.encrypted ? 1 : 0,
          note.created_at,
          note.updated_at
        ]
      );
      
      // Update contact's updated_at timestamp
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?',
        [now, contactId]
      );
      
      // Add to sync log
      await this.db.addToSyncLog('INSERT', 'note', note.id);
      
      // If sync service is available, trigger sync
      if (this.syncService) {
        this.syncService.sync().catch(error => {
          console.error('Error during sync after note add:', error);
        });
      }
      
      return this.getNote(note.id);
    } catch (error) {
      console.error('Error adding note:', error);
      throw error;
    }
  }

  /**
   * Get a note by ID
   * @param {string} noteId - Note ID
   * @returns {Promise<Object>} - Note data
   */
  async getNote(noteId) {
    try {
      const note = await this.db.dbGet('SELECT * FROM notes WHERE id = ?', [noteId]);
      
      if (!note) {
        return null;
      }
      
      // Decrypt sensitive data
      if (note.encrypted) {
        return {
          ...note,
          title: note.title ? this.db.decrypt(note.title) : null,
          content: this.db.decrypt(note.content)
        };
      }
      
      return note;
    } catch (error) {
      console.error(`Error getting note ${noteId}:`, error);
      return null;
    }
  }

  /**
   * Update a note
   * @param {string} noteId - Note ID
   * @param {Object} noteData - Updated note data
   * @returns {Promise<Object>} - Updated note
   */
  async updateNote(noteId, noteData) {
    try {
      // Verify note exists
      const existingNote = await this.getNote(noteId);
      if (!existingNote) {
        throw new Error(`Note not found: ${noteId}`);
      }
      
      const now = new Date().toISOString();
      const encrypted = noteData.encrypt !== false;
      
      // Prepare note data
      const note = {
        title: noteData.title ? (encrypted ? this.db.encrypt(noteData.title) : noteData.title) : null,
        content: encrypted ? this.db.encrypt(noteData.content) : noteData.content,
        encrypted: encrypted,
        updated_at: now
      };
      
      // Update note
      await this.db.dbRun(
        `UPDATE notes SET
          title = ?,
          content = ?,
          encrypted = ?,
          updated_at = ?
        WHERE id = ?`,
        [
          note.title,
          note.content,
          note.encrypted ? 1 : 0,
          note.updated_at,
          noteId
        ]
      );
      
      // Update contact's updated_at timestamp
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?',
        [now, existingNote.contact_id]
      );
      
      // Add to sync log
      await this.db.addToSyncLog('UPDATE', 'note', noteId);
      
      // If sync service is available, trigger sync
      if (this.syncService) {
        this.syncService.sync().catch(error => {
          console.error('Error during sync after note update:', error);
        });
      }
      
      return this.getNote(noteId);
    } catch (error) {
      console.error(`Error updating note ${noteId}:`, error);
      throw error;
    }
  }

  /**
   * Delete a note
   * @param {string} noteId - Note ID
   * @returns {Promise<boolean>} - Success status
   */
  async deleteNote(noteId) {
    try {
      // Verify note exists and get contact ID
      const note = await this.getNote(noteId);
      if (!note) {
        return false;
      }
      
      const contactId = note.contact_id;
      const now = new Date().toISOString();
      
      // Delete note
      await this.db.dbRun('DELETE FROM notes WHERE id = ?', [noteId]);
      
      // Update contact's updated_at timestamp
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?',
        [now, contactId]
      );
      
      // Add to sync log
      await this.db.addToSyncLog('DELETE', 'note', noteId);
      
      // If sync service is available, trigger sync
      if (this.syncService) {
        this.syncService.sync().catch(error => {
          console.error('Error during sync after note delete:', error);
        });
      }
      
      return true;
    } catch (error) {
      console.error(`Error deleting note ${noteId}:`, error);
      return false;
    }
  }

  /**
   * Get notes for a contact
   * @param {string} contactId - Contact ID
   * @returns {Promise<Array>} - Contact notes
   */
  async getContactNotes(contactId) {
    try {
      const notes = await this.db.dbAll(
        'SELECT * FROM notes WHERE contact_id = ? ORDER BY created_at DESC',
        [contactId]
      );
      
      // Decrypt sensitive data
      return notes.map(note => {
        if (note.encrypted) {
          return {
            ...note,
            title: note.title ? this.db.decrypt(note.title) : null,
            content: this.db.decrypt(note.content)
          };
        }
        return note;
      });
    } catch (error) {
      console.error(`Error getting notes for contact ${contactId}:`, error);
      return [];
    }
  }

  /**
   * Add a reminder for a contact
   * @param {string} contactId - Contact ID
   * @param {Object} reminderData - Reminder data
   * @returns {Promise<Object>} - Saved reminder
   */
  async addReminder(contactId, reminderData) {
    try {
      // Verify contact exists
      const contact = await this.getContact(contactId);
      if (!contact) {
        throw new Error(`Contact not found: ${contactId}`);
      }
      
      const reminderId = reminderData.id || crypto.randomUUID();
      const now = new Date().toISOString();
      const encrypted = reminderData.encrypt !== false; // Default to true
      
      // Prepare reminder data
      const reminder = {
        id: reminderId,
        contact_id: contactId,
        title: encrypted ? this.db.encrypt(reminderData.title) : reminderData.title,
        description: reminderData.description ? 
          (encrypted ? this.db.encrypt(reminderData.description) : reminderData.description) : null,
        due_date: reminderData.due_date,
        completed: reminderData.completed || false,
        encrypted: encrypted,
        created_at: now,
        updated_at: now
      };
      
      // Insert reminder
      await this.db.dbRun(
        `INSERT INTO reminders (
          id, contact_id, title, description, due_date, completed,
          encrypted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          reminder.id,
          reminder.contact_id,
          reminder.title,
          reminder.description,
          reminder.due_date,
          reminder.completed ? 1 : 0,
          reminder.encrypted ? 1 : 0,
          reminder.created_at,
          reminder.updated_at
        ]
      );
      
      // Update contact's updated_at timestamp
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?',
        [now, contactId]
      );
      
      // Add to sync log
      await this.db.addToSyncLog('INSERT', 'reminder', reminder.id);
      
      // If sync service is available, trigger sync
      if (this.syncService) {
        this.syncService.sync().catch(error => {
          console.error('Error during sync after reminder add:', error);
        });
      }
      
      return this.getReminder(reminder.id);
    } catch (error) {
      console.error('Error adding reminder:', error);
      throw error;
    }
  }

  /**
   * Get a reminder by ID
   * @param {string} reminderId - Reminder ID
   * @returns {Promise<Object>} - Reminder data
   */
  async getReminder(reminderId) {
    try {
      const reminder = await this.db.dbGet('SELECT * FROM reminders WHERE id = ?', [reminderId]);
      
      if (!reminder) {
        return null;
      }
      
      // Decrypt sensitive data
      if (reminder.encrypted) {
        return {
          ...reminder,
          title: this.db.decrypt(reminder.title),
          description: reminder.description ? this.db.decrypt(reminder.description) : null,
          completed: reminder.completed === 1
        };
      }
      
      // Convert completed from integer to boolean
      return {
        ...reminder,
        completed: reminder.completed === 1
      };
    } catch (error) {
      console.error(`Error getting reminder ${reminderId}:`, error);
      return null;
    }
  }

  /**
   * Update a reminder
   * @param {string} reminderId - Reminder ID
   * @param {Object} reminderData - Updated reminder data
   * @returns {Promise<Object>} - Updated reminder
   */
  async updateReminder(reminderId, reminderData) {
    try {
      // Verify reminder exists
      const existingReminder = await this.getReminder(reminderId);
      if (!existingReminder) {
        throw new Error(`Reminder not found: ${reminderId}`);
      }
      
      const now = new Date().toISOString();
      const encrypted = reminderData.encrypt !== false;
      
      // Prepare reminder data
      const reminder = {
        title: reminderData.title ? 
          (encrypted ? this.db.encrypt(reminderData.title) : reminderData.title) : existingReminder.title,
        description: reminderData.description !== undefined ?
          (reminderData.description ? 
            (encrypted ? this.db.encrypt(reminderData.description) : reminderData.description) : null) : 
          existingReminder.description,
        due_date: reminderData.due_date || existingReminder.due_date,
        completed: reminderData.completed !== undefined ? reminderData.completed : existingReminder.completed,
        encrypted: encrypted,
        updated_at: now
      };
      
      // Update reminder
      await this.db.dbRun(
        `UPDATE reminders SET
          title = ?,
          description = ?,
          due_date = ?,
          completed = ?,
          encrypted = ?,
          updated_at = ?
        WHERE id = ?`,
        [
          reminder.title,
          reminder.description,
          reminder.due_date,
          reminder.completed ? 1 : 0,
          reminder.encrypted ? 1 : 0,
          reminder.updated_at,
          reminderId
        ]
      );
      
      // Update contact's updated_at timestamp
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?',
        [now, existingReminder.contact_id]
      );
      
      // Add to sync log
      await this.db.addToSyncLog('UPDATE', 'reminder', reminderId);
      
      // If sync service is available, trigger sync
      if (this.syncService) {
        this.syncService.sync().catch(error => {
          console.error('Error during sync after reminder update:', error);
        });
      }
      
      return this.getReminder(reminderId);
    } catch (error) {
      console.error(`Error updating reminder ${reminderId}:`, error);
      throw error;
    }
  }

  /**
   * Delete a reminder
   * @param {string} reminderId - Reminder ID
   * @returns {Promise<boolean>} - Success status
   */
  async deleteReminder(reminderId) {
    try {
      // Verify reminder exists and get contact ID
      const reminder = await this.getReminder(reminderId);
      if (!reminder) {
        return false;
      }
      
      const contactId = reminder.contact_id;
      const now = new Date().toISOString();
      
      // Delete reminder
      await this.db.dbRun('DELETE FROM reminders WHERE id = ?', [reminderId]);
      
      // Update contact's updated_at timestamp
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?',
        [now, contactId]
      );
      
      // Add to sync log
      await this.db.addToSyncLog('DELETE', 'reminder', reminderId);
      
      // If sync service is available, trigger sync
      if (this.syncService) {
        this.syncService.sync().catch(error => {
          console.error('Error during sync after reminder delete:', error);
        });
      }
      
      return true;
    } catch (error) {
      console.error(`Error deleting reminder ${reminderId}:`, error);
      return false;
    }
  }

  /**
   * Get reminders for a contact
   * @param {string} contactId - Contact ID
   * @returns {Promise<Array>} - Contact reminders
   */
  async getContactReminders(contactId) {
    try {
      const reminders = await this.db.dbAll(
        'SELECT * FROM reminders WHERE contact_id = ? ORDER BY due_date ASC',
        [contactId]
      );
      
      // Decrypt sensitive data and convert completed to boolean
      return reminders.map(reminder => {
        if (reminder.encrypted) {
          return {
            ...reminder,
            title: this.db.decrypt(reminder.title),
            description: reminder.description ? this.db.decrypt(reminder.description) : null,
            completed: reminder.completed === 1
          };
        }
        return {
          ...reminder,
          completed: reminder.completed === 1
        };
      });
    } catch (error) {
      console.error(`Error getting reminders for contact ${contactId}:`, error);
      return [];
    }
  }

  /**
   * Get upcoming reminders
   * @param {number} limit - Maximum number of reminders to return
   * @returns {Promise<Array>} - Upcoming reminders
   */
  async getUpcomingReminders(limit = 10) {
    try {
      const now = new Date().toISOString();
      
      const reminders = await this.db.dbAll(
        `SELECT r.*, c.full_name as contact_name
         FROM reminders r
         JOIN contacts c ON r.contact_id = c.id
         WHERE r.due_date >= ? AND r.completed = 0
         ORDER BY r.due_date ASC
         LIMIT ?`,
        [now, limit]
      );
      
      // Decrypt sensitive data
      return reminders.map(reminder => {
        const decryptedReminder = {
          ...reminder,
          title: reminder.encrypted ? this.db.decrypt(reminder.title) : reminder.title,
          description: reminder.description && reminder.encrypted ? 
            this.db.decrypt(reminder.description) : reminder.description,
          contact_name: reminder.contact_name && reminder.encrypted ? 
            this.db.decrypt(reminder.contact_name) : reminder.contact_name,
          completed: reminder.completed === 1
        };
        
        return decryptedReminder;
      });
    } catch (error) {
      console.error('Error getting upcoming reminders:', error);
      return [];
    }
  }

  /**
   * Add an attachment to a contact
   * @param {string} contactId - Contact ID
   * @param {Object} attachmentData - Attachment data
   * @returns {Promise<Object>} - Saved attachment
   */
  async addAttachment(contactId, attachmentData) {
    try {
      // Verify contact exists
      const contact = await this.getContact(contactId);
      if (!contact) {
        throw new Error(`Contact not found: ${contactId}`);
      }
      
      const attachmentId = attachmentData.id || crypto.randomUUID();
      const now = new Date().toISOString();
      
      // Save the file
      let filePath = null;
      if (attachmentData.fileBuffer) {
        const fileName = `${attachmentId}-${attachmentData.fileName}`;
        filePath = path.join('attachments', fileName);
        const fullPath = path.join(this.attachmentsDir, fileName);
        
        fs.writeFileSync(fullPath, attachmentData.fileBuffer);
      }
      
      // Prepare attachment data
      const attachment = {
        id: attachmentId,
        contact_id: contactId,
        file_name: attachmentData.fileName,
        file_path: filePath,
        file_type: attachmentData.fileType,
        file_size: attachmentData.fileSize,
        description: attachmentData.description || null,
        created_at: now,
        updated_at: now
      };
      
      // Insert attachment
      await this.db.dbRun(
        `INSERT INTO attachments (
          id, contact_id, file_name, file_path, file_type, 
          file_size, description, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          attachment.id,
          attachment.contact_id,
          attachment.file_name,
          attachment.file_path,
          attachment.file_type,
          attachment.file_size,
          attachment.description,
          attachment.created_at,
          attachment.updated_at
        ]
      );
      
      // Update contact's updated_at timestamp
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?',
        [now, contactId]
      );
      
      // Add to sync log
      await this.db.addToSyncLog('INSERT', 'attachment', attachment.id);
      
      // If sync service is available, trigger sync
      if (this.syncService) {
        this.syncService.sync().catch(error => {
          console.error('Error during sync after attachment add:', error);
        });
      }
      
      return this.getAttachment(attachment.id);
    } catch (error) {
      console.error('Error adding attachment:', error);
      throw error;
    }
  }

  /**
   * Get an attachment by ID
   * @param {string} attachmentId - Attachment ID
   * @returns {Promise<Object>} - Attachment data
   */
  async getAttachment(attachmentId) {
    try {
      const attachment = await this.db.dbGet('SELECT * FROM attachments WHERE id = ?', [attachmentId]);
      
      if (!attachment) {
        return null;
      }
      
      return attachment;
    } catch (error) {
      console.error(`Error getting attachment ${attachmentId}:`, error);
      return null;
    }
  }

  /**
   * Delete an attachment
   * @param {string} attachmentId - Attachment ID
   * @returns {Promise<boolean>} - Success status
   */
  async deleteAttachment(attachmentId) {
    try {
      // Verify attachment exists and get contact ID
      const attachment = await this.getAttachment(attachmentId);
      if (!attachment) {
        return false;
      }
      
      const contactId = attachment.contact_id;
      const now = new Date().toISOString();
      
      // Delete the file if it exists
      if (attachment.file_path) {
        const filePath = path.join(this.userDataPath, attachment.file_path);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
      
      // Delete attachment record
      await this.db.dbRun('DELETE FROM attachments WHERE id = ?', [attachmentId]);
      
      // Update contact's updated_at timestamp
      await this.db.dbRun(
        'UPDATE contacts SET updated_at = ? WHERE id = ?',
        [now, contactId]
      );
      
      // Add to sync log
      await this.db.addToSyncLog('DELETE', 'attachment', attachmentId);
      
      // If sync service is available, trigger sync
      if (this.syncService) {
        this.syncService.sync().catch(error => {
          console.error('Error during sync after attachment delete:', error);
        });
      }
      
      return true;
    } catch (error) {
      console.error(`Error deleting attachment ${attachmentId}:`, error);
      return false;
    }
  }

  /**
   * Get attachments for a contact
   * @param {string} contactId - Contact ID
   * @returns {Promise<Array>} - Contact attachments
   */
  async getContactAttachments(contactId) {
    try {
      const attachments = await this.db.dbAll(
        'SELECT * FROM attachments WHERE contact_id = ? ORDER BY created_at DESC',
        [contactId]
      );
      
      return attachments;
    } catch (error) {
      console.error(`Error getting attachments for contact ${contactId}:`, error);
      return [];
    }
  }

  /**
   * Get attachment file
   * @param {string} attachmentId - Attachment ID
   * @returns {Promise<Buffer>} - File buffer
   */
  async getAttachmentFile(attachmentId) {
    try {
      const attachment = await this.getAttachment(attachmentId);
      
      if (!attachment || !attachment.file_path) {
        return null;
      }
      
      const filePath = path.join(this.userDataPath, attachment.file_path);
      
      if (!fs.existsSync(filePath)) {
        return null;
      }
      
      return fs.readFileSync(filePath);
    } catch (error) {
      console.error(`Error getting attachment file ${attachmentId}:`, error);
      return null;
    }
  }
}

module.exports = ContactService; 