import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';
import { Contact } from '../types/database';
import { ServiceResult, ContactFilter, ContactService as ContactServiceInterface } from '../types/services';
import { DatabaseService } from '../types/services';
import { DatabaseTransactionMixin } from './DatabaseTransactionMixin';
import { sanitizeContactForLog } from '../utils/piiSanitizer';
import { ContactValidationService } from './contact/ContactValidationService';
import { ContactMethodService } from './contact/ContactMethodService';
import { ContactSearchService } from './contact/ContactSearchService';
import { ContactTagService } from './contact/ContactTagService';
import { ContactExportService } from './contact/ContactExportService';

/**
 * ContactService - Core CRUD operations for contacts
 * Delegates specialized operations to sub-services
 */
export class ContactService extends DatabaseTransactionMixin implements ContactServiceInterface {
  private initialized = false;
  private validationService: ContactValidationService;
  private methodService: ContactMethodService;
  private searchService: ContactSearchService;
  private tagService: ContactTagService;
  private exportService: ContactExportService;

  constructor(db: DatabaseService) {
    super(db);
    if (!db) {
      throw new Error('Database service is required');
    }

    // Initialize sub-services
    this.validationService = new ContactValidationService();
    this.methodService = new ContactMethodService(db);
    this.searchService = new ContactSearchService(db);
    this.tagService = new ContactTagService(db);
    this.exportService = new ContactExportService(db);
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
      if (!this.db) {
        throw new Error('Database service not initialized');
      }

      // Initialize database if needed
      if (!this.db.isConnected()) {
        await this.db.initialize();
        
        if (!this.db.isConnected()) {
          throw new Error('Database failed to connect after initialization');
        }
      }

      // Verify we can query the database
      await this.withTransaction(async (db) => {
        const testQuery = await db.dbGet('SELECT 1 as test');
        if (!testQuery || testQuery.test !== 1) {
          throw new Error('Database connection test failed');
        }
        return testQuery;
      }, { 
        retries: 3,
        retryDelay: 1000,
        logLevel: 'debug'
      });

      this.initialized = true;
      logger.info('ContactService initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize ContactService', { error });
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
  }

  /**
   * Create a new contact
   */
  async create(data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    try {
      await this.ensureInitialized();

      // Validate contact data
      const validation = this.validationService.validateContactForCreation(data);
      if (!validation.isValid) {
        return {
          success: false,
          error: validation.errors.join(', '),
          code: 400
        };
      }

      const contactId = data.id || uuidv4();
      const now = Date.now();
      const validatedData = validation.sanitizedValue;

      // Create contact in transaction
      const result = await this.withTransaction(async (db) => {
        // Insert core contact record
        await db.dbRun(
          `INSERT INTO contacts (id, first_name, last_name, notes, last_contacted, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            contactId,
            validatedData.first_name,
            validatedData.last_name,
            validatedData.notes || null,
            validatedData.last_contacted || null,
            now,
            now
          ]
        );

        // Handle contact methods if provided
        if (data.email) {
          await this.methodService.addContactMethod(contactId, {
            method_type: 'email',
            value: data.email,
            is_primary: true
          });
        }

        if (data.phone) {
          await this.methodService.addContactMethod(contactId, {
            method_type: 'phone',
            value: data.phone,
            is_primary: true
          });
        }

        // Handle company relationship if provided
        if (data.company) {
          await this.createCompanyRelation(contactId, data.company);
        }

        // Handle tags if provided
        if (data.tags && Array.isArray(data.tags)) {
          await this.tagService.updateTags(contactId, data.tags);
        }

        // Return the created contact ID to fetch outside transaction
        return contactId;
      });

      if (!result) {
        throw new Error('Failed to create contact');
      }

      // Fetch the created contact outside transaction
      const createdContact = await this.getById(result);
      if (!createdContact) {
        throw new Error('Failed to retrieve created contact');
      }

      logger.info('Contact created successfully', {
        contact: sanitizeContactForLog(createdContact)
      });

      return { success: true, data: createdContact };
    } catch (error) {
      logger.error('Failed to create contact', { error, data });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create contact'
      };
    }
  }

  /**
   * Get contact by ID
   */
  async getById(id: string): Promise<Contact | null> {
    try {
      await this.ensureInitialized();

      const contact = await this.db.dbGet(
        'SELECT * FROM contacts WHERE id = ?',
        [id]
      );

      if (!contact) {
        return null;
      }

      // Populate additional fields
      return await this.populateContact(contact);
    } catch (error) {
      logger.error('Failed to get contact by ID', { error, id });
      return null;
    }
  }

  /**
   * Update a contact
   */
  async update(id: string, data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    try {
      await this.ensureInitialized();

      // Check if contact exists
      const existing = await this.getById(id);
      if (!existing) {
        return {
          success: false,
          error: 'Contact not found',
          code: 404
        };
      }

      // Validate update data
      const validation = this.validationService.validateContactForUpdate(data);
      if (!validation.isValid) {
        return {
          success: false,
          error: validation.errors.join(', '),
          code: 400
        };
      }

      const validatedData = validation.sanitizedValue;
      const now = Date.now();

      // Update in transaction
      const result = await this.withTransaction(async (db) => {
        // Build update query dynamically
        const updateFields: string[] = [];
        const updateValues: any[] = [];

        if (validatedData.first_name !== undefined) {
          updateFields.push('first_name = ?');
          updateValues.push(validatedData.first_name);
        }

        if (validatedData.last_name !== undefined) {
          updateFields.push('last_name = ?');
          updateValues.push(validatedData.last_name);
        }

        if (validatedData.notes !== undefined) {
          updateFields.push('notes = ?');
          updateValues.push(validatedData.notes);
        }

        if (data.last_contacted !== undefined) {
          updateFields.push('last_contacted = ?');
          updateValues.push(data.last_contacted);
        }

        updateFields.push('updated_at = ?');
        updateValues.push(now);

        // Add ID for WHERE clause
        updateValues.push(id);

        // Execute update
        await db.dbRun(
          `UPDATE contacts SET ${updateFields.join(', ')} WHERE id = ?`,
          updateValues
        );

        // Handle email update
        if (data.email !== undefined) {
          const emails = await this.methodService.getEmails(id);
          if (emails.length > 0) {
            await this.methodService.updateContactMethod(emails[0].id, { value: data.email });
          } else {
            await this.methodService.addContactMethod(id, {
              method_type: 'email',
              value: data.email,
              is_primary: true
            });
          }
        }

        // Handle phone update
        if (data.phone !== undefined) {
          const phones = await this.methodService.getPhones(id);
          if (phones.length > 0) {
            await this.methodService.updateContactMethod(phones[0].id, { value: data.phone });
          } else {
            await this.methodService.addContactMethod(id, {
              method_type: 'phone',
              value: data.phone,
              is_primary: true
            });
          }
        }

        // Handle company update
        if (data.company !== undefined) {
          await this.updateCompanyRelation(id, data.company);
        }

        // Handle tags update
        if (data.tags !== undefined && Array.isArray(data.tags)) {
          await this.tagService.updateTags(id, data.tags);
        }

        // Return the updated contact ID to fetch outside transaction
        return id;
      });

      if (!result) {
        throw new Error('Failed to update contact');
      }

      // Fetch the updated contact outside transaction
      const updatedContact = await this.getById(result);
      if (!updatedContact) {
        throw new Error('Failed to retrieve updated contact');
      }

      logger.info('Contact updated successfully', {
        contact: sanitizeContactForLog(updatedContact)
      });

      return { success: true, data: updatedContact };
    } catch (error) {
      logger.error('Failed to update contact', { error, id });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to update contact'
      };
    }
  }

  /**
   * Delete a contact
   */
  async delete(id: string): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();

      const result = await this.withTransaction(async (db) => {
        // Delete contact (cascade will handle related data)
        const deleteResult = await db.dbRun(
          'DELETE FROM contacts WHERE id = ?',
          [id]
        );

        return deleteResult.changes > 0;
      });

      if (result) {
        logger.info('Contact deleted successfully', { id });
      }

      return { success: true, data: result };
    } catch (error) {
      logger.error('Failed to delete contact', { error, id });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to delete contact'
      };
    }
  }

  /**
   * Get all contacts with optional filters
   */
  async getAll(filters?: ContactFilter): Promise<Contact[]> {
    try {
      await this.ensureInitialized();
      const contacts = await this.searchService.getAll(filters);
      
      // Populate additional fields for each contact
      const populatedContacts = await Promise.all(
        contacts.map(contact => this.populateContact(contact))
      );

      return populatedContacts;
    } catch (error) {
      logger.error('Failed to get contacts', { error });
      return [];
    }
  }

  /**
   * Search contacts
   */
  async search(query: string): Promise<Contact[]> {
    try {
      await this.ensureInitialized();
      const contacts = await this.searchService.search(query);
      
      // Populate additional fields
      const populatedContacts = await Promise.all(
        contacts.map(contact => this.populateContact(contact))
      );

      return populatedContacts;
    } catch (error) {
      logger.error('Failed to search contacts', { error });
      return [];
    }
  }

  /**
   * Update last contacted time
   */
  async updateLastContacted(contactId: string, date?: string): Promise<ServiceResult<boolean>> {
    const timestamp = date ? new Date(date).getTime() : Date.now();
    const result = await this.update(contactId, { last_contacted: timestamp.toString() });
    return {
      success: result.success,
      data: result.success,
      error: result.error
    };
  }

  /**
   * Populate contact with additional fields
   */
  private async populateContact(contact: any): Promise<Contact> {
    // Get primary email and phone
    const primaryEmail = await this.methodService.getPrimaryEmail(contact.id);
    const primaryPhone = await this.methodService.getPrimaryPhone(contact.id);
    
    // Get company
    const company = await this.getContactCompany(contact.id);
    
    // Get tags
    const tags = await this.tagService.getContactTags(contact.id);

    return {
      ...contact,
      email: primaryEmail || undefined,
      phone: primaryPhone || undefined,
      company: company || undefined,
      tags: tags.length > 0 ? tags : undefined
    };
  }

  /**
   * Create company relation
   */
  private async createCompanyRelation(contactId: string, companyName: string): Promise<void> {
    // This would integrate with the company/organization service
    // For now, just log
    logger.info('Company relation would be created', { contactId, companyName });
  }

  /**
   * Update company relation
   */
  private async updateCompanyRelation(contactId: string, companyName: string | null): Promise<void> {
    // This would integrate with the company/organization service
    // For now, just log
    logger.info('Company relation would be updated', { contactId, companyName });
  }

  /**
   * Get contact's company
   */
  private async getContactCompany(contactId: string): Promise<string | null> {
    // This would integrate with the company/organization service
    // For now, return null
    return null;
  }

  /**
   * Delegate methods to sub-services
   */
  
  // Contact methods
  async addContactMethod(contactId: string, method: any) {
    return this.methodService.addContactMethod(contactId, method);
  }

  async getContactMethods(contactId: string, methodType?: string) {
    return this.methodService.getContactMethods(contactId, methodType);
  }

  async updateContactMethod(methodId: string, updates: any) {
    return this.methodService.updateContactMethod(methodId, updates);
  }

  async removeContactMethod(methodId: string) {
    return this.methodService.removeContactMethod(methodId);
  }

  // Tags
  async addTag(contactId: string, tag: string) {
    return this.tagService.addTag(contactId, tag);
  }

  async removeTag(contactId: string, tag: string) {
    return this.tagService.removeTag(contactId, tag);
  }

  async getContactTags(contactId: string) {
    return this.tagService.getContactTags(contactId);
  }

  async updateTags(contactId: string, tags: string[]) {
    return this.tagService.updateTags(contactId, tags);
  }

  // Search
  async getByUser(userId: string) {
    return this.searchService.getByUser(userId);
  }

  async getByOrganization(organizationName: string) {
    return this.searchService.getByOrganization(organizationName);
  }

  async getByOrg(orgId: string): Promise<Contact[]> {
    try {
      await this.ensureInitialized();
      return await this.searchService.getAll({ org_id: orgId });
    } catch (error) {
      logger.error('Failed to get contacts by org', { error, orgId });
      return [];
    }
  }

  async getTags(contactId: string): Promise<string[]> {
    return this.getContactTags(contactId);
  }

  async getContactsByUser(userId: string): Promise<Contact[]> {
    return this.getByUser(userId);
  }

  async getContactsByOrg(orgId: string): Promise<Contact[]> {
    return this.getByOrg(orgId);
  }

  // Export
  async exportContacts(filePath: string, format: string) {
    return this.exportService.exportContacts(filePath, format);
  }

  async exportContactDetails(contactId: string, filePath: string, format: string) {
    return this.exportService.exportContactDetails(contactId, filePath, format);
  }

  /**
   * Shutdown the service
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('ContactService shut down');
  }

  // Legacy method compatibility
  async createContact(data: Partial<Contact> = {}): Promise<Contact | null> {
    const result = await this.create(data);
    return result.success ? result.data! : null;
  }

  async getContactById(id: string) {
    return this.getById(id);
  }

  async getContacts(filters: ContactFilter = {}) {
    const contacts = await this.getAll(filters);
    return { success: true, contacts };
  }

  async updateContact(id: string, data: Partial<Contact>): Promise<Contact | null> {
    const result = await this.update(id, data);
    return result.success ? result.data! : null;
  }

  async deleteContact(id: string): Promise<boolean> {
    const result = await this.delete(id);
    return result.success && !!result.data;
  }

  async searchContacts(query: string) {
    return this.search(query);
  }
}

export default ContactService;