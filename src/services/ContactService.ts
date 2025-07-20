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
import { withServiceErrorHandling, withDatabaseErrorHandling, createErrorContext } from '../utils/errorHandling';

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

        // Validate contact data
        const validation = this.validationService.validateContactForCreation(data);
        if (!validation.isValid) {
          throw new Error(validation.errors.join(', '));
        }

        const now = Date.now();
        const validatedData = validation.sanitizedValue;

        // Create in transaction  
        const result = await this.withTransaction(async (db) => {
          const contactId = uuidv4();
          
          const { 
            first_name, 
            last_name, 
            email, 
            phone, 
            company, 
            job_title, 
            notes, 
            tags,
            emails,
            phones,
            website,
            linkedin_url,
            twitter_url,
            custom_fields
          } = validatedData;

          // Insert contact
          const stmt = db.prepare(`
            INSERT INTO contacts (
              id, first_name, last_name, email, phone, company, 
              job_title, notes, website, linkedin_url, twitter_url, custom_fields, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);
          
          stmt.run(
            contactId,
            first_name,
            last_name,
            email,
            phone,
            company,
            job_title,
            notes,
            website,
            linkedin_url,
            twitter_url,
            custom_fields ? JSON.stringify(custom_fields) : null,
            now,
            now
          );

          // Handle additional emails
          if (emails && emails.length > 0) {
            for (const email of emails) {
              const result = await this.methodService.addContactMethod(contactId, {
                method_type: 'email',
                value: email.email,
                subtype: email.label,
                is_primary: email.is_primary || false
              });
              if (!result.success) {
                logger.warn('Failed to add email method', { contactId, email: email.email, error: result.error });
              }
            }
          }

          // Handle additional phones
          if (phones && phones.length > 0) {
            for (const phone of phones) {
              const result = await this.methodService.addContactMethod(contactId, {
                method_type: 'phone',
                value: phone.phone,
                subtype: phone.label,
                is_primary: phone.is_primary || false
              });
              if (!result.success) {
                logger.warn('Failed to add phone method', { contactId, phone: phone.phone, error: result.error });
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
            });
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
            });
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

  // =============================================================================
  // CONTACT INTELLIGENCE METHODS (from ContactIntelligenceService)
  // =============================================================================

  /**
   * Find duplicate contacts using fuzzy matching algorithms
   */
  async findDuplicates(contactId?: string): Promise<any[]> {
    const startTime = Date.now();
    try {
      logger.info('🔍 Starting duplicate detection process', { 
        contactId, 
        mode: contactId ? 'specific-contact' : 'full-scan',
        timestamp: new Date().toISOString()
      });

      const contacts = await this.getAll();
      
      if (!contacts || !Array.isArray(contacts)) {
        logger.error('❌ Failed to fetch contacts for duplicate analysis');
        throw new Error('Failed to fetch contacts for duplicate analysis');
      }

      const duplicates: any[] = [];
      
      logger.info('📊 Contact data retrieved for analysis', { 
        totalContacts: contacts.length,
        hasContactId: !!contactId
      });

      if (contactId) {
        const targetContact = contacts.find(c => c.id === contactId);
        if (!targetContact) {
          logger.warn('⚠️ Target contact not found for duplicate detection', { contactId });
          return [];
        }
        
        const contactDuplicates = this.findDuplicatesForContact(targetContact, contacts);
        duplicates.push(...contactDuplicates);
      } else {
        // Find duplicates for all contacts
        const processedPairs = new Set<string>();
        
        for (let i = 0; i < contacts.length; i++) {
          for (let j = i + 1; j < contacts.length; j++) {
            const contact1 = contacts[i];
            const contact2 = contacts[j];
            
            const pairId = [contact1.id, contact2.id].sort().join('___');
            if (processedPairs.has(pairId)) continue;
            processedPairs.add(pairId);

            const similarity = this.calculateContactSimilarity(contact1, contact2);
            
            if (similarity.confidence >= 60) {
              const duplicate = {
                id: `dup-${contact1.id}___${contact2.id}`,
                name: contact1.first_name + ' ' + contact1.last_name,
                email: contact1.email || 'No email',
                company: contact1.company || '',
                confidence: similarity.confidence,
                conflictFields: similarity.conflicts,
                mergePreview: {
                  primaryContact: contact1,
                  duplicateContact: contact2,
                  suggestedMerge: this.generateMergeSuggestion(contact1, contact2, similarity)
                }
              };
              duplicates.push(duplicate);
            }
          }
        }
      }

      const endTime = Date.now();
      logger.info('✅ Duplicate detection completed', {
        duplicatesFound: duplicates.length,
        executionTimeMs: endTime - startTime
      });

      return duplicates;
    } catch (error) {
      logger.error('❌ Error in duplicate detection', { error });
      throw error;
    }
  }

  /**
   * Find duplicates for a specific contact
   */
  private findDuplicatesForContact(targetContact: Contact, allContacts: Contact[]): any[] {
    const duplicates: any[] = [];
    
    for (const contact of allContacts) {
      if (contact.id === targetContact.id) continue;
      
      const similarity = this.calculateContactSimilarity(targetContact, contact);
      
      if (similarity.confidence >= 60) {
        const duplicate = {
          id: `dup-${targetContact.id}___${contact.id}`,
          name: targetContact.first_name + ' ' + targetContact.last_name,
          email: targetContact.email || 'No email',
          company: targetContact.company || '',
          confidence: similarity.confidence,
          conflictFields: similarity.conflicts,
          mergePreview: {
            primaryContact: targetContact,
            duplicateContact: contact,
            suggestedMerge: this.generateMergeSuggestion(targetContact, contact, similarity)
          }
        };
        duplicates.push(duplicate);
      }
    }

    return duplicates;
  }

  /**
   * Calculate similarity between two contacts
   */
  private calculateContactSimilarity(contact1: Contact, contact2: Contact): { confidence: number; conflicts: string[] } {
    const scores: { [key: string]: number } = {};
    const conflicts: string[] = [];

    // First name similarity (25% weight)
    const firstName1 = (contact1.first_name || '').toLowerCase().trim();
    const firstName2 = (contact2.first_name || '').toLowerCase().trim();
    if (firstName1 && firstName2) {
      scores.firstName = this.calculateStringSimilarity(firstName1, firstName2) * 0.25;
    } else {
      scores.firstName = 0;
      if (firstName1 !== firstName2) conflicts.push('first_name');
    }

    // Last name similarity (25% weight)
    const lastName1 = (contact1.last_name || '').toLowerCase().trim();
    const lastName2 = (contact2.last_name || '').toLowerCase().trim();
    if (lastName1 && lastName2) {
      scores.lastName = this.calculateStringSimilarity(lastName1, lastName2) * 0.25;
    } else {
      scores.lastName = 0;
      if (lastName1 !== lastName2) conflicts.push('last_name');
    }

    // Email similarity (30% weight)
    const email1 = (contact1.email || '').toLowerCase().trim();
    const email2 = (contact2.email || '').toLowerCase().trim();
    if (email1 && email2) {
      scores.email = email1 === email2 ? 30 : 0;
    } else {
      scores.email = 0;
      if (email1 !== email2) conflicts.push('email');
    }

    // Phone similarity (15% weight)
    const phone1 = this.normalizePhone(contact1.phone || '');
    const phone2 = this.normalizePhone(contact2.phone || '');
    if (phone1 && phone2) {
      scores.phone = phone1 === phone2 ? 15 : 0;
    } else {
      scores.phone = 0;
      if (phone1 !== phone2) conflicts.push('phone');
    }

    // Company similarity (5% weight)
    const company1 = (contact1.company || '').toLowerCase().trim();
    const company2 = (contact2.company || '').toLowerCase().trim();
    if (company1 && company2) {
      scores.company = this.calculateStringSimilarity(company1, company2) * 0.05;
    } else {
      scores.company = 0;
      if (company1 !== company2) conflicts.push('company');
    }

    const totalConfidence = Object.values(scores).reduce((sum, score) => sum + score, 0);

    return {
      confidence: Math.round(totalConfidence * 100) / 100,
      conflicts
    };
  }

  /**
   * Calculate string similarity using Levenshtein distance
   */
  private calculateStringSimilarity(str1: string, str2: string): number {
    if (str1 === str2) return 1;
    if (str1.length === 0 || str2.length === 0) return 0;

    const matrix = Array(str2.length + 1).fill(null).map(() => Array(str1.length + 1).fill(null));

    for (let i = 0; i <= str1.length; i++) matrix[0][i] = i;
    for (let j = 0; j <= str2.length; j++) matrix[j][0] = j;

    for (let j = 1; j <= str2.length; j++) {
      for (let i = 1; i <= str1.length; i++) {
        const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
        matrix[j][i] = Math.min(
          matrix[j][i - 1] + 1,
          matrix[j - 1][i] + 1,
          matrix[j - 1][i - 1] + cost
        );
      }
    }

    const maxLength = Math.max(str1.length, str2.length);
    return (maxLength - matrix[str2.length][str1.length]) / maxLength;
  }

  /**
   * Normalize phone number for comparison
   */
  private normalizePhone(phone: string): string {
    if (!phone) return '';
    return phone.replace(/[\s\-()+ ]/g, '').replace(/^1/, '');
  }

  /**
   * Generate merge suggestion for two contacts
   */
  private generateMergeSuggestion(contact1: Contact, contact2: Contact, similarity: any): any {
    return {
      primary: contact1,
      secondary: contact2,
      suggestedValues: {
        first_name: contact1.first_name || contact2.first_name,
        last_name: contact1.last_name || contact2.last_name,
        email: contact1.email || contact2.email,
        phone: contact1.phone || contact2.phone,
        company: contact1.company || contact2.company,
        job_title: contact1.job_title || contact2.job_title,
        notes: [contact1.notes, contact2.notes].filter(Boolean).join('\n\n---\n\n')
      },
      confidence: similarity.confidence,
      conflicts: similarity.conflicts
    };
  }

  /**
   * Merge duplicate contacts
   */
  async mergeDuplicateContacts(duplicateId: string, customMerge?: any): Promise<any> {
    try {
      logger.info('🔄 Starting contact merge process', { duplicateId });

      const [, primaryId, secondaryId] = duplicateId.split('___');
      
      const primaryContact = await this.getById(primaryId);
      const secondaryContact = await this.getById(secondaryId);

      if (!primaryContact || !secondaryContact) {
        throw new Error('One or both contacts not found for merging');
      }

      // Use custom merge data if provided, otherwise use suggestion
      const similarity = this.calculateContactSimilarity(primaryContact, secondaryContact);
      const mergeData = customMerge || this.generateMergeSuggestion(primaryContact, secondaryContact, similarity);

      // Update primary contact with merged data
      await this.update(primaryId, mergeData.suggestedValues);

      // Delete secondary contact
      await this.delete(secondaryId);

      logger.info('✅ Contact merge completed successfully', {
        primaryId,
        secondaryId,
        mergedContact: mergeData.suggestedValues
      });

      return {
        success: true,
        mergedContact: await this.getById(primaryId),
        deletedContactId: secondaryId
      };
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
      const [, primaryId, secondaryId] = duplicateId.split('___');
      
      const primaryContact = await this.getById(primaryId);
      const secondaryContact = await this.getById(secondaryId);

      if (!primaryContact || !secondaryContact) {
        throw new Error('One or both contacts not found');
      }

      const similarity = this.calculateContactSimilarity(primaryContact, secondaryContact);
      const mergeSuggestion = this.generateMergeSuggestion(primaryContact, secondaryContact, similarity);

      return {
        success: true,
        preview: mergeSuggestion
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
      logger.info('🚀 Starting contact enhancement process', { contactId });

      const contact = await this.getById(contactId);
      if (!contact) {
        return {
          success: false,
          error: 'Contact not found',
          code: 404
        };
      }

      const enhancementResults: any[] = [];
      const relationships: any[] = [];

      // AI Enhancement (if AI service available)
      if (options?.aiService) {
        try {
          const aiResult = await this.performAIEnhancement(contact, options.aiService);
          if (aiResult.success) {
            enhancementResults.push(...(aiResult.data || []));
          }
        } catch (aiError) {
          logger.warn('⚠️ AI enhancement failed, continuing with other methods', { error: aiError });
        }
      }

      // LinkedIn Enhancement (if LinkedIn service available)
      if (options?.linkedInService) {
        try {
          const linkedInResult = await this.performLinkedInEnhancement(contact, options.linkedInService);
          if (linkedInResult.success) {
            enhancementResults.push(...(linkedInResult.data || []));
          }
        } catch (linkedInError) {
          logger.warn('⚠️ LinkedIn enhancement failed, continuing', { error: linkedInError });
        }
      }

      // Apply enhancements to contact
      if (enhancementResults.length > 0) {
        const updatedFields: any = {};
        
        for (const enhancement of enhancementResults) {
          if (enhancement.field && enhancement.newValue) {
            updatedFields[enhancement.field] = enhancement.newValue;
          }
        }

        if (Object.keys(updatedFields).length > 0) {
          await this.update(contactId, updatedFields);
        }
      }

      const enhancedContact = await this.getById(contactId);

      logger.info('✅ Contact enhancement completed', {
        contactId,
        enhancementsApplied: enhancementResults.length,
        relationshipsFound: relationships.length
      });

      return {
        success: true,
        data: {
          contact: enhancedContact,
          changes: enhancementResults,
          relationships,
          rawOutput: `Enhanced with ${enhancementResults.length} improvements`
        }
      };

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
   * Perform AI-based contact enhancement
   */
  private async performAIEnhancement(contact: Contact, aiService: any): Promise<ServiceResult<any[]>> {
    try {
      // Placeholder for AI enhancement logic
      const enhancements: any[] = [];
      
      // Example AI enhancement
      if (!contact.job_title && contact.company) {
        // AI could suggest job title based on company and contact context
        enhancements.push({
          field: 'job_title',
          oldValue: contact.job_title,
          newValue: 'Professional', // Placeholder
          source: 'ai',
          confidence: 0.7
        });
      }

      return {
        success: true,
        data: enhancements
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'AI enhancement failed'
      };
    }
  }

  /**
   * Perform LinkedIn-based contact enhancement
   */
  private async performLinkedInEnhancement(contact: Contact, linkedInService: any): Promise<ServiceResult<any[]>> {
    try {
      // Placeholder for LinkedIn enhancement logic
      const enhancements: any[] = [];
      
      // Example LinkedIn enhancement
      if (contact.first_name && contact.last_name && !contact.job_title) {
        // LinkedIn service could fetch job title
        enhancements.push({
          field: 'job_title',
          oldValue: contact.job_title,
          newValue: 'Senior Professional', // Placeholder
          source: 'linkedin',
          confidence: 0.9
        });
      }

      return {
        success: true,
        data: enhancements
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'LinkedIn enhancement failed'
      };
    }
  }

  /**
   * Get enhancement history for a contact
   */
  async getEnhancementHistory(contactId: string): Promise<ServiceResult<any[]>> {
    try {
      // Placeholder - in a real implementation, this would query enhancement logs
      const history: any[] = [];
      
      return {
        success: true,
        data: history
      };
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