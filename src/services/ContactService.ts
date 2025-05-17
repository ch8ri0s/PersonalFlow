// src/services/ContactService.mjs

import path from 'path';
import crypto from 'crypto';
import { app } from 'electron';
import { logger } from '../utils/logger';
import { Contact } from '../types/database';
import type { ServiceResult } from '../types/services';

// Use Partial<Contact> instead of redefining ContactData
type ContactData = Partial<Contact>;

/**
 * ContactService – focused solely on contacts CRUD logic
 */
class ContactService {
  #db;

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

  constructor(db) {
    this.#db = db;
  }

  /**
   * Initialize the contact service
   */
  async initialize() {
    try {
      logger.info('Initializing ContactService');

      // Verify the people table exists
      const tableExists = await this.#db.dbGet(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='people'"
      );

      if (!tableExists) {
        logger.error(
          'ContactService initialization failed: people table does not exist'
        );
        throw new Error('People table does not exist in the database');
      }

      // Verify entity_tags table exists or create it
      await this.#db.dbRun(`
        CREATE TABLE IF NOT EXISTS entity_tags (
          id TEXT PRIMARY KEY,
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          tag_id TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (tag_id) REFERENCES tags (id) ON DELETE CASCADE
        )
      `);

      // Verify tags table exists or create it
      await this.#db.dbRun(`
        CREATE TABLE IF NOT EXISTS tags (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          color TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      logger.info('ContactService initialized successfully');
      return true;
    } catch (error: any) {
      logger.error('ContactService initialization failed:', { error });
      throw error;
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
      // Verify the contact exists
      const existingContact = await this.getById(id);
      if (!existingContact) {
        return {
          success: false,
          error: `Contact with ID ${id} not found`,
          code: 404,
        };
      }

      // Log the incoming update data
      logger.debug('ContactService.update - raw updates:', { id, updates });

      // Ensure updates is a plain object
      const updateData = typeof updates === 'string' 
        ? JSON.parse(updates) 
        : { ...updates };

      // Filter out fields that don't exist in the people table
      const validFields = [
        'first_name',
        'last_name',
        'email',
        'phone',
        'job_title',
        'company',
        'notes',
        'linkedin',
        'twitter',
        'website',
        'description',
        'avatar_url',
        'updated_at'
      ] as const;

      type ValidField = typeof validFields[number];
      type FilteredData = Partial<Record<ValidField, any>>;

      // Filter and validate the update data
      const filteredData = Object.entries(updateData)
        .filter(([key, value]) => validFields.includes(key as ValidField) && value !== undefined)
        .reduce<FilteredData>((acc, [key, value]) => ({ ...acc, [key]: value }), {});

      logger.debug('ContactService.update - filtered data:', filteredData);

      if (Object.keys(filteredData).length === 0) {
        return {
          success: false,
          error: 'No valid fields to update',
          code: 400,
        };
      }

      // Ensure updated_at is present and in the correct format
      if (!filteredData.updated_at) {
        filteredData.updated_at = new Date().toISOString();
      } else if (typeof filteredData.updated_at === 'number') {
        filteredData.updated_at = new Date(filteredData.updated_at).toISOString();
      }

      // Construct the SQL update query
      const updateFields = Object.keys(filteredData)
        .map(field => `${field} = @${field}`)
        .join(', ');

      const query = `
        UPDATE people 
        SET ${updateFields}
        WHERE id = @id
        RETURNING *
      `;

      // Execute the update
      logger.debug('ContactService.update - executing query:', { query, id, filteredData });
      const result = this.#db.prepare(query).get({
        id,
        ...filteredData,
      });

      if (!result) {
        throw new Error('Update failed - no rows returned');
      }

      logger.info('Contact updated successfully:', { id, fields: Object.keys(filteredData) });
      return {
        success: true,
        data: result as Contact,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error updating contact:', { error: errorMessage, id, updates });
      return {
        success: false,
        error: errorMessage,
        code: 500,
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

export default ContactService;
