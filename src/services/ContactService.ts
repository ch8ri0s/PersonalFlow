// src/services/ContactService.mjs

import path from 'path';
import crypto from 'crypto';
import { app } from 'electron';
import { logger } from '../utils/logger';
import { Contact } from '../types/database';
import type { ServiceResult } from '../types/services';
import DatabaseService from '../services/DatabaseService';

// Use Partial<Contact> instead of redefining ContactData
type ContactData = Partial<Contact>;

/**
 * ContactService – focused solely on contacts CRUD logic
 */
export default class ContactService {
  #db: DatabaseService;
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

  constructor(db: DatabaseService) {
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
   * Create a new contact
   */
  async create(data: ContactData = {}): Promise<ServiceResult<Contact>> {
    try {
      const now = new Date().toISOString();
      const id = data.id || crypto.randomUUID();

      // Get actual columns from the people table to avoid SQL errors
      const tableInfo = await this.#db.dbAll("PRAGMA table_info(people)");
      const validColumns = tableInfo.map(col => col.name);
      
      logger.info(`Valid columns for people table: ${validColumns.join(', ')}`);

      // Base contact object with required fields
      const contact: ContactData = {
        id,
        first_name: data.first_name || '',
        last_name: data.last_name || '',
        created_at: now,
        updated_at: now
      };
      
      // Add optional fields only if they exist in the schema
      const optionalFields = [
        'email', 'phone', 'job_title', 'company', 'notes', 
        'linkedin', 'twitter', 'website', 'avatar_url'
      ];
      
      for (const field of optionalFields) {
        if (validColumns.includes(field) && field in data) {
          contact[field] = data[field] || null;
        }
      }

      // Filter contact to only include valid fields that exist in the table
      const filteredContact = Object.fromEntries(
        Object.entries(contact).filter(([key]) => validColumns.includes(key))
      );

      const keys = Object.keys(filteredContact);
      const placeholders = keys.map(() => '?').join(', ');
      const values = Object.values(filteredContact);

      const sql = `INSERT INTO people (${keys.join(', ')}) VALUES (${placeholders})`;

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
        error: error.message,
        code: 500,
      };
    }
  }

  /**
   * Get a single contact by ID
   */
  async getById(id: string): Promise<Contact | null> {
    try {
      const row = await this.#db.dbGet(`SELECT * FROM people WHERE id = ?`, [
        id,
      ]);
      return row ? this.#formatContact(row) : null;
    } catch (error: any) {
      logger.error(`Error getting contact by ID ${id}:`, { error });
      throw error;
    }
  }

  /**
   * Get all contacts with optional filters
   */
  async getAll(
    filters: Record<string, any> = {},
    limit = 100
  ): Promise<Contact[]> {
    try {
      let sql = `SELECT * FROM people WHERE 1=1`;
      const params: any[] = [];

      for (const [key, value] of Object.entries(filters)) {
        sql += ` AND ${key} = ?`;
        params.push(value);
      }

      sql += ` ORDER BY updated_at DESC LIMIT ?`;
      params.push(limit);

      const rows = await this.#db.dbAll(sql, params);
      return rows.map(this.#formatContact);
    } catch (error: any) {
      logger.error('Error fetching contacts:', { error });
      throw error;
    }
  }

  /**
   * Get contacts by user ID
   */
  async getByUser(userId: string): Promise<Contact[]> {
    try {
      return this.getAll({ user_id: userId });
    } catch (error: any) {
      logger.error(`Error getting contacts for user ${userId}:`, { error });
      throw error;
    }
  }

  /**
   * Get contacts by organization ID
   */
  async getByOrg(orgId: string): Promise<Contact[]> {
    try {
      return this.getAll({ org_id: orgId });
    } catch (error: any) {
      logger.error(`Error getting contacts for organization ${orgId}:`, {
        error,
      });
      throw error;
    }
  }

  /**
   * Search contacts by query string
   */
  async search(query: string): Promise<Contact[]> {
    try {
      const searchQuery = `%${query}%`;
      const sql = `
        SELECT * FROM people 
        WHERE first_name LIKE ? 
        OR last_name LIKE ? 
        OR email LIKE ? 
        OR company LIKE ?
        OR job_title LIKE ?
        ORDER BY updated_at DESC
        LIMIT 100
      `;
      const rows = await this.#db.dbAll(sql, [
        searchQuery,
        searchQuery,
        searchQuery,
        searchQuery,
        searchQuery,
      ]);
      return rows.map(this.#formatContact);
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
    updates: ContactData
  ): Promise<ServiceResult<Contact>> {
    try {
      // Validate input
      if (!id || !updates) {
        return {
          success: false,
          error: 'Invalid input: id and updates are required'
        };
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

      // Add updated_at if not provided
      const data = {
        ...updates,
        updated_at: updates.updated_at || new Date().toISOString()
      };

      // Build update query
      const fields = Object.keys(data)
        .filter(key => data[key] !== undefined)
        .map(key => `${key} = ?`)
        .join(', ');
      
      const values = Object.keys(data)
        .filter(key => data[key] !== undefined)
        .map(key => data[key]);

      const sql = `UPDATE people SET ${fields} WHERE id = ?`;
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
      const contact = await this.getById(id);
      if (!contact) {
        return {
          success: false,
          error: 'Failed to retrieve updated contact'
        };
      }

      return {
        success: true,
        data: contact
      };

    } catch (err) {
      const error = err as Error;
      logger.error('Error updating contact:', { id, updates, error: error.message });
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
      const result = await this.#db.dbRun(`DELETE FROM people WHERE id = ?`, [
        id,
      ]);
      const success = result.changes > 0;
      logger.info(`Deleted contact: ${id}, success: ${success}`);

      return {
        success: true,
        data: success,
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
        `UPDATE people SET last_contacted = ?, updated_at = ? WHERE id = ?`,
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

  // Compatibility methods to match the older API

  /**
   * Compatibility method: Create a contact (matches older API)
   */
  async createContact(data: ContactData = {}) {
    const result = await this.create(data);
    return result.data;
  }

  /**
   * Compatibility method: Get contact by ID (matches older API)
   */
  async getContactById(id: string) {
    return this.getById(id);
  }

  /**
   * Compatibility method: Get contacts (matches older API)
   */
  async getContacts(filters: Record<string, any> = {}) {
    const contacts = await this.getAll(filters);
    return { success: true, contacts };
  }

  /**
   * Compatibility method: Get contacts by user (matches older API)
   */
  async getContactsByUser(userId: string) {
    return this.getByUser(userId);
  }

  /**
   * Compatibility method: Get contacts by organization (matches older API)
   */
  async getContactsByOrg(orgId: string) {
    return this.getByOrg(orgId);
  }

  /**
   * Compatibility method: Update contact (matches older API)
   */
  async updateContact(id: string, data: ContactData) {
    const result = await this.update(id, data);
    return result.data;
  }

  /**
   * Compatibility method: Delete contact (matches older API)
   */
  async deleteContact(id: string) {
    const result = await this.delete(id);
    return result.data;
  }

  /**
   * Compatibility method: Search contacts (matches older API)
   */
  async searchContacts(query: string) {
    return this.search(query);
  }

  /**
   * Convert DB row into API-friendly format
   */
  #formatContact(row: any): Contact {
    return {
      id: row.id,
      user_id: row.user_id,
      org_id: row.org_id,
      first_name: row.first_name,
      last_name: row.last_name,
      email: row.email,
      phone: row.phone,
      company: row.company,
      job_title: row.job_title,
      notes: row.notes,
      linkedin: row.linkedin,
      twitter: row.twitter,
      website: row.website,
      last_contacted: row.last_contacted,
      created_at: row.created_at,
      updated_at: row.updated_at,
    } as Contact;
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
}
