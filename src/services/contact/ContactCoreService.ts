/**
 * ContactCoreService - Core CRUD operations for contacts
 *
 * Part of the decomposed ContactService architecture.
 * Handles fundamental contact operations: create, read, update, delete.
 * Extends DatabaseTransactionMixin for standardized transaction management.
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger';
import { Contact } from '../../types/database';
import { ServiceResult } from '../../types/services';
import { DatabaseService } from '../../types/services';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { sanitizeContactForLog } from '../../utils/piiSanitizer';
import { ContactMethodService } from './ContactMethodService';
import { withServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { rateLimiterManager } from '../../utils/rateLimiter';
import { sanitizeInput, formatToPascalCase } from '../../utils/validation';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { ErrorMigrationHelpers } from '../../utils/modernErrorHandling';
import { formatPhoneToE164, parseEmailDomain } from '../../utils/contactHelpers';
import { IContactCoreService } from './interfaces';

/**
 * Core service for fundamental contact operations
 */
export class ContactCoreService extends DatabaseTransactionMixin implements IContactCoreService {
  private initialized = false;
  private methodService: ContactMethodService;

  constructor(db: DatabaseService) {
    super(db);
    const dbCheck = ErrorMigrationHelpers.requireService(
      db,
      'DatabaseService',
      { service: 'ContactCoreService', operation: 'constructor' }
    );
    if (typeof dbCheck === 'object' && 'error' in dbCheck) {
      throw new Error(dbCheck.error!);
    }

    this.methodService = new ContactMethodService(db);
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Test database connection
      await this.withTransaction(async (db) => {
        const testQuery = await db.dbGet('SELECT 1 as test');
        if (!testQuery || testQuery.test !== 1) {
          const connectionCheck = ErrorMigrationHelpers.validateCondition(
            false,
            'Database connection test failed',
            { service: 'ContactCoreService', operation: 'initialize' }
          );
          if (connectionCheck && 'error' in connectionCheck) {
            throw new Error(connectionCheck.error!);
          }
        }
        return testQuery;
      });

      this.initialized = true;
      logger.info('ContactCoreService initialized successfully');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('ContactCoreService initialization failed', { error: errorMessage });
      const initCheck = ErrorMigrationHelpers.validateCondition(
        false,
        `ContactCoreService initialization failed: ${errorMessage}`,
        { service: 'ContactCoreService', operation: 'initialize' }
      );
      if (initCheck && 'error' in initCheck) {
        throw new Error(initCheck.error!);
      }
    }
  }

  async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  /**
   * Create a new contact with contact methods
   * @param data - Partial contact data including name and optional methods
   * @returns ServiceResult with created contact or error
   */
  async create(data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    return withServiceErrorHandling(async () => {
      await this.ensureInitialized();

      // Apply rate limiting
      this.checkRateLimit();

      // Validate required fields
      this.validateRequiredFields(data);

      // Sanitize and format core contact data
      const sanitizedData = this.sanitizeContactData(data);

      logger.debug('Creating contact with sanitized data:', {
        first_name: sanitizedData.first_name,
        last_name: sanitizedData.last_name,
        display_name: sanitizedData.display_name
      });

      // Create contact and methods in transaction
      const result = await this.withTransaction(async (db) => {
        const contactId = uuidv4();
        const now = new Date().toISOString();

        // Insert core contact record
        const insertResult = await db.dbRun(`
          INSERT INTO contacts (
            id, first_name, last_name, display_name, notes, bio, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          contactId,
          sanitizedData.first_name,
          sanitizedData.last_name,
          sanitizedData.display_name,
          sanitizedData.notes,
          sanitizedData.bio,
          now,
          now
        ]);

        if (!insertResult || insertResult.changes === 0) {
          const createCheck = ErrorMigrationHelpers.validateCondition(
            insertResult && insertResult.changes > 0,
            'Failed to create contact',
            { service: 'ContactCoreService', operation: 'create' }
          );
          if (createCheck && 'error' in createCheck) {
            throw new Error(createCheck.error!);
          }
        }

        logger.debug('Contact record created:', { contactId, changes: insertResult.changes });

        // Process contact methods (email, phone, etc.)
        const methodResults = await this.processContactMethods(contactId, data);

        // Return the created contact data
        return {
          id: contactId,
          first_name: sanitizedData.first_name,
          last_name: sanitizedData.last_name,
          display_name: sanitizedData.display_name,
          notes: sanitizedData.notes,
          bio: sanitizedData.bio,
          created_at: now,
          updated_at: now,
          contactMethods: methodResults
        };
      });

      rateLimiterManager.recordResult('contact-creation', { userId: 'default' }, result.success);

      if (!result.success) {
        const transactionCheck = ErrorMigrationHelpers.validateCondition(
          result.success,
          result.error || 'Transaction failed',
          { service: 'ContactCoreService', operation: 'create' }
        );
        if (transactionCheck && 'error' in transactionCheck) {
          throw new Error(transactionCheck.error!);
        }
      }

      const contactData = result.data;
      logger.info('Contact created successfully', {
        contact: sanitizeContactForLog(contactData),
        methodCount: (contactData as any).contactMethods?.length || 0
      });

      return contactData as Contact;
    }, createErrorContext('create contact', 'ContactCoreService'));
  }

  /**
   * Get contact by ID with contact methods
   * @param id - Contact ID to retrieve
   * @returns ServiceResult with contact or null if not found
   */
  async getById(id: string): Promise<ServiceResult<Contact | null>> {
    try {
      await this.ensureInitialized();

      if (!id) {
        return ServiceResultBuilder.success(null);
      }

      // Get core contact data
      const contact = await this.db.dbGet(`
        SELECT * FROM contacts WHERE id = ?
      `, [id]);

      if (!contact) {
        return ServiceResultBuilder.success(null);
      }

      // Get and format contact with methods
      const contactWithMethods = await this.populateContactMethods(contact);
      return ServiceResultBuilder.success(contactWithMethods);
    } catch (error) {
      logger.error('Error getting contact by ID', { id, error });
      return ServiceResultBuilder.fromError(error, 'Failed to get contact by ID');
    }
  }

  /**
   * Populate contact with methods in both modern and legacy formats
   */
  private async populateContactMethods(contact: any): Promise<Contact> {
    // Get contact methods
    const methods = await this.db.dbAll(`
      SELECT * FROM contact_methods
      WHERE contact_id = ?
      ORDER BY is_primary DESC, created_at ASC
    `, [contact.id]);

    // Convert to expected formats
    const { emails, phones } = this.formatContactMethods(methods);

    // Attach methods to contact in both new and legacy formats
    return {
      ...contact,
      // Modern unified methods array for UI
      methods,
      contact_methods: methods,
      // Legacy format for backward compatibility
      email: emails.find(e => e.is_primary)?.email || emails[0]?.email || undefined,
      phone: phones.find(p => p.is_primary)?.phone || phones[0]?.phone || undefined,
      // Modern format for UI components
      emails: emails.length > 0 ? emails : undefined,
      phones: phones.length > 0 ? phones : undefined
    };
  }

  /**
   * Format contact methods into email and phone arrays
   */
  private formatContactMethods(methods: any[]): { emails: any[], phones: any[] } {
    const emails = methods.filter(m => m.method_type === 'email').map(m => ({
      email: m.value,
      is_primary: m.is_primary === 1,
      subtype: m.subtype || 'work'
    }));

    const phones = methods.filter(m => m.method_type === 'phone').map(m => ({
      phone: m.value,
      is_primary: m.is_primary === 1,
      subtype: m.subtype || 'work'
    }));

    return { emails, phones };
  }

  /**
   * Get all contacts with efficient batch query
   * @param filters - Optional filters for sorting and pagination
   * @returns ServiceResult with array of contacts
   */
  async getAll(filters?: any): Promise<ServiceResult<Contact[]>> {
    try {
      await this.ensureInitialized();

      // Build and execute query
      const query = this.buildContactQuery(filters);
      const contacts = await this.db.dbAll(query);

      if (!contacts || contacts.length === 0) {
        return ServiceResultBuilder.success([]);
      }

      // Batch populate all contact methods
      const populatedContacts = await this.batchPopulateContactMethods(contacts);
      return ServiceResultBuilder.success(populatedContacts);
    } catch (error) {
      logger.error('Error getting all contacts', { error });
      return ServiceResultBuilder.fromError(error, 'Failed to get contacts');
    }
  }

  /**
   * Build SQL query for contacts with filters
   */
  private buildContactQuery(filters?: any): string {
    let query = `
      SELECT c.*,
        (SELECT COUNT(*) FROM contact_methods cm WHERE cm.contact_id = c.id) as method_count
      FROM contacts c
    `;

    // Add ORDER BY clause
    const sortField = this.getSortField(filters);
    const sortOrder = this.getSortOrder(filters);
    query += ` ORDER BY ${sortField} ${sortOrder}`;

    // Add LIMIT and OFFSET
    if (filters?.limit && typeof filters.limit === 'number') {
      query += ` LIMIT ${Math.max(1, Math.min(filters.limit, 100))}`;
    }

    if (filters?.offset && typeof filters.offset === 'number') {
      query += ` OFFSET ${Math.max(0, filters.offset)}`;
    }

    return query;
  }

  /**
   * Get sort field from filters
   */
  private getSortField(filters?: any): string {
    if (filters?.sort === 'updated_at' || filters?.sortBy === 'updated_at') {
      return 'c.updated_at';
    }
    return 'c.last_name, c.first_name';
  }

  /**
   * Get sort order from filters
   */
  private getSortOrder(filters?: any): string {
    if (filters?.order === 'DESC' || filters?.sortOrder === 'DESC') {
      return 'DESC';
    }
    return 'ASC';
  }

  /**
   * Batch populate contact methods for multiple contacts
   */
  private async batchPopulateContactMethods(contacts: any[]): Promise<Contact[]> {
    // Batch fetch all contact methods
    const contactIds = contacts.map(c => c.id);
    const placeholders = contactIds.map(() => '?').join(',');

    const allMethods = await this.db.dbAll(`
      SELECT * FROM contact_methods
      WHERE contact_id IN (${placeholders})
      ORDER BY contact_id, is_primary DESC, created_at ASC
    `, contactIds);

    // Group methods by contact_id
    const methodsByContactId = this.groupMethodsByContactId(allMethods);

    // Populate each contact
    return contacts.map(contact => this.populateContact(contact, methodsByContactId[contact.id] || []));
  }

  /**
   * Group methods by contact ID for efficient lookup
   */
  private groupMethodsByContactId(methods: any[]): Record<string, any[]> {
    return methods.reduce((acc, method) => {
      if (!acc[method.contact_id]) {
        acc[method.contact_id] = [];
      }
      acc[method.contact_id].push(method);
      return acc;
    }, {} as Record<string, any[]>);
  }

  /**
   * Populate a single contact with methods
   */
  private populateContact(contact: any, methods: any[]): Contact {
    const { emails, phones } = this.formatContactMethods(methods);

    return {
      ...contact,
      methods,
      contact_methods: methods,
      email: emails.find(e => e.is_primary)?.email || emails[0]?.email || undefined,
      phone: phones.find(p => p.is_primary)?.phone || phones[0]?.phone || undefined,
      emails: emails.length > 0 ? emails : undefined,
      phones: phones.length > 0 ? phones : undefined
    };
  }

  /**
   * Update contact
   */
  async update(id: string, data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    return withServiceErrorHandling(async () => {
      await this.ensureInitialized();

      const idValidation = ErrorMigrationHelpers.requireParam(
        id,
        'Contact ID',
        { service: 'ContactCoreService', operation: 'update' }
      );
      if (typeof idValidation === 'object' && 'error' in idValidation) {
        throw new Error(idValidation.error!);
      }

      // Get existing contact
      const existingContactResult = await this.getById(id);
      const contactValidation = ErrorMigrationHelpers.validateCondition(
        existingContactResult.success && !!existingContactResult.data,
        'Contact not found',
        { service: 'ContactCoreService', operation: 'update' }
      );
      if (contactValidation && 'error' in contactValidation) {
        throw new Error(contactValidation.error!);
      }

      const result = await this.withTransaction(async (db) => {
        // Update core contact fields
        const updateFields: string[] = [];
        const updateValues: any[] = [];

        if (data.first_name !== undefined) {
          updateFields.push('first_name = ?');
          updateValues.push(formatToPascalCase(sanitizeInput(data.first_name)));
        }

        if (data.last_name !== undefined) {
          updateFields.push('last_name = ?');
          updateValues.push(formatToPascalCase(sanitizeInput(data.last_name)));
        }

        if (data.display_name !== undefined) {
          updateFields.push('display_name = ?');
          updateValues.push(data.display_name);
        }

        if (data.notes !== undefined) {
          updateFields.push('notes = ?');
          updateValues.push(data.notes ? sanitizeInput(data.notes) : null);
        }

        if (data.bio !== undefined) {
          updateFields.push('bio = ?');
          updateValues.push(data.bio ? sanitizeInput(data.bio) : null);
        }

        if (updateFields.length > 0) {
          updateFields.push('updated_at = ?');
          updateValues.push(new Date().toISOString());
          updateValues.push(id);

          await db.dbRun(`
            UPDATE contacts SET ${updateFields.join(', ')} WHERE id = ?
          `, updateValues);
        }

        const updatedContactResult = await this.getById(id);
        return updatedContactResult.success ? updatedContactResult.data : null;
      });

      const updateCheck = ErrorMigrationHelpers.validateCondition(
        result.success,
        result.error || 'Update failed',
        { service: 'ContactCoreService', operation: 'update' }
      );
      if (updateCheck && 'error' in updateCheck) {
        throw new Error(updateCheck.error!);
      }

      logger.info('Contact updated successfully', { id });
      return result.data!;
    }, createErrorContext('update contact', 'ContactCoreService', { id }));
  }

  /**
   * Delete contact
   */
  async delete(id: string): Promise<ServiceResult<boolean>> {
    return withServiceErrorHandling(async () => {
      await this.ensureInitialized();

      const idValidation = ErrorMigrationHelpers.requireParam(
        id,
        'Contact ID',
        { service: 'ContactCoreService', operation: 'delete' }
      );
      if (typeof idValidation === 'object' && 'error' in idValidation) {
        throw new Error(idValidation.error!);
      }

      const result = await this.withTransaction(async (db) => {
        // Delete contact (cascade will handle contact_methods)
        const deleteResult = await db.dbRun(
          'DELETE FROM contacts WHERE id = ?',
          [id]
        );

        return deleteResult.changes > 0;
      });

      const deleteCheck = ErrorMigrationHelpers.validateCondition(
        result.success,
        result.error || 'Delete failed',
        { service: 'ContactCoreService', operation: 'delete' }
      );
      if (deleteCheck && 'error' in deleteCheck) {
        throw new Error(deleteCheck.error!);
      }

      const deleted = result.data;
      if (deleted) {
        logger.info('Contact deleted successfully', { id });
      }

      return deleted;
    }, createErrorContext('delete contact', 'ContactCoreService', { id }));
  }

  /**
   * Check rate limiting for contact creation
   */
  private checkRateLimit(): void {
    const rateLimitResult = rateLimiterManager.checkLimit('contact-creation', { userId: 'default' });
    if (!rateLimitResult.allowed) {
      rateLimiterManager.recordResult('contact-creation', { userId: 'default' }, false);
      const rateLimitCheck = ErrorMigrationHelpers.validateCondition(
        rateLimitResult.allowed,
        `Rate limit exceeded. Try again in ${rateLimitResult.retryAfter || 60} seconds.`,
        { service: 'ContactCoreService', operation: 'create' }
      );
      if (rateLimitCheck && 'error' in rateLimitCheck) {
        throw new Error(rateLimitCheck.error!);
      }
    }
  }

  /**
   * Validate required fields for contact creation
   */
  private validateRequiredFields(data: Partial<Contact>): void {
    if (!data.first_name || !data.last_name) {
      rateLimiterManager.recordResult('contact-creation', { userId: 'default' }, false);
      const nameValidation = ErrorMigrationHelpers.validateCondition(
        false,
        'First name and last name are required',
        { service: 'ContactCoreService', operation: 'create' }
      );
      if (nameValidation && 'error' in nameValidation) {
        throw new Error(nameValidation.error!);
      }
    }
  }

  /**
   * Sanitize and format contact data
   */
  private sanitizeContactData(data: Partial<Contact>): any {
    return {
      first_name: formatToPascalCase(sanitizeInput(data.first_name!)),
      last_name: formatToPascalCase(sanitizeInput(data.last_name!)),
      display_name: data.display_name || `${data.first_name!} ${data.last_name!}`,
      notes: data.notes ? sanitizeInput(data.notes) : null,
      bio: data.bio ? sanitizeInput(data.bio) : null
    };
  }

  /**
   * Process and add contact methods for a contact
   */
  private async processContactMethods(contactId: string, data: Partial<Contact>): Promise<string[]> {
    const contactMethods = this.extractContactMethods(data);
    const methodResults: string[] = [];

    for (const method of contactMethods) {
      try {
        const methodResult = await this.methodService.addContactMethod(contactId, method, true);
        if (methodResult.success && methodResult.data) {
          methodResults.push(methodResult.data);
          logger.debug('Contact method added:', {
            type: method.method_type,
            subtype: method.subtype,
            methodId: methodResult.data
          });
        } else {
          logger.warn('Failed to add contact method:', {
            type: method.method_type,
            error: methodResult.error
          });
        }
      } catch (error) {
        logger.warn('Contact method creation failed:', {
          type: method.method_type,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }

    return methodResults;
  }

  /**
   * Extract contact methods from input data
   */
  private extractContactMethods(data: Partial<Contact>): any[] {
    const methods: any[] = [];

    // Determine default country from email TLD if available
    const getPrimaryEmail = (): string | undefined => {
      const emailsArr: any[] = Array.isArray((data as any).emails) ? (data as any).emails : [];
      return (
        emailsArr.find((e) => e?.isPrimary)?.value ||
        emailsArr[0]?.value ||
        (data as any).email ||
        undefined
      );
    };
    const inferDefaultCountryFromEmailTld = (): string | undefined => {
      const email = getPrimaryEmail();
      const domain = email ? parseEmailDomain(email) : null;
      if (!domain) return undefined;
      const parts = domain.split('.');
      const tld = (parts[parts.length - 1] || '').toUpperCase();
      if (tld === 'CH') return 'CH';
      if (tld === 'FR') return 'FR';
      if (tld === 'DE') return 'DE';
      if (tld === 'IT') return 'IT';
      if (tld === 'AT') return 'AT';
      if (tld === 'ES') return 'ES';
      return undefined;
    };
    const defaultCountry = inferDefaultCountryFromEmailTld();

    // Handle email (legacy single field or modern array)
    if (data.email) {
      methods.push({
        method_type: 'email',
        subtype: 'work',
        value: data.email.toLowerCase(),
        is_primary: true
      });
    }

    if ((data as any).emails && Array.isArray((data as any).emails)) {
      (data as any).emails.forEach((email: any, index: number) => {
        if (email?.value) {
          methods.push({
            method_type: 'email',
            subtype: email.label || email.subtype || 'work',
            value: String(email.value).toLowerCase(),
            is_primary: email.isPrimary || index === 0
          });
        }
      });
    }

    // Handle phone (legacy single field or modern array) with normalization
    const normalizePhone = (raw: string): string => {
      const res = formatPhoneToE164(String(raw), defaultCountry);
      return res.isValid && res.formatted ? res.formatted : String(raw);
    };

    if (data.phone) {
      methods.push({
        method_type: 'phone',
        subtype: 'work',
        value: normalizePhone(data.phone),
        is_primary: true
      });
    }

    if ((data as any).phones && Array.isArray((data as any).phones)) {
      (data as any).phones.forEach((phone: any, index: number) => {
        if (phone?.value) {
          methods.push({
            method_type: 'phone',
            subtype: phone.label || phone.subtype || 'work',
            value: normalizePhone(phone.value),
            is_primary: phone.isPrimary || index === 0
          });
        }
      });
    }

    // Handle social media
    if (data.linkedin_url) {
      methods.push({
        method_type: 'social',
        subtype: 'linkedin',
        value: data.linkedin_url,
        is_primary: false
      });
    }

    if (data.twitter_url) {
      methods.push({
        method_type: 'social',
        subtype: 'twitter',
        value: data.twitter_url,
        is_primary: false
      });
    }

    if (data.website) {
      methods.push({
        method_type: 'social',
        subtype: 'website',
        value: data.website,
        is_primary: false
      });
    }

    return methods;
  }

  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('ContactCoreService shut down');
  }

  // Alias methods for backward compatibility
  async createContact(data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    return this.create(data);
  }

  async updateContact(id: string, data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    return this.update(id, data);
  }

  async getByUser(userId: string): Promise<ServiceResult<Contact[]>> {
    return this.getAll({ user_id: userId });
  }

  async getByOrg(orgId: string): Promise<ServiceResult<Contact[]>> {
    return this.getAll({ org_id: orgId });
  }

  async search(searchTerm: string): Promise<ServiceResult<Contact[]>> {
    return this.getAll({ search: searchTerm });
  }

  // Tag methods - stub implementations
  async addTag(contactId: string, tagId: string): Promise<ServiceResult<boolean>> {
    logger.warn('addTag not implemented in ContactCoreService');
    return { success: true, data: true };
  }

  async removeTag(contactId: string, tagId: string): Promise<ServiceResult<boolean>> {
    logger.warn('removeTag not implemented in ContactCoreService');
    return { success: true, data: true };
  }

  async getTags(contactId: string): Promise<ServiceResult<any[]>> {
    logger.warn('getTags not implemented in ContactCoreService');
    return { success: true, data: [] };
  }

  async updateTags(contactId: string, tagIds: string[]): Promise<ServiceResult<boolean>> {
    logger.warn('updateTags not implemented in ContactCoreService');
    return { success: true, data: true };
  }

  async getContactTags(contactId: string): Promise<ServiceResult<any[]>> {
    logger.warn('getContactTags not implemented in ContactCoreService');
    return { success: true, data: [] };
  }

  async updateLastContacted(contactId: string, date: Date): Promise<ServiceResult<boolean>> {
    const result = await this.update(contactId, { last_contacted: date.toISOString() as any });
    return { success: result.success, data: result.success, error: result.error };
  }

  // Export methods - stub implementations
  async exportContacts(filePath: string, format: string): Promise<ServiceResult<boolean>> {
    logger.warn('exportContacts not implemented in ContactCoreService');
    return { success: true, data: true };
  }

  async exportContactDetails(contactId: string, filePath: string, format: string): Promise<ServiceResult<boolean>> {
    logger.warn('exportContactDetails not implemented in ContactCoreService');
    return { success: true, data: true };
  }

  // Contact method operations
  async addContactMethod(contactId: string, method: any): Promise<ServiceResult<string>> {
    return this.methodService.addContactMethod(contactId, method);
  }

  async getContactMethods(contactId: string): Promise<ServiceResult<any[]>> {
    return this.methodService.getContactMethods(contactId);
  }

  async updateContactMethod(methodId: string, data: any): Promise<ServiceResult<boolean>> {
    return this.methodService.updateContactMethod(methodId, data);
  }

  async removeContactMethod(methodId: string): Promise<ServiceResult<boolean>> {
    return this.methodService.removeContactMethod(methodId);
  }
}