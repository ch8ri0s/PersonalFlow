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
import { Contact, ContactEmail, ContactPhone, ContactMeetingId, ContactMethod } from '../types/database';
import type { ServiceResult, ContactFilter, ContactService as ContactServiceInterface } from '../types/services';
import DatabaseService from '../services/DatabaseService';
import { DatabaseService as DatabaseServiceType } from '../types/services';
import { v4 as uuidv4 } from 'uuid';

// Use Partial<Contact> instead of redefining ContactData
type ContactData = Partial<Contact>;

/**
 * ContactService – focused solely on contacts CRUD logic
 */
export default class ContactService implements ContactServiceInterface {
  #db: DatabaseServiceType;
  private initialized = false;

  #fields = [
    'id',
    'first_name',
    'last_name',
    'notes',
    'last_contacted',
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
   * Validate core contact data (streamlined for graph-first schema)
   */
  #validateCoreContactData(data: any): { isValid: boolean; error?: string; sanitizedData?: any } {
    const errors: string[] = [];
    const warnings: string[] = [];
    const sanitizedData: any = {};
    
    if (!data || typeof data !== 'object') {
      return {
        isValid: false,
        error: 'Contact data must be an object'
      };
    }

    // Validate required fields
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

    // Validate optional notes field
    if (data.notes && typeof data.notes === 'string' && data.notes.trim().length > 0) {
      const notesResult = validateTextField(data.notes, 'Notes', {
        required: false,
        maxLength: 5000,
        sanitize: true
      });
      
      if (!notesResult.isValid) {
        errors.push(...notesResult.errors);
      } else {
        sanitizedData.notes = notesResult.sanitizedValue;
      }
      warnings.push(...notesResult.warnings);
    } else {
      sanitizedData.notes = null;
    }

    // Validate last_contacted if provided
    if (data.last_contacted) {
      const lastContactedDate = new Date(data.last_contacted);
      if (isNaN(lastContactedDate.getTime())) {
        errors.push('Invalid last_contacted date');
      } else {
        sanitizedData.last_contacted = lastContactedDate.toISOString();
      }
    } else {
      sanitizedData.last_contacted = null;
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
   * Validate contact method data (email, phone, etc.)
   */
  #validateContactMethod(method: any): { isValid: boolean; error?: string; sanitizedData?: any } {
    const errors: string[] = [];
    const sanitizedData: any = {};

    if (!method || typeof method !== 'object') {
      return { isValid: false, error: 'Contact method must be an object' };
    }

    // Validate method type
    const validTypes = ['email', 'phone', 'meeting', 'address', 'social'];
    if (!method.method_type || !validTypes.includes(method.method_type)) {
      errors.push(`Invalid method type. Must be one of: ${validTypes.join(', ')}`);
    } else {
      sanitizedData.method_type = method.method_type;
    }

    // Validate value based on method type
    if (method.method_type === 'email') {
      const isValidEmail = validateEmail(method.value);
      if (!isValidEmail) {
        errors.push('Invalid email format');
      } else {
        sanitizedData.value = method.value;
      }
    } else if (method.method_type === 'phone') {
      const phoneResult = validateAndFormatPhone(method.value);
      if (!phoneResult.isValid) {
        errors.push('Invalid phone format');
      } else {
        sanitizedData.value = phoneResult.sanitizedValue || method.value;
      }
    } else if (method.value) {
      const valueResult = validateTextField(method.value, 'Contact method value', {
        required: true,
        maxLength: 500,
        sanitize: true
      });
      if (!valueResult.isValid) {
        errors.push(...valueResult.errors);
      } else {
        sanitizedData.value = valueResult.sanitizedValue;
      }
    } else {
      errors.push('Contact method value is required');
    }

    // Validate subtype
    if (method.subtype) {
      const subtypeResult = validateTextField(method.subtype, 'Subtype', {
        required: false,
        maxLength: 50,
        sanitize: true
      });
      if (!subtypeResult.isValid) {
        errors.push(...subtypeResult.errors);
      } else {
        sanitizedData.subtype = subtypeResult.sanitizedValue;
      }
    }

    // Validate is_primary
    sanitizedData.is_primary = method.is_primary === true || method.is_primary === 1;

    // Validate metadata
    if (method.metadata) {
      try {
        sanitizedData.metadata = typeof method.metadata === 'string' 
          ? JSON.parse(method.metadata) 
          : method.metadata;
      } catch (error) {
        errors.push('Invalid metadata JSON');
      }
    }

    return errors.length > 0 
      ? { isValid: false, error: errors.join('; ') }
      : { isValid: true, sanitizedData };
  }

  /**
   * Add contact method (email, phone, address, etc.)
   */
  async addContactMethod(contactId: string, method: any): Promise<ServiceResult<string>> {
    try {
      await this.ensureInitialized();

      // Validate contact exists
      const contact = await this.getById(contactId);
      if (!contact) {
        return {
          success: false,
          error: 'Contact not found',
          code: 404
        };
      }

      // Validate method data
      const validation = this.#validateContactMethod(method);
      if (!validation.isValid) {
        return {
          success: false,
          error: validation.error!,
          code: 400
        };
      }

      const methodId = uuidv4();
      const now = new Date().toISOString();

      // If this is primary, unset other primary methods of same type
      if (validation.sanitizedData.is_primary) {
        await this.#db.dbRun(
          'UPDATE contact_methods SET is_primary = 0 WHERE contact_id = ? AND method_type = ?',
          [contactId, validation.sanitizedData.method_type]
        );
      }

      // Insert new contact method
      await this.#db.dbRun(
        `INSERT INTO contact_methods 
         (id, contact_id, method_type, subtype, value, is_primary, metadata, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          methodId,
          contactId,
          validation.sanitizedData.method_type,
          validation.sanitizedData.subtype || null,
          validation.sanitizedData.value,
          validation.sanitizedData.is_primary ? 1 : 0,
          validation.sanitizedData.metadata ? JSON.stringify(validation.sanitizedData.metadata) : null,
          now,
          now
        ]
      );

      return {
        success: true,
        data: methodId
      };
    } catch (error: any) {
      logger.error('Error adding contact method:', { contactId, method, error });
      return {
        success: false,
        error: error.message || 'Failed to add contact method',
        code: 500
      };
    }
  }

  /**
   * Get contact methods for a contact
   */
  async getContactMethods(contactId: string, methodType?: string): Promise<ServiceResult<any[]>> {
    try {
      await this.ensureInitialized();

      let sql = 'SELECT * FROM contact_methods WHERE contact_id = ?';
      const params: any[] = [contactId];

      if (methodType) {
        sql += ' AND method_type = ?';
        params.push(methodType);
      }

      sql += ' ORDER BY is_primary DESC, created_at ASC';

      const methods = await this.#db.dbAll(sql, params);

      // Parse metadata JSON
      const parsedMethods = methods.map(method => ({
        ...method,
        metadata: method.metadata ? JSON.parse(method.metadata) : null,
        is_primary: Boolean(method.is_primary)
      }));

      return {
        success: true,
        data: parsedMethods
      };
    } catch (error: any) {
      logger.error('Error getting contact methods:', { contactId, methodType, error });
      return {
        success: false,
        error: error.message || 'Failed to get contact methods',
        code: 500
      };
    }
  }
  

  /**
   * Update a contact method
   */
  async updateContactMethod(methodId: string, updates: any): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();

      const now = new Date().toISOString();
      const allowedFields = ['subtype', 'value', 'is_primary', 'metadata'];
      const fields = Object.keys(updates)
        .filter(key => allowedFields.includes(key))
        .map(key => `${key} = ?`)
        .join(', ');
      
      if (!fields) {
        return {
          success: false,
          error: 'No valid fields to update',
          code: 400
        };
      }

      const values = Object.keys(updates)
        .filter(key => allowedFields.includes(key))
        .map(key => {
          if (key === 'metadata' && typeof updates[key] === 'object') {
            return JSON.stringify(updates[key]);
          }
          if (key === 'is_primary') {
            return updates[key] ? 1 : 0;
          }
          return updates[key];
        });
      
      values.push(now); // updated_at
      values.push(methodId); // WHERE id = ?

      await this.#db.dbRun(
        `UPDATE contact_methods SET ${fields}, updated_at = ? WHERE id = ?`,
        values
      );

      return {
        success: true,
        data: true
      };
    } catch (error: any) {
      logger.error('Error updating contact method:', { methodId, updates, error });
      return {
        success: false,
        error: error.message || 'Failed to update contact method',
        code: 500
      };
    }
  }

  /**
   * Remove a contact method
   */
  async removeContactMethod(methodId: string): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();

      const result = await this.#db.dbRun(
        'DELETE FROM contact_methods WHERE id = ?',
        [methodId]
      );

      if (result.changes === 0) {
        return {
          success: false,
          error: 'Contact method not found',
          code: 404
        };
      }

      return {
        success: true,
        data: true
      };
    } catch (error: any) {
      logger.error('Error removing contact method:', { methodId, error });
      return {
        success: false,
        error: error.message || 'Failed to remove contact method',
        code: 500
      };
    }
  }

  /**
   * Check if email already exists for a different contact
   */
  async #checkEmailExists(email: string, excludeId?: string): Promise<boolean> {
    try {
      let query = 'SELECT DISTINCT contact_id FROM contact_methods WHERE method_type = "email" AND value = ?';
      const params: any[] = [email];
      
      if (excludeId) {
        query += ' AND contact_id != ?';
        params.push(excludeId);
      }
      
      const row = await this.#db.dbGet(query, params);
      return !!row;
    } catch (error) {
      logger.error('Error checking email existence:', { error });
      return false;
    }
  }

  /**
   * Create a new contact with graph-first schema support
   */
  async create(data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    try {
      await this.ensureInitialized();

      // Validate core contact data
      const validation = this.#validateCoreContactData(data);
      if (!validation.isValid) {
        return {
          success: false,
          error: validation.error!,
          code: 400
        };
      }

      const contactId = data.id || uuidv4();
      const now = new Date().toISOString();

      // Begin transaction for atomic creation
      await this.#db.beginTransaction();

      try {
        // Create core contact record
        const contactData = {
          id: contactId,
          first_name: validation.sanitizedData.first_name,
          last_name: validation.sanitizedData.last_name,
          notes: validation.sanitizedData.notes,
          last_contacted: validation.sanitizedData.last_contacted,
          created_at: now,
          updated_at: now
        };

        await this.#db.dbRun(
          `INSERT INTO contacts (id, first_name, last_name, notes, last_contacted, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            contactData.id,
            contactData.first_name,
            contactData.last_name,
            contactData.notes,
            contactData.last_contacted,
            contactData.created_at,
            contactData.updated_at
          ]
        );

        // Handle contact methods (email, phone, etc.)
        const contactMethods: Array<{
          method_type: string;
          subtype: string;
          value: string;
          is_primary: boolean;
        }> = [];

        // Add email if provided
        if (data.email) {
          // Check for duplicate email
          const emailExists = await this.#checkEmailExists(data.email);
          if (emailExists) {
            await this.#db.rollbackTransaction();
            return {
              success: false,
              error: 'Email already exists',
              code: 409
            };
          }

          contactMethods.push({
            method_type: 'email',
            subtype: 'work',
            value: data.email,
            is_primary: true
          });
        }

        // Add phone if provided
        if (data.phone) {
          contactMethods.push({
            method_type: 'phone',
            subtype: 'work', 
            value: data.phone,
            is_primary: true
          });
        }

        // Add social media methods
        if (data.linkedin) {
          contactMethods.push({
            method_type: 'social',
            subtype: 'linkedin',
            value: data.linkedin,
            is_primary: true
          });
        }

        if (data.twitter) {
          contactMethods.push({
            method_type: 'social',
            subtype: 'twitter',
            value: data.twitter,
            is_primary: true
          });
        }

        if (data.website) {
          contactMethods.push({
            method_type: 'social',
            subtype: 'website',
            value: data.website,
            is_primary: true
          });
        }

        // Insert contact methods
        for (const method of contactMethods) {
          const methodValidation = this.#validateContactMethod(method);
          if (methodValidation.isValid) {
            const methodId = uuidv4();
            await this.#db.dbRun(
              `INSERT INTO contact_methods 
               (id, contact_id, method_type, subtype, value, is_primary, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                methodId,
                contactId,
                methodValidation.sanitizedData.method_type,
                methodValidation.sanitizedData.subtype,
                methodValidation.sanitizedData.value,
                methodValidation.sanitizedData.is_primary ? 1 : 0,
                now,
                now
              ]
            );
          }
        }

        // Handle company relationship if provided
        if (data.company) {
          // Create or find company entity
          const companyId = await this.#createOrFindCompany(data.company);
          if (companyId) {
            // Create employment relationship
            const relationId = uuidv4();
            await this.#db.dbRun(
              `INSERT INTO relations 
               (id, from_entity_id, to_entity_id, type, properties, confidence, created_at)
               VALUES (?, ?, ?, 'employment', ?, 1.0, ?)`,
              [
                relationId,
                contactId,
                companyId,
                JSON.stringify({
                  role: data.job_title || null,
                  is_primary: true,
                  source: 'manual'
                }),
                now
              ]
            );
          }
        }

        // Commit transaction
        await this.#db.commitTransaction();

        // Get the created contact with all relations
        const createdContact = await this.getById(contactId);
        if (!createdContact) {
          return {
            success: false,
            error: 'Failed to retrieve created contact',
            code: 500
          };
        }

        logger.info(`Successfully created contact: ${contactId}`);
        return {
          success: true,
          data: createdContact
        };

      } catch (error) {
        await this.#db.rollbackTransaction();
        throw error;
      }

    } catch (error: any) {
      logger.error('Error creating contact:', { error });
      return {
        success: false,
        error: error?.message || 'Unknown error',
        code: 500
      };
    }
  }

  /**
   * Create or find company entity
   */
  async #createOrFindCompany(companyName: string): Promise<string | null> {
    try {
      // Check if company already exists in entities table
      const existingCompany = await this.#db.dbGet(
        'SELECT id FROM entities WHERE type = "Company" AND name = ?',
        [companyName]
      );

      if (existingCompany) {
        return existingCompany.id;
      }

      // Create new company entity
      const companyId = uuidv4();
      const now = new Date().toISOString();

      await this.#db.dbRun(
        `INSERT INTO entities (id, type, name, description, properties, created_at, updated_at)
         VALUES (?, 'Company', ?, NULL, ?, ?, ?)`,
        [
          companyId,
          formatToPascalCase(companyName),
          JSON.stringify({ source: 'contact_creation' }),
          now,
          now
        ]
      );

      return companyId;
    } catch (error) {
      logger.error('Error creating/finding company:', { companyName, error });
      return null;
    }
  }

  /**
   * Get a single contact by ID with all contact methods
   */
  async getById(id: string): Promise<Contact | null> {
    try {
      await this.ensureInitialized();

      // Use the contact_details view for backward compatibility
      const row = await this.#db.dbGet(
        'SELECT * FROM contact_details WHERE id = ?',
        [id]
      );
      
      if (!row) {
        return null;
      }

      return await this.#mapRowToContact(row);
    } catch (error: any) {
      logger.error(`Error getting contact by ID ${id}:`, { error });
      throw error;
    }
  }

  /**
   * Get all contacts with optional filters using contact_details view
   */
  async getAll(filters?: ContactFilter): Promise<Contact[]> {
    try {
      await this.ensureInitialized();

      let sql = 'SELECT * FROM contact_details WHERE 1=1';
      const params: any[] = [];
      
      if (filters?.search) {
        sql += ' AND (first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR company_name LIKE ?)';
        const searchTerm = `%${filters.search}%`;
        params.push(searchTerm, searchTerm, searchTerm, searchTerm);
      }

      // Add sorting
      const validSortColumns = ['first_name', 'last_name', 'email', 'company_name', 'created_at', 'updated_at'];
      if (filters?.sort && validSortColumns.includes(filters.sort)) {
        const order = filters.order || 'ASC';
        sql += ` ORDER BY ${filters.sort} ${order}`;
      } else {
        sql += ' ORDER BY updated_at DESC';
      }

      // Add limit if specified
      if (filters?.limit) {
        sql += ' LIMIT ?';
        params.push(filters.limit);
        
        if (filters?.offset) {
          sql += ' OFFSET ?';
          params.push(filters.offset);
        }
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
        const validation = this.#validateCoreContactData(mergedData);
        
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

      // Separate contact methods from core contact data
      const { email, phone, emails, phones, linkedin, twitter, website, ...coreData } = data;
      
      // Create update data without tags and contact methods
      const updatedData = {
        ...coreData,
        updated_at: new Date().toISOString()
      };

      // Build update query only with fields that exist in the contacts table
      const allowedFields = [
        'first_name', 'last_name', 'organization', 'job_title',
        'notes', 'last_contacted',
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

      // Handle contact methods updates (emails, phones, social media)
      try {
        // Handle email update if provided
        if (email !== undefined) {
          // Remove existing primary email
          await this.#db.dbRun(
            'DELETE FROM contact_methods WHERE contact_id = ? AND method_type = "email" AND is_primary = 1',
            [id]
          );
          
          // Add new primary email if provided
          if (email) {
            await this.addContactMethod(id, {
              method_type: 'email',
              subtype: 'work',
              value: email,
              is_primary: true
            });
          }
        }

        // Handle phone update if provided
        if (phone !== undefined) {
          // Remove existing primary phone
          await this.#db.dbRun(
            'DELETE FROM contact_methods WHERE contact_id = ? AND method_type = "phone" AND is_primary = 1',
            [id]
          );
          
          // Add new primary phone if provided
          if (phone) {
            await this.addContactMethod(id, {
              method_type: 'phone',
              subtype: 'work',
              value: phone,
              is_primary: true
            });
          }
        }

        // Handle social media updates
        const socialUpdates = [
          { field: linkedin, type: 'linkedin' },
          { field: twitter, type: 'twitter' }, 
          { field: website, type: 'website' }
        ];

        for (const { field, type } of socialUpdates) {
          if (field !== undefined) {
            // Remove existing social media entry of this type
            await this.#db.dbRun(
              'DELETE FROM contact_methods WHERE contact_id = ? AND method_type = "social" AND subtype = ?',
              [id, type]
            );
            
            // Add new entry if provided
            if (field) {
              await this.addContactMethod(id, {
                method_type: 'social',
                subtype: type,
                value: field,
                is_primary: true
              });
            }
          }
        }
      } catch (methodError) {
        logger.warn('Error updating contact methods during contact update:', { id, methodError });
        // Don't fail the entire update if contact methods fail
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
      notes: row.notes || '',
      created_at: row.created_at,
      updated_at: row.updated_at,
      // Primary contact methods from view
      email: row.email,
      phone: row.phone,
      // Company information
      company: row.company_name,
      organization: row.company_name,
      // Initialize arrays
      tags: [],
      addresses: [],
      emails: [],
      phones: [],
      meeting_ids: [],
      companies: []
    };

    try {
      // Get all contact methods
      const methodsResult = await this.getContactMethods(row.id);
      if (methodsResult.success && methodsResult.data) {
        const methods = methodsResult.data;
        
        // Populate method arrays
        contact.emails = methods
          .filter(m => m.method_type === 'email')
          .map(m => ({
            id: m.id,
            contact_id: m.contact_id,
            email: m.value,
            type: m.subtype || 'work',
            is_primary: m.is_primary,
            created_at: m.created_at
          }));

        contact.phones = methods
          .filter(m => m.method_type === 'phone')
          .map(m => ({
            id: m.id,
            contact_id: m.contact_id,
            phone: m.value,
            type: m.subtype || 'work',
            is_whatsapp: m.metadata?.is_whatsapp || false,
            is_primary: m.is_primary,
            created_at: m.created_at
          }));

        contact.meeting_ids = methods
          .filter(m => m.method_type === 'meeting')
          .map(m => ({
            id: m.id,
            contact_id: m.contact_id,
            platform: m.subtype || 'other',
            meeting_id: m.value,
            is_primary: m.is_primary,
            created_at: m.created_at
          }));

        contact.addresses = methods
          .filter(m => m.method_type === 'address')
          .map(m => ({
            id: m.id,
            contact_id: m.contact_id,
            street: m.metadata?.street,
            city: m.metadata?.city,
            state: m.metadata?.state,
            postal_code: m.metadata?.postal_code,
            country: m.metadata?.country,
            type: m.subtype || 'work',
            is_primary: m.is_primary,
            created_at: m.created_at
          }));

        // Extract social media URLs
        const socialMethods = methods.filter(m => m.method_type === 'social');
        for (const social of socialMethods) {
          if (social.subtype === 'linkedin') {
            contact.linkedin = social.value;
          } else if (social.subtype === 'twitter') {
            contact.twitter = social.value;
          } else if (social.subtype === 'website') {
            contact.website = social.value;
          }
        }
      }

      // Get employment relationships for companies array
      const relations = await this.#db.dbAll(
        `SELECT r.*, e.name as company_name, e.properties
         FROM relations r
         JOIN entities e ON r.to_entity_id = e.id
         WHERE r.from_entity_id = ? AND r.type = 'employment' AND e.type = 'Company'
         ORDER BY JSON_EXTRACT(r.properties, '$.is_primary') DESC`,
        [row.id]
      );

      contact.companies = relations.map(rel => {
        const props = rel.properties ? JSON.parse(rel.properties) : {};
        return {
          id: rel.id,
          contact_id: rel.from_entity_id,
          company_id: rel.to_entity_id,
          role: props.role,
          start_date: props.start_date,
          end_date: props.end_date,
          is_primary: Boolean(props.is_primary),
          created_at: rel.created_at,
          company_name: rel.company_name,
          company_website: rel.properties?.website
        };
      });

      // Set job_title from primary company relationship
      const primaryCompany = contact.companies.find(c => c.is_primary);
      if (primaryCompany) {
        contact.job_title = primaryCompany.role;
      }

      // Get tags
      contact.tags = await this.getContactTags(row.id);

    } catch (error) {
      logger.warn('Failed to fetch additional contact data:', { contactId: row.id, error });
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
