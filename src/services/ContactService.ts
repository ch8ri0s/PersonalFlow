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
import { ContactIntelligenceService } from './contact/ContactIntelligenceService';
import { ContactEnhancementService } from './contact/ContactEnhancementService';
import { withServiceErrorHandling, createErrorContext } from '../utils/errorHandling';
import { rateLimiterManager } from '../utils/rateLimiter';
import { sanitizeInput, formatToPascalCase } from '../utils/validation';
import { executeWithServiceInit, executeBatchOperation } from '../utils/serviceDecorators';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';
import { 
  safeExecute, 
  createFailureResult, 
  createSuccessResult,
  ErrorMigrationHelpers 
} from '../utils/modernErrorHandling';
import { formatPhoneToE164, parseEmailDomain } from '../utils/contactHelpers';

/**
 * RefactoredContactService - Simplified contact management using modern schema
 * 
 * Schema Design:
 * - contacts: Basic info (first_name, last_name, display_name, notes, bio)
 * - contact_methods: Communication methods (email, phone, social, etc.)
 * - employments: Links contacts to companies with positions
 */
export class ContactService extends DatabaseTransactionMixin implements ContactServiceInterface {
  private initialized = false;
  private validationService: ContactValidationService;
  private methodService: ContactMethodService;
  private searchService: ContactSearchService;
  private tagService: ContactTagService;
  private exportService: ContactExportService;
  private intelligenceService: ContactIntelligenceService;
  private enhancementService: ContactEnhancementService;

  constructor(db: DatabaseService) {
    super(db);
    const dbCheck = ErrorMigrationHelpers.requireService(
      db,
      'DatabaseService',
      { service: 'ContactService', operation: 'constructor' }
    );
    if (typeof dbCheck === 'object' && 'error' in dbCheck) {
      throw new Error(dbCheck.error!);
    }

    // Initialize sub-services
    this.validationService = new ContactValidationService();
    this.methodService = new ContactMethodService(db);
    this.searchService = new ContactSearchService(db);
    this.tagService = new ContactTagService(db);
    this.exportService = new ContactExportService(db);
    this.intelligenceService = new ContactIntelligenceService(db);
    this.enhancementService = new ContactEnhancementService(db);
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
            { service: 'ContactService', operation: 'initialize' }
          );
          if (connectionCheck && 'error' in connectionCheck) {
            throw new Error(connectionCheck.error!);
          }
        }
        return testQuery;
      });

      this.initialized = true;
      logger.info('ContactService initialized successfully');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('ContactService initialization failed', { error: errorMessage });
      const initCheck = ErrorMigrationHelpers.validateCondition(
        false,
        `ContactService initialization failed: ${errorMessage}`,
        { service: 'ContactService', operation: 'initialize' }
      );
      if (initCheck && 'error' in initCheck) {
        throw new Error(initCheck.error!);
      }
    }
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  /**
   * Create a new contact with the modern schema approach
   */
    async create(data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    return withServiceErrorHandling(async () => {
      await this.ensureInitialized();

      // Apply rate limiting
      const rateLimitResult = rateLimiterManager.checkLimit('contact-creation', { userId: 'default' });
      if (!rateLimitResult.allowed) {
        rateLimiterManager.recordResult('contact-creation', { userId: 'default' }, false);
        const rateLimitCheck = ErrorMigrationHelpers.validateCondition(
          rateLimitResult.allowed,
          `Rate limit exceeded. Try again in ${rateLimitResult.retryAfter || 60} seconds.`,
          { service: 'ContactService', operation: 'create' }
        );
        if (rateLimitCheck && 'error' in rateLimitCheck) {
          throw new Error(rateLimitCheck.error!);
        }
      }

      // Basic validation
      if (!data.first_name || !data.last_name) {
        rateLimiterManager.recordResult('contact-creation', { userId: 'default' }, false);
        const nameValidation = ErrorMigrationHelpers.validateCondition(
          false,
          'First name and last name are required',
          { service: 'ContactService', operation: 'create' }
        );
        if (nameValidation && 'error' in nameValidation) {
          throw new Error(nameValidation.error!);
        }
      }

      // Sanitize and format core contact data
      const sanitizedData = {
        first_name: formatToPascalCase(sanitizeInput(data.first_name!)),
        last_name: formatToPascalCase(sanitizeInput(data.last_name!)),
        display_name: data.display_name || `${data.first_name!} ${data.last_name!}`,
        notes: data.notes ? sanitizeInput(data.notes) : null,
        bio: data.bio ? sanitizeInput(data.bio) : null
      };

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
            { service: 'ContactService', operation: 'create' }
          );
          if (createCheck && 'error' in createCheck) {
            throw new Error(createCheck.error!);
          }
        }

        logger.debug('Contact record created:', { contactId, changes: insertResult.changes });

        // Process contact methods (email, phone, etc.)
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
          { service: 'ContactService', operation: 'create' }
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
    }, createErrorContext('create contact', 'ContactService'));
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

  /**
   * Get contact by ID with contact methods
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

      // Get contact methods
      const methods = await this.db.dbAll(`
        SELECT * FROM contact_methods 
        WHERE contact_id = ? 
        ORDER BY is_primary DESC, created_at ASC
      `, [id]);

      // Convert contact methods to expected format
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

      // Attach methods to contact in both new and legacy formats
      const contactData = {
        ...contact,
        // Modern unified methods array for UI
        methods,
        contact_methods: methods,
        // Legacy format for backward compatibility
        email: emails.find(e => e.is_primary)?.email || emails[0]?.email || undefined,
        phone: phones.find(p => p.is_primary)?.phone || phones[0]?.phone || undefined,
        // Modern format for UI components (deprecated in favor of methods but kept for compatibility)
        emails: emails.length > 0 ? emails : undefined,
        phones: phones.length > 0 ? phones : undefined
      };

      return ServiceResultBuilder.success(contactData);
    } catch (error) {
      logger.error('Error getting contact by ID', { id, error });
      return ServiceResultBuilder.fromError(error, 'Failed to get contact by ID');
    }
  }

  /**
   * Get all contacts with basic info
   */
  async getAll(filters?: any): Promise<ServiceResult<Contact[]>> {
    try {
      await this.ensureInitialized();

      // Build dynamic query based on filters
      let query = `
        SELECT c.*, 
          (SELECT COUNT(*) FROM contact_methods cm WHERE cm.contact_id = c.id) as method_count
        FROM contacts c
      `;
      
      // Add ORDER BY clause based on filters
      if (filters?.sort || filters?.sortBy) {
        const sortField = (filters.sort === 'updated_at' || filters.sortBy === 'updated_at') ? 'c.updated_at' : 'c.last_name, c.first_name';
        const sortOrder = (filters.order === 'DESC' || filters.sortOrder === 'DESC') ? 'DESC' : 'ASC';
        query += ` ORDER BY ${sortField} ${sortOrder}`;
      } else {
        query += ` ORDER BY c.last_name, c.first_name`;
      }
      
      // Add LIMIT clause based on filters
      if (filters?.limit && typeof filters.limit === 'number') {
        query += ` LIMIT ${Math.max(1, Math.min(filters.limit, 100))}`;
      }
      
      // Add OFFSET clause based on filters  
      if (filters?.offset && typeof filters.offset === 'number') {
        query += ` OFFSET ${Math.max(0, filters.offset)}`;
      }

      const contacts = await this.db.dbAll(query);

      if (!contacts || contacts.length === 0) {
        return ServiceResultBuilder.success([]);
      }

      // PERFORMANCE OPTIMIZATION: Batch fetch all contact methods in single query
      const contactIds = contacts.map(c => c.id);
      const placeholders = contactIds.map(() => '?').join(',');
      
      const allMethods = await this.db.dbAll(`
        SELECT * FROM contact_methods 
        WHERE contact_id IN (${placeholders})
        ORDER BY contact_id, is_primary DESC, created_at ASC
      `, contactIds);

      // Group methods by contact_id for efficient lookup
      const methodsByContactId = allMethods.reduce((acc, method) => {
        if (!acc[method.contact_id]) {
          acc[method.contact_id] = [];
        }
        acc[method.contact_id].push(method);
        return acc;
      }, {} as Record<string, any[]>);

      // Populate contact methods efficiently
      const populatedContacts = contacts.map(contact => {
        const methods = methodsByContactId[contact.id] || [];
        
        // Convert contact methods to expected format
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

        return {
          ...contact,
          // Modern unified methods array for UI
          methods,
          // Legacy format for backward compatibility
          email: emails.find(e => e.is_primary)?.email || emails[0]?.email || undefined,
          phone: phones.find(p => p.is_primary)?.phone || phones[0]?.phone || undefined,
          // Modern format for UI components (deprecated in favor of methods but kept for compatibility)
          emails: emails.length > 0 ? emails : undefined,
          phones: phones.length > 0 ? phones : undefined
        };
      });

      return ServiceResultBuilder.success(populatedContacts);
    } catch (error) {
      logger.error('Error getting all contacts', { error });
      return ServiceResultBuilder.fromError(error, 'Failed to get contacts');
    }
  }

  /**
   * Get contacts by organization/company
   * This is a legacy method for backward compatibility
   */
  async getByOrganization(company: string): Promise<ServiceResult<Contact[]>> {
    try {
      await this.ensureInitialized();
      
      if (!company) {
        return ServiceResultBuilder.success([]);
      }

      // In the modern schema, company relationships are stored in the employments table
      // For backward compatibility, we'll search in contact notes or use employment data
      const contacts = await this.db.dbAll(`
        SELECT DISTINCT c.* 
        FROM contacts c
        LEFT JOIN employments e ON c.id = e.contact_id
        LEFT JOIN companies comp ON e.company_id = comp.id
        WHERE comp.name LIKE ? OR c.notes LIKE ?
        ORDER BY c.last_name, c.first_name
      `, [`%${company}%`, `%${company}%`]);

      if (!contacts || contacts.length === 0) {
        return ServiceResultBuilder.success([]);
      }

      // PERFORMANCE OPTIMIZATION: Batch fetch all contact methods in single query  
      const contactIds = contacts.map(c => c.id);
      const placeholders = contactIds.map(() => '?').join(',');
      
      const allMethods = await this.db.dbAll(`
        SELECT * FROM contact_methods 
        WHERE contact_id IN (${placeholders})
        ORDER BY contact_id, is_primary DESC, created_at ASC
      `, contactIds);

      // Group methods by contact_id for efficient lookup
      const methodsByContactId = allMethods.reduce((acc, method) => {
        if (!acc[method.contact_id]) {
          acc[method.contact_id] = [];
        }
        acc[method.contact_id].push(method);
        return acc;
      }, {} as Record<string, any[]>);

      // Populate contact methods efficiently
      const populatedContacts = contacts.map(contact => {
        const methods = methodsByContactId[contact.id] || [];
        
        return {
          ...contact,
          emails: methods.filter(m => m.method_type === 'email'),
          phones: methods.filter(m => m.method_type === 'phone')
        };
      });

      return ServiceResultBuilder.success(populatedContacts);
    } catch (error) {
      logger.error('Error getting contacts by organization', { error, company });
      return ServiceResultBuilder.fromError(error, 'Failed to get contacts by organization');
    }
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
        { service: 'ContactService', operation: 'update' }
      );
      if (typeof idValidation === 'object' && 'error' in idValidation) {
        throw new Error(idValidation.error!);
      }

      // Get existing contact
      const existingContactResult = await this.getById(id);
      const contactValidation = ErrorMigrationHelpers.validateCondition(
        existingContactResult.success && !!existingContactResult.data,
        'Contact not found',
        { service: 'ContactService', operation: 'update' }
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
        { service: 'ContactService', operation: 'update' }
      );
      if (updateCheck && 'error' in updateCheck) {
        throw new Error(updateCheck.error!);
      }

      logger.info('Contact updated successfully', { id });
      return result.data!;
    }, createErrorContext('update contact', 'ContactService', { id }));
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
        { service: 'ContactService', operation: 'delete' }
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
        { service: 'ContactService', operation: 'delete' }
      );
      if (deleteCheck && 'error' in deleteCheck) {
        throw new Error(deleteCheck.error!);
      }

      const deleted = result.data;
      if (deleted) {
        logger.info('Contact deleted successfully', { id });
      }

      return deleted;
    }, createErrorContext('delete contact', 'ContactService', { id }));
  }

  // Delegate AI operations to sub-services
  async findDuplicates(contactId?: string): Promise<any[]> {
    try {
      await this.ensureInitialized();
      const contactsResult = await this.getAll();
      const contacts = contactsResult.success ? contactsResult.data || [] : [];
      return await this.intelligenceService.findDuplicates(contactId, contacts);
    } catch (error) {
      logger.error('❌ Error in duplicate detection', { error });
      throw error;
    }
  }

  async mergeDuplicateContacts(duplicateId: string): Promise<any> {
    try {
      await this.ensureInitialized();
      const result = await this.intelligenceService.mergeDuplicate(duplicateId);
      
      if (result.success) {
        const mergedContactResult = await this.getById(result.data.primaryId);
        return {
          success: true,
          mergedContact: mergedContactResult.success ? mergedContactResult.data : null,
          deletedContactId: result.data.duplicateContactId
        };
      } else {
        const mergeCheck = ErrorMigrationHelpers.validateCondition(
          result.success,
          result.error || 'Failed to merge duplicates',
          { service: 'ContactService', operation: 'mergeDuplicates' }
        );
        if (mergeCheck && 'error' in mergeCheck) {
          throw new Error(mergeCheck.error!);
        }
      }
    } catch (error) {
      logger.error('❌ Error merging contacts', { error, duplicateId });
      throw error;
    }
  }

  async enhanceContact(contactId: string, options?: { aiService?: any; linkedInService?: any }): Promise<ServiceResult<any>> {
    try {
      await this.ensureInitialized();
      
      const contactResult = await this.getById(contactId);
      if (!contactResult.success || !contactResult.data) {
        return {
          success: false,
          error: 'Contact not found',
          code: 404
        };
      }

      // Delegate to enhancement service with update callback
      const result = await this.enhancementService.enhanceContact(contactResult.data, {
        ...options,
        updateContact: (id: string, data: Partial<Contact>) => this.update(id, data)
      });

      if (result.success) {
        const enhancedContactResult = await this.getById(contactId);
        return {
          success: true,
          data: {
            contact: enhancedContactResult.success ? enhancedContactResult.data : null,
            changes: result.data.changes,
            relationships: result.data.relationships,
            rawOutput: result.data.rawOutput
          }
        };
      }

      return result;
    } catch (error) {
      logger.error('❌ Error enhancing contact', { error, contactId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Enhancement failed'
      };
    }
  }

  async getEnhancementHistory(contactId: string): Promise<ServiceResult<any[]>> {
    return await this.enhancementService.getEnhancementHistory(contactId);
  }

  // Search delegation
  async search(query: string, filters?: ContactFilter): Promise<ServiceResult<Contact[]>> {
    try {
      await this.ensureInitialized();
      const results = await this.searchService.search(query);
      return ServiceResultBuilder.success(results);
    } catch (error) {
      logger.error('❌ Error searching contacts', { error, query });
      return ServiceResultBuilder.fromError(error, 'Failed to search contacts');
    }
  }

  // Legacy method support
  async createContact(data: any): Promise<Contact | null> {
    const result = await this.create(data);
    return result.success ? (result.data || null) : null;
  }

  async deleteContact(id: string): Promise<boolean> {
    const result = await this.delete(id);
    return result.success ? (result.data || false) : false;
  }

  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('ContactService shut down');
  }

  // Interface compliance methods - delegated to enhanced service when available
  async getByUser(userId: string): Promise<ServiceResult<Contact[]>> {
    try {
      await this.ensureInitialized();
      const allContactsResult = await this.getAll();
      if (!allContactsResult.success) {
        return ServiceResultBuilder.error(allContactsResult.error || 'Failed to get contacts');
      }
      // In a real implementation, filter by userId
      return ServiceResultBuilder.success(allContactsResult.data || []);
    } catch (error) {
      logger.error('Error getting contacts by user', { userId, error });
      return ServiceResultBuilder.fromError(error, 'Failed to get contacts by user');
    }
  }

  async getByOrg(orgId: string): Promise<ServiceResult<Contact[]>> {
    // PERFORMANCE OPTIMIZATION: Eliminated duplicate error handling pattern
    return executeWithServiceInit(
      this,
      'ContactService',
      'getByOrg',
      async () => {
        const allContactsResult = await this.getAll();
        if (!allContactsResult.success) {
          return ServiceResultBuilder.error(allContactsResult.error || 'Failed to get contacts');
        }
        // In a real implementation, filter by orgId
        return ServiceResultBuilder.success(allContactsResult.data || []);
      }
    );
  }

  async addTag(contactId: string, tagName: string): Promise<ServiceResult<boolean>> {
    // PERFORMANCE OPTIMIZATION: Eliminated duplicate error handling pattern
    return executeWithServiceInit(
      this,
      'ContactService',
      'addTag',
      async () => this.tagService.addTag(contactId, tagName)
    );
  }

  async removeTag(contactId: string, tagName: string): Promise<ServiceResult<boolean>> {
    // PERFORMANCE OPTIMIZATION: Eliminated duplicate error handling pattern  
    return executeWithServiceInit(
      this,
      'ContactService', 
      'removeTag',
      async () => this.tagService.removeTag(contactId, tagName)
    );
  }

  async getTags(contactId: string): Promise<ServiceResult<string[]>> {
    try {
      await this.ensureInitialized();
      const tags = await this.tagService.getContactTags(contactId);
      return ServiceResultBuilder.success(tags);
    } catch (error) {
      logger.error('Error getting tags', { contactId, error });
      return ServiceResultBuilder.fromError(error, 'Failed to get tags');
    }
  }

  async updateTags(contactId: string, tags: string[]): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();
      return await this.tagService.updateTags(contactId, tags);
    } catch (error) {
      logger.error('Error updating tags', { contactId, tags, error });
      return ServiceResultBuilder.fromError(error, 'Failed to update tags');
    }
  }

  async getContactTags(contactId: string): Promise<ServiceResult<string[]>> {
    try {
      await this.ensureInitialized();
      const tags = await this.tagService.getContactTags(contactId);
      return ServiceResultBuilder.success(tags);
    } catch (error) {
      logger.error('Error getting contact tags', { contactId, error });
      return ServiceResultBuilder.fromError(error, 'Failed to get contact tags');
    }
  }

  async updateLastContacted(contactId: string, date?: string): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();
      
      const contactExists = await this.getById(contactId);
      if (!contactExists.success || !contactExists.data) {
        return ServiceResultBuilder.error('Contact not found');
      }

      const updateDate = date || new Date().toISOString();
      const result = await this.withTransaction(async (db) => {
        await db.dbRun(`
          UPDATE contacts SET last_contacted_at = ?, updated_at = ? WHERE id = ?
        `, [updateDate, new Date().toISOString(), contactId]);
        return true;
      });

      if (result.success) {
        logger.info('Updated last contacted date', { contactId, date: updateDate });
        return ServiceResultBuilder.success(result.data || true);
      }
      
      return ServiceResultBuilder.error(result.error || 'Failed to update last contacted date');
    } catch (error) {
      logger.error('Error updating last contacted', { contactId, date, error });
      return ServiceResultBuilder.fromError(error, 'Failed to update last contacted date');
    }
  }

  async exportContacts(filePath: string, format: string): Promise<ServiceResult<void>> {
    try {
      await this.ensureInitialized();
      await this.exportService.exportContacts(filePath, format);
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Error exporting contacts', { filePath, format, error });
      return ServiceResultBuilder.fromError(error, 'Failed to export contacts');
    }
  }

  async exportContactDetails(contactId: string, filePath: string, format: string): Promise<ServiceResult<void>> {
    try {
      await this.ensureInitialized();
      await this.exportService.exportContactDetails(contactId, filePath, format);
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Error exporting contact details', { contactId, filePath, format, error });
      return ServiceResultBuilder.fromError(error, 'Failed to export contact details');
    }
  }

  async addContactMethod(contactId: string, method: any): Promise<ServiceResult<string>> {
    return await this.methodService.addContactMethod(contactId, method, true);
  }

  async getContactMethods(contactId: string, methodType?: string): Promise<ServiceResult<any[]>> {
    return await this.methodService.getContactMethods(contactId);
  }

  async updateContactMethod(methodId: string, updates: any): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();
      return await this.methodService.updateContactMethod(methodId, updates);
    } catch (error) {
      logger.error('Error updating contact method', { methodId, updates, error });
      return ServiceResultBuilder.fromError(error, 'Failed to update contact method');
    }
  }

  async removeContactMethod(methodId: string): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();
      return await this.methodService.removeContactMethod(methodId);
    } catch (error) {
      logger.error('Error removing contact method', { methodId, error });
      return ServiceResultBuilder.fromError(error, 'Failed to remove contact method');
    }
  }

  async searchContacts(query: string): Promise<ServiceResult<Contact[]>> {
    return await this.search(query);
  }

  async bulkUpdate(updates: any[]): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();
      
      if (!updates || !Array.isArray(updates) || updates.length === 0) {
        return ServiceResultBuilder.error('No updates provided');
      }

      // PERFORMANCE OPTIMIZATION: Use transaction for bulk updates instead of individual calls
      await this.db.beginTransaction();
      
      try {
        const failed: string[] = [];
        
        for (const update of updates) {
          if (!update.id) {
            failed.push('Missing contact ID');
            continue;
          }

          // Build dynamic UPDATE query based on provided fields
          const updatableFields = ['first_name', 'last_name', 'notes', 'linkedin_url', 'updated_at'];
          const fieldsToUpdate = Object.keys(update).filter(key => 
            key !== 'id' && updatableFields.includes(key)
          );
          
          if (fieldsToUpdate.length === 0) {
            continue; // Skip if no valid fields to update
          }

          const setClause = fieldsToUpdate.map(field => `${field} = ?`).join(', ');
          const values = fieldsToUpdate.map(field => update[field]);
          values.push(update.id); // Add ID for WHERE clause

          try {
            await this.db.dbRun(
              `UPDATE contacts SET ${setClause}, updated_at = datetime('now') WHERE id = ?`,
              values
            );
          } catch (err) {
            failed.push(`Failed to update contact ${update.id}: ${err}`);
            logger.error('Individual update failed in bulk operation', { contactId: update.id, error: err });
          }
        }

        if (failed.length > 0) {
          await this.db.rollbackTransaction();
          logger.warn(`Bulk update failed: ${failed.length}/${updates.length} failed`);
          return ServiceResultBuilder.error(`${failed.length} updates failed: ${failed.slice(0, 3).join(', ')}`);
        }

        await this.db.commitTransaction();
      } catch (error) {
        await this.db.rollbackTransaction();
        throw error;
      }

      logger.info(`Bulk update completed successfully: ${updates.length} contacts updated`);
      return ServiceResultBuilder.success(true);
    } catch (error) {
      logger.error('Error in bulk update', { error });
      return ServiceResultBuilder.fromError(error, 'Bulk update failed');
    }
  }

  async validateContact(data: any): Promise<ServiceResult<boolean>> {
    try {
      const validation = await this.validationService.validateCoreContactData(data);
      if (validation.isValid) {
        return ServiceResultBuilder.success(true);
      } else {
        return ServiceResultBuilder.error(validation.error || 'Validation failed');
      }
    } catch (error) {
      logger.error('Error validating contact', { error });
      return ServiceResultBuilder.fromError(error, 'Contact validation failed');
    }
  }

  // Missing compatibility methods from interface
  async getContactById(id: string): Promise<Contact | null> {
    const result = await this.getById(id);
    return result.success ? result.data || null : null;
  }

  async getContacts(filters?: ContactFilter): Promise<ServiceResult<{ success: boolean; contacts: Contact[] }>> {
    try {
      const contactsResult = await this.getAll(filters);
      if (!contactsResult.success) {
        return ServiceResultBuilder.success({ success: false, contacts: [] });
      }
      return ServiceResultBuilder.success({ success: true, contacts: contactsResult.data || [] });
    } catch (error) {
      logger.error('Error getting contacts', { error });
      return ServiceResultBuilder.success({ success: false, contacts: [] });
    }
  }

  async getContactsByUser(userId: string): Promise<ServiceResult<Contact[]>> {
    return await this.getByUser(userId);
  }

  async getContactsByOrg(orgId: string): Promise<ServiceResult<Contact[]>> {
    return await this.getByOrg(orgId);
  }

  async updateContact(id: string, data: Partial<Contact>): Promise<Contact | null> {
    const result = await this.update(id, data);
    return result.success ? (result.data || null) : null;
  }
}

export default ContactService;