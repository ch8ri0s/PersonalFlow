import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';
import { Contact } from '../types/database';
import { ServiceResult, ContactFilter, ContactService as ContactServiceInterface } from '../types/services';
import { DatabaseService } from '../types/services';
import { DatabaseTransactionMixin } from './DatabaseTransactionMixin';
import { sanitizeContactForLog, sanitizeSearchQueryForLog } from '../utils/piiSanitizer';
import { ContactValidationService } from './contact/ContactValidationService';
import { ContactMethodService } from './contact/ContactMethodService';
import { ContactSearchService } from './contact/ContactSearchService';
import { ContactTagService } from './contact/ContactTagService';
import { ContactExportService } from './contact/ContactExportService';
import { ContactIntelligenceService } from './contact/ContactIntelligenceService';
import { ContactEnhancementService } from './contact/ContactEnhancementService';
import { withServiceErrorHandling, withDatabaseErrorHandling, createErrorContext } from '../utils/errorHandling';
import { rateLimiterManager } from '../utils/rateLimiter';
import { sanitizeInput, validateEmail, validatePhone, validateURL, validateTextField, formatToPascalCase } from '../utils/validation';
import { DatabaseEncryptionService } from './database/security/DatabaseEncryptionService';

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
  private intelligenceService: ContactIntelligenceService;
  private enhancementService: ContactEnhancementService;
  private encryptionService: DatabaseEncryptionService;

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
    this.intelligenceService = new ContactIntelligenceService(db);
    this.enhancementService = new ContactEnhancementService(db);
    this.encryptionService = new DatabaseEncryptionService();
  }

  /**
   * Initialize the contact service
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    const result = await withServiceErrorHandling(
      async () => {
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

        // Initialize encryption service
        await this.encryptionService.initialize();

        // Initialize rate limiters for contact operations
        rateLimiterManager.initializePredefinedLimiters();

        this.initialized = true;
        logger.info('ContactService initialized successfully');
        return true;
      },
      createErrorContext('initialize ContactService', 'ContactService')
    );

    if (!result.success) {
      throw new Error(result.error || 'Failed to initialize ContactService');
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
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Apply rate limiting for contact creation
        const rateLimitResult = rateLimiterManager.checkLimit('contact-creation', { userId: 'default' });
        if (!rateLimitResult.allowed) {
          rateLimiterManager.recordResult('contact-creation', { userId: 'default' }, false);
          throw new Error(`Rate limit exceeded. Try again in ${rateLimitResult.retryAfter || 60} seconds.`);
        }

        // Validate and sanitize input data
        if (!data.first_name || !data.last_name) {
          rateLimiterManager.recordResult('contact-creation', { userId: 'default' }, false);
          throw new Error('First name and last name are required');
        }

        // Input validation and sanitization
        const sanitizedData: any = {};
        
        // Sanitize text fields
        sanitizedData.first_name = sanitizeInput(data.first_name);
        sanitizedData.last_name = sanitizeInput(data.last_name);
        
        if (data.email) {
          if (!validateEmail(data.email)) {
            rateLimiterManager.recordResult('contact-creation', { userId: 'default' }, false);
            throw new Error('Invalid email format');
          }
          sanitizedData.email = data.email.trim();
        }

        if (data.phone) {
          const phoneValidation = validatePhone(data.phone);
          if (!phoneValidation.isValid) {
            rateLimiterManager.recordResult('contact-creation', { userId: 'default' }, false);
            throw new Error('Invalid phone format');
          }
          sanitizedData.phone = phoneValidation.sanitizedValue;
        }

        if (data.linkedin_url) {
          const linkedinValidation = validateURL(data.linkedin_url, 'LinkedIn URL');
          if (!linkedinValidation.isValid) {
            rateLimiterManager.recordResult('contact-creation', { userId: 'default' }, false);
            throw new Error('Invalid or dangerous URL');
          }
          sanitizedData.linkedin_url = linkedinValidation.sanitizedValue;
        }

        if (data.website) {
          const websiteValidation = validateURL(data.website, 'Website URL');
          if (!websiteValidation.isValid) {
            rateLimiterManager.recordResult('contact-creation', { userId: 'default' }, false);
            throw new Error('Invalid or dangerous URL');
          }
          sanitizedData.website = websiteValidation.sanitizedValue;
        }

        if (data.notes) {
          sanitizedData.notes = sanitizeInput(data.notes);
        }

        // Format names to Pascal case
        sanitizedData.first_name = formatToPascalCase(sanitizedData.first_name || '');
        sanitizedData.last_name = formatToPascalCase(sanitizedData.last_name || '');

        // Create in transaction with encryption
        const result = await this.withTransaction(async (db) => {
          const contactId = uuidv4();
          
          // Encrypt sensitive fields
          const encryptedEmail = sanitizedData.email ? 
            `encrypted:${await this.encryptionService.encrypt(sanitizedData.email)}` : 
            null;
          const encryptedPhone = sanitizedData.phone ? 
            `encrypted:${await this.encryptionService.encrypt(sanitizedData.phone)}` : 
            null;
          const encryptedNotes = sanitizedData.notes ? 
            `encrypted:${await this.encryptionService.encrypt(sanitizedData.notes)}` : 
            null;

          // Insert contact with encrypted sensitive fields
          const insertResult = await db.dbRun(`
            INSERT INTO contacts (
              id, first_name, last_name, display_name, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
          `, [
            contactId,
            sanitizedData.first_name,
            sanitizedData.last_name,
            `${sanitizedData.first_name} ${sanitizedData.last_name}`,
            encryptedNotes,
            new Date().toISOString(),
            new Date().toISOString()
          ]);

          if (!insertResult || insertResult.changes === 0) {
            throw new Error('Failed to insert contact into database');
          }

          // Add email as contact method if provided (only if not in emails array)
          if (email && (!emails || !emails.some((e: any) => e.email === email))) {
            const result = await this.methodService.addContactMethod(contactId, {
              method_type: 'email',
              value: email,
              subtype: 'work',
              is_primary: true
            }, true); // Skip transaction since we're already in one
            if (!result.success) {
              logger.warn('Failed to add primary email method', { contactId, email, error: result.error });
            }
          }

          // Add phone as contact method if provided (only if not in phones array)
          if (phone && (!phones || !phones.some((p: any) => p.phone === phone))) {
            const result = await this.methodService.addContactMethod(contactId, {
              method_type: 'phone',
              value: phone,
              subtype: 'work',
              is_primary: true
            }, true); // Skip transaction since we're already in one
            if (!result.success) {
              logger.warn('Failed to add primary phone method', { contactId, phone, error: result.error });
            }
          }

          // Add LinkedIn URL as contact method if provided
          if (linkedin_url) {
            const result = await this.methodService.addContactMethod(contactId, {
              method_type: 'social',
              value: linkedin_url,
              subtype: 'linkedin',
              is_primary: false
            }, true); // Skip transaction since we're already in one
            if (!result.success) {
              logger.warn('Failed to add LinkedIn method', { contactId, linkedin_url, error: result.error });
            }
          }

          // Add website as contact method if provided
          if (website) {
            const result = await this.methodService.addContactMethod(contactId, {
              method_type: 'website',
              value: website,
              subtype: 'company',
              is_primary: false
            }, true); // Skip transaction since we're already in one
            if (!result.success) {
              logger.warn('Failed to add website method', { contactId, website, error: result.error });
            }
          }

          // Handle company relation (TODO: implement with CompanyService)
          if (company) {
            logger.info('Company relation needs to be created', { contactId, company });
            // This will be handled by employment/company relationships in the future
          }

          // Handle job title (TODO: implement with PositionService/EmploymentService)
          if (job_title) {
            logger.info('Job title needs to be stored in employment record', { contactId, job_title });
            // This will be handled by employment records in the future
          }

          // Handle additional emails
          if (emails && emails.length > 0) {
            for (const emailEntry of emails) {
              const emailValue = emailEntry.value || emailEntry.email; // Support both formats
              if (emailValue) {
                const result = await this.methodService.addContactMethod(contactId, {
                  method_type: 'email',
                  value: emailValue,
                  subtype: emailEntry.label || 'work',
                  is_primary: emailEntry.isPrimary || emailEntry.is_primary || false
                }, true); // Skip transaction since we're already in one
                if (!result.success) {
                  logger.warn('Failed to add email method', { contactId, email: emailValue, error: result.error });
                }
              }
            }
          }

          // Handle additional phones
          if (phones && phones.length > 0) {
            for (const phoneEntry of phones) {
              const phoneValue = phoneEntry.value || phoneEntry.phone; // Support both formats
              if (phoneValue) {
                const result = await this.methodService.addContactMethod(contactId, {
                  method_type: 'phone',
                  value: phoneValue,
                  subtype: phoneEntry.label || 'work',
                  is_primary: phoneEntry.isPrimary || phoneEntry.is_primary || false
                }, true); // Skip transaction since we're already in one
                if (!result.success) {
                  logger.warn('Failed to add phone method', { contactId, phone: phoneValue, error: result.error });
                }
              }
            }
          }

          // Handle tags
          if (tags && tags.length > 0) {
            const result = await this.tagService.updateTags(contactId, tags);
            if (!result.success) {
              logger.warn('Failed to update tags during creation', { contactId, error: result.error });
            }
          }

          return contactId;
        });

        if (!result.success || !result.data) {
          throw new Error('Failed to create contact');
        }

        // Fetch the created contact outside transaction
        const createdContact = await this.getById(result.data);
        if (!createdContact) {
          throw new Error('Failed to retrieve created contact');
        }

        logger.info('Contact created successfully', {
          contact: sanitizeContactForLog(createdContact)
        });

        return createdContact;
      },
      createErrorContext('create contact', 'ContactService', { dataFields: Object.keys(data) })
    );
  }

  /**
   * Get contact by ID
   */
  async getById(id: string): Promise<Contact | null> {
    const result = await withServiceErrorHandling(
      async () => {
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
      },
      createErrorContext('get contact by ID', 'ContactService', { contactId: id }),
      null // fallback value
    );

    return result.success && result.data ? result.data : null;
  }

  /**
   * Update a contact
   */
  async update(id: string, data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    return withServiceErrorHandling(async () => {
      await this.ensureInitialized();

      // Check if contact exists
      const existing = await this.getById(id);
      if (!existing) {
        throw new Error('Contact not found');
      }

      // Validate update data
      const validation = this.validationService.validateContactForUpdate(data);
      if (!validation.isValid) {
        throw new Error(validation.errors.join(', '));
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
            const result = await this.methodService.updateContactMethod(emails[0].id, { value: data.email });
            if (!result.success) {
              logger.warn('Failed to update email method', { contactId: id, error: result.error });
            }
          } else {
            const result = await this.methodService.addContactMethod(id, {
              method_type: 'email',
              value: data.email,
              is_primary: true
            }, true); // Skip transaction since we're already in one
            if (!result.success) {
              logger.warn('Failed to add email method', { contactId: id, error: result.error });
            }
          }
        }

        // Handle phone update
        if (data.phone !== undefined) {
          const phones = await this.methodService.getPhones(id);
          if (phones.length > 0) {
            const result = await this.methodService.updateContactMethod(phones[0].id, { value: data.phone });
            if (!result.success) {
              logger.warn('Failed to update phone method', { contactId: id, error: result.error });
            }
          } else {
            const result = await this.methodService.addContactMethod(id, {
              method_type: 'phone',
              value: data.phone,
              is_primary: true
            }, true); // Skip transaction since we're already in one
            if (!result.success) {
              logger.warn('Failed to add phone method', { contactId: id, error: result.error });
            }
          }
        }

        // Handle company update
        if (data.company !== undefined) {
          await this.updateCompanyRelation(id, data.company);
        }

        // Handle tags update
        if (data.tags !== undefined && Array.isArray(data.tags)) {
          const result = await this.tagService.updateTags(id, data.tags);
          if (!result.success) {
            logger.warn('Failed to update tags', { contactId: id, error: result.error });
          }
        }

        // Return the updated contact ID to fetch outside transaction
        return id;
      });

      if (!result.success || !result.data) {
        throw new Error('Failed to update contact');
      }

      // Fetch the updated contact outside transaction
      const updatedContact = await this.getById(result.data);
      if (!updatedContact) {
        throw new Error('Failed to retrieve updated contact');
      }

      logger.info('Contact updated successfully', {
        contact: sanitizeContactForLog(updatedContact)
      });

      return updatedContact;
    }, createErrorContext('update contact', 'ContactService', { contactId: id, updateFields: Object.keys(data) }));
  }

  /**
   * Delete a contact
   */
  async delete(id: string): Promise<ServiceResult<boolean>> {
    return withServiceErrorHandling(async () => {
      await this.ensureInitialized();

      const result = await this.withTransaction(async (db) => {
        // Delete contact (cascade will handle related data)
        const deleteResult = await db.dbRun(
          'DELETE FROM contacts WHERE id = ?',
          [id]
        );

        return deleteResult.changes > 0;
      });

      const deleted = result.success ? result.data : false;
      if (deleted) {
        logger.info('Contact deleted successfully', { id });
      }

      return deleted;
    }, createErrorContext('delete contact', 'ContactService', { contactId: id }));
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
  async addContactMethod(contactId: string, method: any): Promise<ServiceResult<string>> {
    try {
      await this.ensureInitialized();
      return await this.methodService.addContactMethod(contactId, method);
    } catch (error) {
      logger.error('❌ Error adding contact method', { error, contactId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to add contact method'
      };
    }
  }

  async getContactMethods(contactId: string, methodType?: string): Promise<ServiceResult<any[]>> {
    try {
      await this.ensureInitialized();
      return await this.methodService.getContactMethods(contactId, methodType);
    } catch (error) {
      logger.error('❌ Error getting contact methods', { error, contactId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get contact methods'
      };
    }
  }

  async updateContactMethod(methodId: string, updates: any): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();
      return await this.methodService.updateContactMethod(methodId, updates);
    } catch (error) {
      logger.error('❌ Error updating contact method', { error, methodId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to update contact method'
      };
    }
  }

  async removeContactMethod(methodId: string): Promise<ServiceResult<boolean>> {
    try {
      await this.ensureInitialized();
      return await this.methodService.removeContactMethod(methodId);
    } catch (error) {
      logger.error('❌ Error removing contact method', { error, methodId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to remove contact method'
      };
    }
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

  // =============================================================================
  // CONTACT INTELLIGENCE METHODS (from ContactIntelligenceService)
  // =============================================================================

  /**
   * Find duplicate contacts using fuzzy matching algorithms
   */
  async findDuplicates(contactId?: string): Promise<any[]> {
    try {
      await this.ensureInitialized();
      const contacts = await this.getAll();
      return await this.intelligenceService.findDuplicates(contactId, contacts);
    } catch (error) {
      logger.error('❌ Error in duplicate detection', { error });
      throw error;
    }
  }






  /**
   * Merge duplicate contacts
   */
  async mergeDuplicateContacts(duplicateId: string, customMerge?: any): Promise<any> {
    try {
      await this.ensureInitialized();
      const result = await this.intelligenceService.mergeDuplicate(duplicateId);
      
      if (result.success) {
        return {
          success: true,
          mergedContact: await this.getById(result.data.primaryId),
          deletedContactId: result.data.duplicateContactId
        };
      } else {
        throw new Error(result.error || 'Failed to merge duplicates');
      }
    } catch (error) {
      logger.error('❌ Error merging contacts', { error, duplicateId });
      throw error;
    }
  }

  /**
   * Get merge preview for duplicate contacts
   */
  async getMergePreview(duplicateId: string): Promise<any> {
    try {
      await this.ensureInitialized();
      
      // Extract IDs from duplicate ID
      const match = duplicateId.match(/^dup-(.+)$/);
      if (!match) {
        throw new Error(`Invalid duplicate ID format: ${duplicateId}`);
      }
      
      const pairId = match[1];
      const contactIds = pairId.split('___');
      
      if (contactIds.length !== 2) {
        throw new Error(`Invalid duplicate ID format: ${duplicateId}`);
      }
      
      const [primaryId, secondaryId] = contactIds;
      
      const primaryContact = await this.getById(primaryId);
      const secondaryContact = await this.getById(secondaryId);

      if (!primaryContact || !secondaryContact) {
        throw new Error('One or both contacts not found');
      }

      // Get duplicates to find the merge preview
      const duplicates = await this.intelligenceService.findDuplicates(primaryId, [primaryContact, secondaryContact]);
      const duplicate = duplicates.find(d => d.id === duplicateId);
      
      if (!duplicate) {
        throw new Error('Could not generate merge preview');
      }

      return {
        success: true,
        preview: duplicate.mergePreview
      };
    } catch (error) {
      logger.error('❌ Error generating merge preview', { error, duplicateId });
      throw error;
    }
  }

  // =============================================================================
  // CONTACT ENHANCEMENT METHODS (from ContactEnhancementService)
  // =============================================================================

  /**
   * Enhance contact with AI and LinkedIn data
   */
  async enhanceContact(contactId: string, options?: { aiService?: any; linkedInService?: any }): Promise<ServiceResult<any>> {
    try {
      await this.ensureInitialized();
      
      const contact = await this.getById(contactId);
      if (!contact) {
        return {
          success: false,
          error: 'Contact not found',
          code: 404
        };
      }

      // Delegate to enhancement service with update callback
      const result = await this.enhancementService.enhanceContact(contact, {
        ...options,
        updateContact: (id: string, data: Partial<Contact>) => this.update(id, data)
      });

      if (result.success) {
        const enhancedContact = await this.getById(contactId);
        return {
          success: true,
          data: {
            contact: enhancedContact,
            changes: result.data.changes,
            relationships: result.data.relationships,
            rawOutput: result.data.rawOutput
          }
        };
      } else {
        return {
          success: false,
          error: result.error || 'Enhancement failed',
          code: 500
        };
      }
    } catch (error) {
      logger.error('❌ Error enhancing contact', { error, contactId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Enhancement failed',
        code: 500
      };
    }
  }



  /**
   * Get enhancement history for a contact
   */
  async getEnhancementHistory(contactId: string): Promise<ServiceResult<any[]>> {
    try {
      await this.ensureInitialized();
      return await this.enhancementService.getEnhancementHistory(contactId);
    } catch (error) {
      logger.error('❌ Error fetching enhancement history', { error, contactId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to fetch enhancement history'
      };
    }
  }

}

export default ContactService;