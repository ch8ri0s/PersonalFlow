// src/services/ContactService.mjs

import path from 'path';
import crypto from 'crypto';
import { app } from 'electron';
import { logger } from '../utils/logger';
import { 
  validateEmail, 
  validateAndFormatPhone, 
  validateURL, 
  validateTextField,
  validateContact,
  formatToPascalCase,
  type ValidationResult 
} from '../utils/validation';
import { Contact } from '../types/database';
import type { ServiceResult, ContactFilter, ContactService as ContactServiceType } from '../types/services';
import DatabaseService from '../services/DatabaseService';
import { DatabaseService as DatabaseServiceType } from '../types/services';
import { v4 as uuidv4 } from 'uuid';

// Use Partial<Contact> instead of redefining ContactData
type ContactData = Partial<Contact>;

/**
 * ContactService – focused solely on contacts CRUD logic
 */
export default class ContactService implements ContactServiceType {
  #db: DatabaseServiceType;
  private initialized = false;

  #fields = [
    'id',
    'first_name',
    'last_name',
    'email',
    'phone',
    'company',
    'job_title',
    'notes',
    'linkedin',
    'twitter',
    'website',
    'created_at',
    'updated_at',
  ];

  constructor(db: DatabaseServiceType) {
    if (!db) {
      throw new Error('Database service is required');
    }
    this.#db = db;
  }

  /**
   * Initialize the contact service
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Verify database service exists
      if (!this.#db) {
        throw new Error('Database service not initialized');
      }

      // Initialize database if needed and ensure connection
      if (!this.#db.isConnected()) {
        await this.#db.initialize();
        
        // Double check connection after initialization
        if (!this.#db.isConnected()) {
          throw new Error('Database failed to connect after initialization');
        }
      }

      // Verify we can query the database with retries
      let retries = 3;
      while (retries > 0) {
        try {
          await this.#db.dbGet('SELECT 1');
          break;
        } catch (err) {
          const error = err as Error;
          retries--;
          if (retries === 0) throw error;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }
        
      this.initialized = true;
      logger.info('ContactService initialized successfully');
    } catch (err) {
      const error = err as Error;
      this.initialized = false;
      logger.error('Failed to initialize contact service:', { error: error.message });
      throw error;
    }
  }

  /**
   * Ensure service is initialized
   */
  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }

    // Double check initialization and connection
    if (!this.initialized || !this.#db.isConnected()) {
      throw new Error('ContactService not properly initialized');
    }
  }

  /**
   * Shutdown the contact service
   */
  async shutdown() {
    logger.info('ContactService shutdown');
    return Promise.resolve();
  }

  /**
   * Comprehensive contact data validation with security checks and formatting
   */
  #validateContactData(data: any): { isValid: boolean; error?: string; sanitizedData?: any } {
    const errors: string[] = [];
    const warnings: string[] = [];
    const sanitizedData: any = {};
    
    if (!data || typeof data !== 'object') {
      return {
        isValid: false,
        error: 'Contact data must be an object'
      };
    }

    // Validate required fields with comprehensive validation
    const firstNameResult = validateTextField(data.first_name, 'First name', {
      required: true,
      minLength: 1,
      maxLength: 100,
      pattern: /^[a-zA-Z\s\-\u00C0-\u024F\u1E00-\u1EFF]+$/,
      sanitize: true
    });
    
    if (!firstNameResult.isValid) {
      errors.push(...firstNameResult.errors);
    } else {
      sanitizedData.first_name = formatToPascalCase(firstNameResult.sanitizedValue || '');
    }

    const lastNameResult = validateTextField(data.last_name, 'Last name', {
      required: true,
      minLength: 1,
      maxLength: 100,
      pattern: /^[a-zA-Z\s\-\u00C0-\u024F\u1E00-\u1EFF]+$/,
      sanitize: true
    });
    
    if (!lastNameResult.isValid) {
      errors.push(...lastNameResult.errors);
    } else {
      sanitizedData.last_name = formatToPascalCase(lastNameResult.sanitizedValue || '');
    }

    // Validate optional email field
    if (data.email && typeof data.email === 'string' && data.email.trim().length > 0) {
      const emailResult = validateEmail(data.email);
      if (!emailResult.isValid) {
        errors.push(...emailResult.errors);
      } else {
        sanitizedData.email = emailResult.sanitizedValue; // Already lowercase from validation
      }
      warnings.push(...emailResult.warnings);
    } else {
      sanitizedData.email = null;
    }

    // Validate optional phone field with international formatting
    if (data.phone && typeof data.phone === 'string' && data.phone.trim().length > 0) {
      const phoneResult = validateAndFormatPhone(data.phone);
      if (!phoneResult.isValid) {
        errors.push(...phoneResult.errors);
      } else {
        sanitizedData.phone = phoneResult.sanitizedValue;
      }
      warnings.push(...phoneResult.warnings);
    } else {
      sanitizedData.phone = null;
    }

    // Validate optional company field with Pascal Case formatting
    if (data.company && typeof data.company === 'string' && data.company.trim().length > 0) {
      const companyResult = validateTextField(data.company, 'Company', {
        required: false,
        maxLength: 200,
        sanitize: true
      });
      if (!companyResult.isValid) {
        errors.push(...companyResult.errors);
      } else {
        sanitizedData.company = formatToPascalCase(companyResult.sanitizedValue || '');
      }
    } else {
      sanitizedData.company = null;
    }

    // Validate optional job title field with Pascal Case formatting
    if (data.job_title && typeof data.job_title === 'string' && data.job_title.trim().length > 0) {
      const jobTitleResult = validateTextField(data.job_title, 'Job title', {
        required: false,
        maxLength: 150,
        sanitize: true
      });
      if (!jobTitleResult.isValid) {
        errors.push(...jobTitleResult.errors);
      } else {
        sanitizedData.job_title = formatToPascalCase(jobTitleResult.sanitizedValue || '');
      }
    } else {
      sanitizedData.job_title = null;
    }

    // Validate optional notes field
    if (data.notes && typeof data.notes === 'string' && data.notes.trim().length > 0) {
      const notesResult = validateTextField(data.notes, 'Notes', {
        required: false,
        maxLength: 10000,
        sanitize: true,
        allowHtml: false
      });
      if (!notesResult.isValid) {
        errors.push(...notesResult.errors);
      } else {
        sanitizedData.notes = notesResult.sanitizedValue;
      }
    } else {
      sanitizedData.notes = null;
    }

    // Validate LinkedIn URL
    if (data.linkedin && typeof data.linkedin === 'string' && data.linkedin.trim().length > 0) {
      const linkedinResult = validateURL(data.linkedin, 'LinkedIn URL');
      if (!linkedinResult.isValid) {
        errors.push(...linkedinResult.errors);
      } else {
        sanitizedData.linkedin = linkedinResult.sanitizedValue;
      }
    } else {
      sanitizedData.linkedin = null;
    }

    // Validate Twitter URL
    if (data.twitter && typeof data.twitter === 'string' && data.twitter.trim().length > 0) {
      const twitterResult = validateURL(data.twitter, 'Twitter URL');
      if (!twitterResult.isValid) {
        errors.push(...twitterResult.errors);
      } else {
        sanitizedData.twitter = twitterResult.sanitizedValue;
      }
    } else {
      sanitizedData.twitter = null;
    }

    // Validate Website URL
    if (data.website && typeof data.website === 'string' && data.website.trim().length > 0) {
      const websiteResult = validateURL(data.website, 'Website URL');
      if (!websiteResult.isValid) {
        errors.push(...websiteResult.errors);
      } else {
        sanitizedData.website = websiteResult.sanitizedValue;
      }
    } else {
      sanitizedData.website = null;
    }

    // Log warnings if any
    if (warnings.length > 0) {
      logger.warn('Contact validation warnings:', { warnings });
    }

    // Return validation result
    if (errors.length > 0) {
      return { 
        isValid: false, 
        error: errors.join('; ') 
      };
    }
    
    return { 
      isValid: true, 
      sanitizedData 
    };
  }
  

  /**
   * Check if email already exists for a different contact
   */
  async #checkEmailExists(email: string, excludeId?: string): Promise<boolean> {
    try {
      const query = excludeId 
        ? 'SELECT id FROM contacts WHERE email = ? AND id != ?' 
        : 'SELECT id FROM contacts WHERE email = ?';
      const params = excludeId ? [email, excludeId] : [email];
      
      const row = await this.#db.dbGet(query, params);
      return !!row;
    } catch (error) {
      logger.error('Error checking email existence:', { error });
      return false;
    }
  }

  /**
   * Create a new contact
   */
  async create(data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    try {
      // Validate input data
      const validation = this.#validateContactData(data);
      if (!validation.isValid) {
        return {
          success: false,
          error: validation.error!,
          code: 400
        };
      }

      // Check for duplicate email using sanitized data
      const sanitizedEmail = validation.sanitizedData?.email;
      if (sanitizedEmail) {
        const emailExists = await this.#checkEmailExists(sanitizedEmail);
        if (emailExists) {
          return {
            success: false,
            error: 'Email already exists',
            code: 409
          };
        }
      }

      const id = data.id || uuidv4();
      const now = new Date().toISOString();

      // Use sanitized data for contact creation
      const contactData = {
        id,
        first_name: validation.sanitizedData?.first_name || '',
        last_name: validation.sanitizedData?.last_name || '',
        created_at: now,
        updated_at: now,
        tags: [],
        ...validation.sanitizedData
      };
      
      // Get actual columns from the contacts table to avoid SQL errors
      const tableInfo = await this.#db.dbAll("PRAGMA table_info(contacts)");
      
      if (!Array.isArray(tableInfo)) {
        logger.error('tableInfo is not an array, contacts table may not exist');
        return {
          success: false,
          error: 'People table does not exist or is not accessible',
          code: 500,
        };
      }
      
      const validColumns = tableInfo.map(col => col.name);
      
      logger.info(`Valid columns for contacts table: ${validColumns.join(', ')}`);

      // Add optional fields only if they exist in the schema
      const optionalFields = [
        'email', 'phone', 'job_title', 'company', 'notes', 
        'linkedin', 'twitter', 'website', 'avatar_url'
      ];
      
      for (const field of optionalFields) {
        if (validColumns.includes(field) && field in data) {
          contactData[field] = data[field] || null;
        }
      }

      // Filter contact to only include valid fields that exist in the table
      const filteredContact = Object.fromEntries(
        Object.entries(contactData).filter(([key]) => validColumns.includes(key))
      );

      const keys = Object.keys(filteredContact);
      const placeholders = keys.map(() => '?').join(', ');
      const values = Object.values(filteredContact);

      const sql = `INSERT INTO contacts (${keys.join(', ')}) VALUES (${placeholders})`;

      logger.info(`Creating new contact:`, filteredContact);
      
      try {
        await this.#db.dbRun(sql, values);
      } catch (dbError: any) {
        logger.error(`Database error during contact creation: ${dbError.message || dbError.code || String(dbError)}`);
        return {
          success: false,
          error: `Database error: ${dbError.message || dbError.code || 'Unknown error'}`,
          code: 500,
        };
      }

      logger.info(`Created contact: ${id}`);
      const createdContact = await this.getById(id);

      return {
        success: true,
        data: createdContact as Contact,
      };
    } catch (error: any) {
      logger.error('Error creating contact:', { error });
      return {
        success: false,
        error: error?.message || 'Unknown error',
        code: 500,
      };
    }
  }

  /**
   * Get a single contact by ID
   */
  async getById(id: string): Promise<Contact | null> {
    try {
      const row = await this.#db.dbGet(`SELECT * FROM contacts WHERE id = ?`, [
        id,
      ]);
      return row ? this.#mapRowToContact(row) : null;
    } catch (error: any) {
      logger.error(`Error getting contact by ID ${id}:`, { error });
      throw error;
    }
  }

  /**
   * Get all contacts with optional filters
   */
  async getAll(filters?: ContactFilter): Promise<Contact[]> {
    try {
      await this.ensureInitialized();

      let sql = 'SELECT * FROM contacts WHERE 1=1';
      const params: any[] = [];
      
      // Handle known filter fields
      if (filters?.user_id) {
        sql += ' AND user_id = ?';
        params.push(filters.user_id);
      }
      
      if (filters?.org_id) {
        sql += ' AND org_id = ?';
        params.push(filters.org_id);
      }
      
      if (filters?.search) {
        sql += ' AND (first_name LIKE ? OR last_name LIKE ? OR email LIKE ?)';
        const searchTerm = `%${filters.search}%`;
        params.push(searchTerm, searchTerm, searchTerm);
      }

      // Add sorting
      const validColumns = await this.#getValidColumns();
      if (filters?.sort && validColumns.includes(filters.sort)) {
        const order = filters.order || 'ASC';
        sql += ` ORDER BY ${filters.sort} ${order}`;
      } else {
        sql += ' ORDER BY updated_at DESC';
      }

      // Execute query
      const results = await this.#db.dbAll(sql, params);
      return Promise.all(results.map(row => this.#mapRowToContact(row)));

    } catch (error) {
      const err = error as Error;
      logger.error('Error in getAll:', { message: err.message, stack: err.stack });
      throw error;
    }
  }

  /**
   * Get valid columns for the contacts table
   */
  async #getValidColumns(): Promise<string[]> {
    try {
      const tableInfo = await this.#db.dbAll("PRAGMA table_info(contacts)");
      return tableInfo.map(col => col.name);
    } catch (error) {
      const err = error as Error;
      logger.error('Error getting table columns:', { message: err.message, stack: err.stack });
      return this.#fields; // Fallback to predefined fields
    }
  }

  /**
   * Get contacts by user ID
   */
  async getByUser(userId: string): Promise<Contact[]> {
    return this.getAll({ user_id: userId });
  }

  /**
   * Get contacts by organization ID
   */
  async getByOrg(orgId: string): Promise<Contact[]> {
    try {
      const rows = await this.#db.dbAll('SELECT * FROM contacts WHERE org_id = ?', [orgId]);
      return Promise.all(rows.map(row => this.#mapRowToContact(row)));
    } catch (error: any) {
      logger.error(`Error getting contacts by org ${orgId}:`, { error });
      return [];
    }
  }

  /**
   * Get contacts by organization name (alias for test compatibility)
   */
  async getByOrganization(organizationName: string): Promise<Contact[]> {
    try {
      const rows = await this.#db.dbAll('SELECT * FROM contacts WHERE company = ?', [organizationName]);
      return Promise.all(rows.map(row => this.#mapRowToContact(row)));
    } catch (error: any) {
      logger.error(`Error getting contacts by organization ${organizationName}:`, { error });
      return [];
    }
  }

  /**
   * Search contacts by query string
   */
  async search(query: string): Promise<Contact[]> {
    try {
      const searchQuery = `%${query}%`;
      const rows = await this.#db.dbAll(
        `SELECT * FROM contacts 
         WHERE first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR company LIKE ?`,
        [searchQuery, searchQuery, searchQuery, searchQuery]
      );
      return Promise.all(rows.map(row => this.#mapRowToContact(row)));
    } catch (error: any) {
      logger.error(`Error searching contacts with query "${query}":`, {
        error,
      });
      throw error;
    }
  }

  /**
   * Update an existing contact
   */
  async update(
    id: string,
    data: Partial<Contact>
  ): Promise<ServiceResult<Contact>> {
    try {
      // Get existing contact
      const contact = await this.getById(id);
      if (!contact) {
        return {
          success: false,
          error: 'Contact not found',
          code: 404
        };
      }

      // Validate update data using comprehensive validation
      if (Object.keys(data).length > 0) {
        // Merge with existing contact data for complete validation
        const mergedData = { ...contact, ...data };
        const validation = this.#validateContactData(mergedData);
        
        if (!validation.isValid) {
          return {
            success: false,
            error: validation.error!,
            code: 400
          };
        }

        // If email is being updated, check for duplicates using sanitized email
        if (data.email && validation.sanitizedData?.email) {
          const emailExists = await this.#checkEmailExists(validation.sanitizedData.email, id);
          if (emailExists) {
            return {
              success: false,
              error: 'Email already exists',
              code: 409
            };
          }
        }

        // Use sanitized data for update
        data = validation.sanitizedData;
      }

      // Ensure initialization with proper error handling
      try {
        await this.ensureInitialized();
      } catch (err) {
        const error = err as Error;
        logger.error('Failed to initialize during update:', { error: error.message });
        return {
          success: false,
          error: 'Service initialization failed'
        };
      }

      // Create update data without tags
      const updatedData = {
        ...data,
        updated_at: new Date().toISOString()
      };

      // Build update query only with fields that exist in the contacts table
      const allowedFields = [
        'first_name', 'last_name', 'email', 'phone', 'organization', 'job_title',
        'notes', 'linkedin', 'twitter', 'website', 'last_contacted',
        'created_at', 'updated_at', 'user_id', 'org_id'
      ];
      const fields = Object.keys(updatedData)
        .filter(key => allowedFields.includes(key) && updatedData[key] !== undefined)
        .map(key => `${key} = ?`)
        .join(', ');
      const values = Object.keys(updatedData)
        .filter(key => allowedFields.includes(key) && updatedData[key] !== undefined)
        .map(key => updatedData[key]);
      const sql = `UPDATE contacts SET ${fields} WHERE id = ?`;
      values.push(id);

      // Execute update with retry
      let retries = 3;
      let result;
      let lastError: Error | null = null;
      
      while (retries > 0) {
        try {
          // Verify connection before each attempt
          if (!this.#db.isConnected()) {
            throw new Error('Database connection lost');
          }
          
          result = await this.#db.dbRun(sql, values);
          break;
        } catch (err) {
          const error = err as Error;
          lastError = error;
          retries--;
          if (retries === 0) {
            logger.error('All update retries failed:', { error: error.message, sql, values });
            throw error;
          }
          await new Promise(resolve => setTimeout(resolve, 100 * (3 - retries))); // Increasing delay
        }
      }

      if (!result?.changes) {
        return {
          success: false,
          error: 'Contact not found or no changes made'
        };
      }

      // Get updated contact
      const updatedContact = await this.getById(id);
      if (!updatedContact) {
        return {
          success: false,
          error: 'Failed to retrieve updated contact'
        };
      }

      return {
        success: true,
        data: updatedContact
      };

    } catch (err) {
      const error = err as Error;
      logger.error('Error updating contact:', { id, data, error: error.message });
      return {
        success: false,
        error: error.message || 'Failed to update contact'
      };
    }
  }

  /**
   * Delete a contact by ID
   */
  async delete(id: string): Promise<ServiceResult<boolean>> {
    try {
      const result = await this.#db.dbRun(`DELETE FROM contacts WHERE id = ?`, [
        id,
      ]);
      
      if (result.changes === 0) {
        return {
          success: false,
          error: 'Contact not found',
          code: 404
        };
      }
      
      logger.info(`Deleted contact: ${id}, success: true`);

      return {
        success: true,
        data: true,
      };
    } catch (error: any) {
      logger.error(`Error deleting contact ${id}:`, { error });
      return {
        success: false,
        error: error.message,
        code: 500,
      };
    }
  }

  /**
   * Add a tag to a contact
   */
  async addTag(
    contactId: string,
    tagName: string
  ): Promise<ServiceResult<boolean>> {
    try {
      // Check if the contact exists
      const contact = await this.getById(contactId);
      if (!contact) {
        return {
          success: false,
          error: `Contact with ID ${contactId} not found`,
          code: 404,
        };
      }

      // Check if the tag exists, if not create it
      let tagId = await this.#getTagIdByName(tagName);
      if (!tagId) {
        tagId = await this.#createTag(tagName);
      }

      // Check if the tag is already assigned to the contact
      const tagExists = await this.#db.dbGet(
        `SELECT id FROM entity_tags 
         WHERE entity_id = ? AND entity_type = 'contact' AND tag_id = ?`,
        [contactId, tagId]
      );

      if (tagExists) {
        return {
          success: true,
          data: true,
        };
      }

      // Add the tag to the contact
      const id = crypto.randomUUID();
      await this.#db.dbRun(
        `INSERT INTO entity_tags (id, entity_id, entity_type, tag_id, created_at) 
         VALUES (?, ?, ?, ?, ?)`,
        [id, contactId, 'contact', tagId, new Date().toISOString()]
      );

      return {
        success: true,
        data: true,
      };
    } catch (error: any) {
      logger.error(`Error adding tag ${tagName} to contact ${contactId}:`, {
        error,
      });
      return {
        success: false,
        error: error.message,
        code: 500,
      };
    }
  }

  /**
   * Remove a tag from a contact
   */
  async removeTag(
    contactId: string,
    tagName: string
  ): Promise<ServiceResult<boolean>> {
    try {
      // Check if the tag exists
      const tagId = await this.#getTagIdByName(tagName);
      if (!tagId) {
        return {
          success: false,
          error: `Tag ${tagName} not found`,
          code: 404,
        };
      }

      // Remove the tag from the contact
      const result = await this.#db.dbRun(
        `DELETE FROM entity_tags 
         WHERE entity_id = ? AND entity_type = 'contact' AND tag_id = ?`,
        [contactId, tagId]
      );

      return {
        success: true,
        data: result.changes > 0,
      };
    } catch (error: any) {
      logger.error(`Error removing tag ${tagName} from contact ${contactId}:`, {
        error,
      });
      return {
        success: false,
        error: error.message,
        code: 500,
      };
    }
  }

  /**
   * Get all tags for a contact
   */
  async getContactTags(contactId: string): Promise<string[]> {
    try {
      const rows = await this.#db.dbAll(
        `SELECT t.name 
         FROM tags t 
         JOIN entity_tags et ON t.id = et.tag_id 
         WHERE et.entity_id = ? AND et.entity_type = 'contact'`,
        [contactId]
      );

      return rows.map((row) => row.name);
    } catch (error: any) {
      logger.error(`Error getting tags for contact ${contactId}:`, { error });
      throw error;
    }
  }

  /**
   * Update the last contacted date for a contact
   */
  async updateLastContacted(
    contactId: string,
    date?: string
  ): Promise<ServiceResult<boolean>> {
    try {
      // Check if the contact exists
      const contact = await this.getById(contactId);
      if (!contact) {
        return {
          success: false,
          error: `Contact with ID ${contactId} not found`,
          code: 404,
        };
      }

      // Use provided date or current date
      const lastContactedDate = date || new Date().toISOString();

      // Update the contact
      await this.#db.dbRun(
        `UPDATE contacts SET last_contacted = ?, updated_at = ? WHERE id = ?`,
        [lastContactedDate, new Date().toISOString(), contactId]
      );

      return {
        success: true,
        data: true,
      };
    } catch (error: any) {
      logger.error(
        `Error updating last contacted date for contact ${contactId}:`,
        { error }
      );
      return {
        success: false,
        error: error.message,
        code: 500,
      };
    }
  }

  /**
   * Legacy compatibility methods
   */
  async createContact(data: ContactData = {}): Promise<Contact | null> {
    const result = await this.create(data);
    return result.success ? result.data || null : null;
  }

  async getContactById(id: string): Promise<Contact | null> {
    return this.getById(id);
  }

  async getContacts(filters: ContactFilter = {}): Promise<{ success: boolean; contacts: Contact[] }> {
    try {
      const contacts = await this.getAll(filters);
      return { success: true, contacts };
    } catch (error) {
      const err = error as Error;
      logger.error('Error in getContacts:', { message: err.message, stack: err.stack });
      return { success: false, contacts: [] };
    }
  }

  async getContactsByUser(userId: string): Promise<Contact[]> {
    return this.getByUser(userId);
  }

  async getContactsByOrg(orgId: string): Promise<Contact[]> {
    return this.getByOrg(orgId);
  }

  async updateContact(id: string, data: ContactData): Promise<Contact | null> {
    const result = await this.update(id, data);
    return result.success ? result.data || null : null;
  }

  async deleteContact(id: string): Promise<boolean> {
    const result = await this.delete(id);
    return result.success;
  }

  async searchContacts(query: string): Promise<Contact[]> {
    return this.search(query);
  }

  /**
   * Map a database row to a Contact object
   */
  async #mapRowToContact(row: any): Promise<Contact> {
    const contact: Contact = {
      id: row.id,
      first_name: row.first_name,
      last_name: row.last_name,
      organization: row.company, // Map company to organization for consistency
      company: row.company,      // Also include company field for direct access
      job_title: row.job_title,
      linkedin: row.linkedin,
      twitter: row.twitter,
      website: row.website,
      avatar_url: row.avatar_url,
      notes: row.notes || '',
      created_at: row.created_at,
      updated_at: row.updated_at,
      // Add email, phone, and other fields that might exist
      email: row.email,
      phone: row.phone,
      tags: await this.getContactTags(row.id), // Get tags for the contact
      addresses: [] // Initialize addresses array
    };

    // Fetch additional contact data (addresses, emails, phones)
    try {
      const addressesResult = await this.getContactAddresses(row.id);
      contact.addresses = addressesResult.success ? addressesResult.data : [];
    } catch (error) {
      logger.warn('Failed to fetch addresses for contact:', { contactId: row.id, error });
      contact.addresses = [];
    }

    return contact;
  }

  /**
   * Get a tag ID by its name
   */
  async #getTagIdByName(tagName: string): Promise<string | null> {
    const tag = await this.#db.dbGet(`SELECT id FROM tags WHERE name = ?`, [
      tagName,
    ]);
    return tag ? tag.id : null;
  }

  /**
   * Create a new tag
   */
  async #createTag(tagName: string): Promise<string> {
    const id = crypto.randomUUID();
    await this.#db.dbRun(
      `INSERT INTO tags (id, name, created_at) VALUES (?, ?, ?)`,
      [id, tagName, new Date().toISOString()]
    );
    return id;
  }

  /**
   * Get all tags for a contact
   */
  async getTags(contactId: string): Promise<string[]> {
    return this.getContactTags(contactId);
  }

  /**
   * Update tags for a contact
   */
  async updateTags(contactId: string, tags: string[]): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();

      // Start a transaction
      await this.#db.beginTransaction();

      try {
        // Delete existing tags
        await this.#db.dbRun(
          'DELETE FROM contact_tags WHERE contact_id = ?',
          [contactId]
        );

        // Insert new tags
        for (const tag of tags) {
          // First ensure the tag exists in the tags table
          await this.#db.dbRun(
            'INSERT OR IGNORE INTO tags (name) VALUES (?)',
            [tag]
          );

          // Get the tag ID
          const tagRow = await this.#db.dbGet(
            'SELECT id FROM tags WHERE name = ?',
            [tag]
          );

          if (tagRow) {
            // Link the tag to the contact
            await this.#db.dbRun(
              'INSERT INTO contact_tags (contact_id, tag_id) VALUES (?, ?)',
              [contactId, tagRow.id]
            );
          }
        }

        // Commit the transaction
        await this.#db.commitTransaction();

        return {
          success: true,
          data: true
        };
      } catch (error) {
        // Rollback on error
        await this.#db.rollbackTransaction();
        throw error;
      }
    } catch (error: any) {
      logger.error('Error updating contact tags:', error);
      return {
        success: false,
        error: error.message,
        code: 500
      };
    }
  }

  /**
   * Export contacts to a file
   */
  async exportContacts(filePath: string, format: string): Promise<void> {
    try {
      await this.ensureInitialized();

      const contacts = await this.getAll();
      
      switch (format.toLowerCase()) {
        case 'csv':
          await this.exportToCSV(filePath, contacts);
          break;
        case 'json':
          await this.exportToJSON(filePath, contacts);
          break;
        case 'vcard':
          await this.exportToVCard(filePath, contacts);
          break;
        default:
          throw new Error(`Unsupported export format: ${format}`);
      }
    } catch (error: any) {
      logger.error('Error exporting contacts:', error);
      throw error;
    }
  }

  /**
   * Export a single contact's details
   */
  async exportContactDetails(contactId: string, filePath: string, format: string): Promise<void> {
    try {
      await this.ensureInitialized();

      const contact = await this.getById(contactId);
      if (!contact) {
        throw new Error(`Contact not found: ${contactId}`);
      }

      switch (format.toLowerCase()) {
        case 'csv':
          await this.exportToCSV(filePath, [contact]);
          break;
        case 'json':
          await this.exportToJSON(filePath, [contact]);
          break;
        case 'vcard':
          await this.exportToVCard(filePath, [contact]);
          break;
        default:
          throw new Error(`Unsupported export format: ${format}`);
      }
    } catch (error: any) {
      logger.error('Error exporting contact details:', error);
      throw error;
    }
  }

  // Private helper methods for export
  private async exportToCSV(filePath: string, contacts: Contact[]): Promise<void> {
    const fs = require('fs').promises;
    const { stringify } = require('csv-stringify/sync');

    const headers = [
      'First Name',
      'Last Name',
      'Email',
      'Phone',
      'Company',
      'Job Title',
      'LinkedIn',
      'Twitter',
      'Website',
      'Notes',
      'Created At',
      'Updated At'
    ];

    const rows = contacts.map(contact => [
      contact.first_name,
      contact.last_name,
      contact.email,
      contact.phone,
      contact.organization,
      contact.job_title,
      contact.linkedin,
      contact.twitter,
      contact.website,
      contact.notes,
      contact.created_at,
      contact.updated_at
    ]);

    const csvContent = stringify([headers, ...rows]);
    await fs.writeFile(filePath, csvContent);
  }

  private async exportToJSON(filePath: string, contacts: Contact[]): Promise<void> {
    const fs = require('fs').promises;
    await fs.writeFile(filePath, JSON.stringify(contacts, null, 2));
  }

  private async exportToVCard(filePath: string, contacts: Contact[]): Promise<void> {
    const fs = require('fs').promises;
    const vCards = contacts.map(contact => {
      return [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${contact.first_name} ${contact.last_name}`,
        `N:${contact.last_name};${contact.first_name};;;`,
        contact.email ? `EMAIL;TYPE=INTERNET:${contact.email}` : '',
        contact.phone ? `TEL;TYPE=CELL:${contact.phone}` : '',
        contact.organization ? `ORG:${contact.organization}` : '',
        contact.job_title ? `TITLE:${contact.job_title}` : '',
        contact.website ? `URL:${contact.website}` : '',
        'END:VCARD'
      ].filter(Boolean).join('\r\n');
    }).join('\r\n');

    await fs.writeFile(filePath, vCards);
  }

  // ===== ADDRESS MANAGEMENT METHODS =====
  
  /**
   * Add a new address to a contact
   */
  async addContactAddress(contactId: string, addressData: {
    street?: string;
    city?: string;
    state?: string;
    postal_code?: string;
    country?: string;
    type: 'work' | 'home' | 'mailing' | 'other';
    is_primary?: boolean;
  }): Promise<ServiceResult<{ id: string }>> {
    try {
      await this.ensureInitialized();

      // Check if contact exists
      const contact = await this.getById(contactId);
      if (!contact) {
        return {
          success: false,
          error: 'Contact not found',
          code: 404
        };
      }

      // If this is set as primary, unset any existing primary addresses
      if (addressData.is_primary) {
        await this.#db.dbRun(
          'UPDATE contact_addresses SET is_primary = 0 WHERE contact_id = ?',
          [contactId]
        );
      }

      const addressId = uuidv4();
      const now = new Date().toISOString();

      await this.#db.dbRun(
        `INSERT INTO contact_addresses 
         (id, contact_id, street, city, state, postal_code, country, type, is_primary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          addressId,
          contactId,
          addressData.street || null,
          addressData.city || null,
          addressData.state || null,
          addressData.postal_code || null,
          addressData.country || null,
          addressData.type,
          addressData.is_primary ? 1 : 0,
          now
        ]
      );

      logger.info('Added address to contact:', { contactId, addressId, type: addressData.type });

      return {
        success: true,
        data: { id: addressId }
      };
    } catch (error: any) {
      logger.error('Error adding contact address:', { error: error.message, contactId });
      return {
        success: false,
        error: 'Failed to add address',
        code: 500
      };
    }
  }

  /**
   * Update a contact address
   */
  async updateContactAddress(addressId: string, updates: {
    street?: string;
    city?: string;
    state?: string;
    postal_code?: string;
    country?: string;
    type?: 'work' | 'home' | 'mailing' | 'other';
    is_primary?: boolean;
  }): Promise<ServiceResult<void>> {
    try {
      await this.ensureInitialized();

      // Check if address exists
      const existingAddress = await this.#db.dbGet(
        'SELECT * FROM contact_addresses WHERE id = ?',
        [addressId]
      );

      if (!existingAddress) {
        return {
          success: false,
          error: 'Address not found',
          code: 404
        };
      }

      // If setting as primary, unset other primary addresses for this contact
      if (updates.is_primary) {
        await this.#db.dbRun(
          'UPDATE contact_addresses SET is_primary = 0 WHERE contact_id = ? AND id != ?',
          [existingAddress.contact_id, addressId]
        );
      }

      // Build update query dynamically
      const updateFields: string[] = [];
      const updateValues: any[] = [];

      for (const [key, value] of Object.entries(updates)) {
        if (value !== undefined) {
          updateFields.push(`${key} = ?`);
          updateValues.push(key === 'is_primary' ? (value ? 1 : 0) : value);
        }
      }

      if (updateFields.length > 0) {
        updateValues.push(addressId);
        
        await this.#db.dbRun(
          `UPDATE contact_addresses SET ${updateFields.join(', ')} WHERE id = ?`,
          updateValues
        );
      }

      logger.info('Updated contact address:', { addressId, updates });

      return { success: true };
    } catch (error: any) {
      logger.error('Error updating contact address:', { error: error.message, addressId });
      return {
        success: false,
        error: 'Failed to update address',
        code: 500
      };
    }
  }

  /**
   * Remove a contact address
   */
  async removeContactAddress(addressId: string): Promise<ServiceResult<void>> {
    try {
      await this.ensureInitialized();

      const result = await this.#db.dbRun(
        'DELETE FROM contact_addresses WHERE id = ?',
        [addressId]
      );

      if (result.changes === 0) {
        return {
          success: false,
          error: 'Address not found',
          code: 404
        };
      }

      logger.info('Removed contact address:', { addressId });

      return { success: true };
    } catch (error: any) {
      logger.error('Error removing contact address:', { error: error.message, addressId });
      return {
        success: false,
        error: 'Failed to remove address',
        code: 500
      };
    }
  }

  /**
   * Get all addresses for a contact
   */
  async getContactAddresses(contactId: string): Promise<ServiceResult<any[]>> {
    try {
      await this.ensureInitialized();

      const addresses = await this.#db.dbAll(
        'SELECT * FROM contact_addresses WHERE contact_id = ? ORDER BY is_primary DESC, created_at ASC',
        [contactId]
      );

      return {
        success: true,
        data: addresses
      };
    } catch (error: any) {
      logger.error('Error getting contact addresses:', { error: error.message, contactId });
      return {
        success: false,
        error: 'Failed to get addresses',
        code: 500
      };
    }
  }
}
