/**
 * ContactCoreService - Foundation Layer
 *
 * Pure CRUD operations and basic contact management.
 * This service handles all direct database operations for contacts
 * without any AI or external service dependencies.
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { Contact, ContactMethod } from '../../types/database';
import { DatabaseService } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import {
  withServiceErrorHandling,
  createErrorContext,
} from '../../utils/serviceErrorHandler';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';

export interface ContactFilter {
  search?: string;
  tags?: string[];
  company?: string;
  email?: string;
  limit?: number;
  offset?: number;
}

export interface ExportOptions {
  format: 'csv' | 'json';
  filters?: ContactFilter;
}

/**
 * Foundation service for all contact operations
 */
export class ContactCoreService extends DatabaseTransactionMixin {
  protected initialized = false;

  constructor(db: DatabaseService) {
    super(db);
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Verify database schema
      await this.verifyDatabaseSchema();
      this.initialized = true;
      logger.info('ContactCoreService initialized successfully');
    } catch (error) {
      logger.error('ContactCoreService initialization failed', { error });
      throw error;
    }
  }

  private async verifyDatabaseSchema(): Promise<void> {
    const tables = ['contacts', 'contact_methods', 'contact_tags'];
    for (const table of tables) {
      const exists = await this.db
        .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`)
        .get(table);

      if (!exists) {
        throw new Error(`Required table ${table} does not exist`);
      }
    }
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  // ============================================
  // Core CRUD Operations
  // ============================================

  /**
   * Create a new contact
   */
  async create(data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Validation
        const validation = this.validateContactData(data);
        if (!validation.success) {
          return ServiceResultBuilder.validationError(validation.errors || []);
        }

        // Generate ID if not provided
        const contactId = data.id || uuidv4();
        const now = new Date().toISOString();

        const contact: Contact = {
          id: contactId,
          first_name: data.first_name || '',
          last_name: data.last_name || '',
          email: data.email || null,
          phone: data.phone || null,
          company: data.company || null,
          job_title: data.job_title || null,
          notes: data.notes || null,
          tags: Array.isArray(data.tags)
            ? data.tags.join(', ')
            : (data.tags as any) || null,
          metadata: data.metadata || {},
          created_at: now,
          updated_at: now,
          last_contacted_at: data.last_contacted_at || null,
          contact_frequency_days: data.contact_frequency_days || null,
          linkedin_url: data.linkedin_url || null,
          twitter_handle: data.twitter_handle || null,
          address: data.address || null,
          city: data.city || null,
          state: data.state || null,
          country: data.country || null,
          postal_code: data.postal_code || null,
          birthday: data.birthday || null,
          avatar_url: data.avatar_url || null,
          company_id: data.company_id || null,
          lead_score: data.lead_score || null,
          lifecycle_stage: data.lifecycle_stage || null,
          source: data.source || null,
        };

        // Insert into database
        const columns = Object.keys(contact).join(', ');
        const placeholders = Object.keys(contact)
          .map(() => '?')
          .join(', ');
        const values = Object.values(contact).map((v) =>
          typeof v === 'object' && v !== null ? JSON.stringify(v) : v
        );

        await this.db
          .prepare(`INSERT INTO contacts (${columns}) VALUES (${placeholders})`)
          .run(...values);

        logger.info('Contact created successfully', { contactId });
        return ServiceResultBuilder.success(contact);
      },
      createErrorContext('create', 'ContactCoreService', { data }),
      'Contact Creation'
    );
  }

  /**
   * Update an existing contact
   */
  async update(
    id: string,
    data: Partial<Contact>
  ): Promise<ServiceResult<Contact | null>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Check if contact exists
        const existing = await this.getById(id);
        if (!existing.success || !existing.data) {
          return ServiceResultBuilder.error('Contact not found');
        }

        // Remove read-only fields
        delete data.id;
        delete data.created_at;
        data.updated_at = new Date().toISOString();

        // Build update query
        const updates: string[] = [];
        const values: any[] = [];

        for (const [key, value] of Object.entries(data)) {
          updates.push(`${key} = ?`);
          values.push(
            typeof value === 'object' && value !== null
              ? JSON.stringify(value)
              : value
          );
        }

        values.push(id);

        await this.db
          .prepare(`UPDATE contacts SET ${updates.join(', ')} WHERE id = ?`)
          .run(...values);

        // Fetch and return updated contact
        const updated = await this.getById(id);
        logger.info('Contact updated successfully', { contactId: id });
        return updated;
      },
      createErrorContext('update', 'ContactCoreService', { id, data }),
      'Contact Update'
    );
  }

  /**
   * Delete a contact
   */
  async delete(id: string): Promise<ServiceResult<boolean>> {
    await this.ensureInitialized();

    // Use transaction to delete all related data
    return await this.withTransaction(async (db) => {
      // Delete contact methods
      await this.db
        .prepare('DELETE FROM contact_methods WHERE contact_id = ?')
        .run(id);

      // Delete contact tags
      await this.db
        .prepare('DELETE FROM contact_tags WHERE contact_id = ?')
        .run(id);

      // Delete contact
      const result = await this.db
        .prepare('DELETE FROM contacts WHERE id = ?')
        .run(id);

      if (result.changes === 0) {
        throw new Error('Contact not found');
      }

      logger.info('Contact deleted successfully', { contactId: id });
      return true;
    });
  }

  /**
   * Get a contact by ID
   */
  async getById(id: string): Promise<ServiceResult<Contact | null>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const contact = (await this.db
          .prepare('SELECT * FROM contacts WHERE id = ?')
          .get(id)) as Contact | undefined;

        if (!contact) {
          return ServiceResultBuilder.success(null);
        }

        // Parse JSON fields
        if (typeof contact.metadata === 'string') {
          contact.metadata = JSON.parse(contact.metadata);
        }

        return ServiceResultBuilder.success(contact);
      },
      createErrorContext('getById', 'ContactCoreService', { id }),
      'Contact Retrieval'
    );
  }

  /**
   * Get all contacts with optional filters
   */
  async getAll(filters?: ContactFilter): Promise<ServiceResult<Contact[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        let query = 'SELECT * FROM contacts WHERE 1=1';
        const params: any[] = [];

        if (filters) {
          if (filters.search) {
            query += ` AND (
              first_name LIKE ? OR
              last_name LIKE ? OR
              email LIKE ? OR
              company LIKE ?
            )`;
            const searchPattern = `%${filters.search}%`;
            params.push(
              searchPattern,
              searchPattern,
              searchPattern,
              searchPattern
            );
          }

          if (filters.company) {
            query += ' AND company LIKE ?';
            params.push(`%${filters.company}%`);
          }

          if (filters.email) {
            query += ' AND email LIKE ?';
            params.push(`%${filters.email}%`);
          }

          if (filters.tags && filters.tags.length > 0) {
            const tagPlaceholders = filters.tags.map(() => '?').join(',');
            query += ` AND id IN (
              SELECT contact_id FROM contact_tags WHERE tag IN (${tagPlaceholders})
            )`;
            params.push(...filters.tags);
          }

          query += ' ORDER BY updated_at DESC';

          if (filters.limit) {
            query += ' LIMIT ?';
            params.push(filters.limit);
          }

          if (filters.offset) {
            query += ' OFFSET ?';
            params.push(filters.offset);
          }
        }

        const contacts = (await this.db
          .prepare(query)
          .all(...params)) as Contact[];

        // Parse JSON fields
        contacts.forEach((contact) => {
          if (typeof contact.metadata === 'string') {
            contact.metadata = JSON.parse(contact.metadata);
          }
        });

        return ServiceResultBuilder.success(contacts);
      },
      createErrorContext('getAll', 'ContactCoreService', { filters }),
      'Contact List'
    );
  }

  // ============================================
  // Search & Query Operations
  // ============================================

  /**
   * Search contacts by query string
   */
  async search(query: string): Promise<ServiceResult<Contact[]>> {
    return this.getAll({ search: query });
  }

  /**
   * Search contacts by email
   */
  async searchByEmail(email: string): Promise<ServiceResult<Contact[]>> {
    return this.getAll({ email });
  }

  /**
   * Search contacts by company
   */
  async searchByCompany(company: string): Promise<ServiceResult<Contact[]>> {
    return this.getAll({ company });
  }

  // ============================================
  // Contact Methods Management
  // ============================================

  /**
   * Add a contact method (email, phone, etc.)
   */
  async addContactMethod(
    contactId: string,
    method: ContactMethod
  ): Promise<ServiceResult<string>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const methodId = uuidv4();
        const now = new Date().toISOString();

        await this.db
          .prepare(
            `INSERT INTO contact_methods (id, contact_id, method_type, value, is_primary, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(
            methodId,
            contactId,
            (method as any).method_type || (method as any).type || 'email',
            method.value,
            method.is_primary ? 1 : 0,
            now
          );

        logger.info('Contact method added', { contactId, methodId });
        return ServiceResultBuilder.success(methodId);
      },
      createErrorContext('addContactMethod', 'ContactCoreService', {
        contactId,
        method,
      }),
      'Contact Method'
    );
  }

  /**
   * Update a contact method
   */
  async updateContactMethod(
    methodId: string,
    updates: Partial<ContactMethod>
  ): Promise<ServiceResult<boolean>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const updateFields: string[] = [];
        const values: any[] = [];

        if (updates.value !== undefined) {
          updateFields.push('value = ?');
          values.push(updates.value);
        }

        if (updates.is_primary !== undefined) {
          updateFields.push('is_primary = ?');
          values.push(updates.is_primary ? 1 : 0);
        }

        if (updateFields.length === 0) {
          return ServiceResultBuilder.success(true);
        }

        values.push(methodId);
        const result = await this.db
          .prepare(
            `UPDATE contact_methods SET ${updateFields.join(', ')} WHERE id = ?`
          )
          .run(...values);

        return ServiceResultBuilder.success(result.changes > 0);
      },
      createErrorContext('updateContactMethod', 'ContactCoreService', {
        methodId,
        updates,
      }),
      'Contact Method Update'
    );
  }

  /**
   * Delete a contact method
   */
  async deleteContactMethod(methodId: string): Promise<ServiceResult<boolean>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const result = await this.db
          .prepare('DELETE FROM contact_methods WHERE id = ?')
          .run(methodId);

        return ServiceResultBuilder.success(result.changes > 0);
      },
      createErrorContext('deleteContactMethod', 'ContactCoreService', {
        methodId,
      }),
      'Contact Method Deletion'
    );
  }

  /**
   * Get contact methods for a contact
   */
  async getContactMethods(
    contactId: string,
    methodType?: string
  ): Promise<ServiceResult<ContactMethod[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        let query = 'SELECT * FROM contact_methods WHERE contact_id = ?';
        const params: any[] = [contactId];

        if (methodType) {
          query += ' AND method_type = ?';
          params.push(methodType);
        }

        query += ' ORDER BY is_primary DESC, created_at ASC';

        const methods = (await this.db
          .prepare(query)
          .all(...params)) as ContactMethod[];

        return ServiceResultBuilder.success(methods);
      },
      createErrorContext('getContactMethods', 'ContactCoreService', {
        contactId,
        methodType,
      }),
      'Contact Methods Retrieval'
    );
  }

  // ============================================
  // Tags Management
  // ============================================

  /**
   * Add a tag to a contact
   */
  async addTag(
    contactId: string,
    tag: string
  ): Promise<ServiceResult<boolean>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Check if tag already exists
        const existing = await this.db
          .prepare(
            'SELECT id FROM contact_tags WHERE contact_id = ? AND tag = ?'
          )
          .get(contactId, tag);

        if (existing) {
          return ServiceResultBuilder.success(true);
        }

        const tagId = uuidv4();
        await this.db
          .prepare(
            'INSERT INTO contact_tags (id, contact_id, tag) VALUES (?, ?, ?)'
          )
          .run(tagId, contactId, tag);

        logger.debug('Tag added to contact', { contactId, tag });
        return ServiceResultBuilder.success(true);
      },
      createErrorContext('addTag', 'ContactCoreService', { contactId, tag }),
      'Tag Addition'
    );
  }

  /**
   * Remove a tag from a contact
   */
  async removeTag(
    contactId: string,
    tag: string
  ): Promise<ServiceResult<boolean>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const result = await this.db
          .prepare('DELETE FROM contact_tags WHERE contact_id = ? AND tag = ?')
          .run(contactId, tag);

        return ServiceResultBuilder.success(result.changes > 0);
      },
      createErrorContext('removeTag', 'ContactCoreService', { contactId, tag }),
      'Tag Removal'
    );
  }

  /**
   * Get all tags for a contact
   */
  async getTags(contactId: string): Promise<ServiceResult<string[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const tags = (await this.db
          .prepare('SELECT tag FROM contact_tags WHERE contact_id = ?')
          .all(contactId)) as { tag: string }[];

        return ServiceResultBuilder.success(tags.map((t) => t.tag));
      },
      createErrorContext('getTags', 'ContactCoreService', { contactId }),
      'Tag Retrieval'
    );
  }

  // ============================================
  // Export Operations
  // ============================================

  /**
   * Export contacts in specified format
   */
  async exportContacts(
    format: 'csv' | 'json',
    filters?: ContactFilter
  ): Promise<ServiceResult<string>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const contactsResult = await this.getAll(filters);
        if (!contactsResult.success || !contactsResult.data) {
          return ServiceResultBuilder.error(
            'Failed to retrieve contacts for export'
          );
        }

        const contacts = contactsResult.data;

        if (format === 'json') {
          return ServiceResultBuilder.success(
            JSON.stringify(contacts, null, 2)
          );
        }

        // CSV export
        if (contacts.length === 0) {
          return ServiceResultBuilder.success('');
        }

        // Generate CSV header
        const headers = [
          'id',
          'first_name',
          'last_name',
          'email',
          'phone',
          'company',
          'job_title',
          'city',
          'state',
          'country',
        ];

        const csvRows = [headers.join(',')];

        // Generate CSV rows
        for (const contact of contacts) {
          const row = headers.map((header) => {
            const value = contact[header as keyof Contact];
            if (value === null || value === undefined) return '';
            if (typeof value === 'string' && value.includes(',')) {
              return `"${value.replace(/"/g, '""')}"`;
            }
            return String(value);
          });
          csvRows.push(row.join(','));
        }

        return ServiceResultBuilder.success(csvRows.join('\n'));
      },
      createErrorContext('exportContacts', 'ContactCoreService', {
        format,
        filters,
      }),
      'Contact Export'
    );
  }

  // ============================================
  // Validation
  // ============================================

  private validateContactData(data: Partial<Contact>): {
    success: boolean;
    errors?: string[];
  } {
    const errors: string[] = [];

    // At least one name field required
    if (!data.first_name && !data.last_name) {
      errors.push('Either first name or last name is required');
    }

    // Validate email format if provided
    if (data.email && !this.isValidEmail(data.email)) {
      errors.push('Invalid email format');
    }

    // Validate phone format if provided
    if (data.phone && !this.isValidPhone(data.phone)) {
      errors.push('Invalid phone format');
    }

    return errors.length > 0 ? { success: false, errors } : { success: true };
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  private isValidPhone(phone: string): boolean {
    // Basic phone validation - can be enhanced
    const phoneRegex = /^[\d\s\-\+\(\)]+$/;
    return phoneRegex.test(phone) && phone.replace(/\D/g, '').length >= 10;
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('ContactCoreService shut down');
  }
}
