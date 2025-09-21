/**
 * ContactOrchestratorService - Central coordination for all contact services
 *
 * Part of the decomposed ContactService architecture.
 * Orchestrates interactions between specialized contact services and implements
 * the full ContactServiceInterface for backward compatibility.
 */

import { logger } from '../../utils/logger';
import { Contact } from '../../types/database';
import { ServiceResult, ContactFilter, ContactService as ContactServiceInterface } from '../../types/services';
import { DatabaseService } from '../../types/services';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';

// Import decomposed services
import { ContactCoreService } from './ContactCoreService';
import { ContactQueryService } from './ContactQueryService';
import { ContactOperationsService } from './ContactOperationsService';
import { ContactValidationService } from './ContactValidationService';
import { ContactMethodService } from './ContactMethodService';
import { ContactSearchService } from './ContactSearchService';
import { ContactTagService } from './ContactTagService';
import { ContactExportService } from './ContactExportService';
import { ContactIntelligenceService } from './ContactIntelligenceService';
import { ContactEnhancementService } from './ContactEnhancementService';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { executeWithServiceInit } from '../../utils/serviceDecorators';

/**
 * Orchestrator service that coordinates all contact sub-services
 */
export class ContactOrchestratorService extends DatabaseTransactionMixin implements ContactServiceInterface {
  private initialized = false;

  // Core decomposed services
  private coreService: ContactCoreService;
  private queryService: ContactQueryService;
  private operationsService: ContactOperationsService;

  // Existing specialized services
  private validationService: ContactValidationService;
  private methodService: ContactMethodService;
  private searchService: ContactSearchService;
  private tagService: ContactTagService;
  private exportService: ContactExportService;
  private intelligenceService: ContactIntelligenceService;
  private enhancementService: ContactEnhancementService;

  constructor(db: DatabaseService) {
    super(db);

    // Initialize decomposed services
    this.coreService = new ContactCoreService(db);
    this.queryService = new ContactQueryService(db);
    this.operationsService = new ContactOperationsService(db);

    // Initialize existing specialized services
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
      // Initialize all sub-services
      await Promise.all([
        this.coreService.initialize(),
        this.queryService.initialize(),
        this.operationsService.initialize()
      ]);

      this.initialized = true;
      logger.info('ContactOrchestratorService initialized successfully');
    } catch (error) {
      logger.error('ContactOrchestratorService initialization failed', { error });
      throw error;
    }
  }

  async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  // ============================================
  // Core CRUD Operations (delegated to CoreService)
  // ============================================

  async create(data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    await this.ensureInitialized();
    return this.coreService.create(data);
  }

  async getById(id: string): Promise<ServiceResult<Contact | null>> {
    await this.ensureInitialized();
    return this.coreService.getById(id);
  }

  async getAll(filters?: ContactFilter): Promise<ServiceResult<Contact[]>> {
    await this.ensureInitialized();
    if (filters && Object.keys(filters).length > 0) {
      // Use query service for filtered results
      return this.queryService.getAll(filters);
    }
    // Use core service for simple getAll
    return this.coreService.getAll(filters);
  }

  async update(id: string, data: Partial<Contact>): Promise<ServiceResult<Contact>> {
    await this.ensureInitialized();
    return this.coreService.update(id, data);
  }

  async delete(id: string): Promise<ServiceResult<boolean>> {
    await this.ensureInitialized();
    return this.coreService.delete(id);
  }

  // ============================================
  // Query Operations (delegated to QueryService)
  // ============================================

  async search(query: string): Promise<ServiceResult<Contact[]>> {
    await this.ensureInitialized();
    return this.queryService.search(query);
  }

  async getByUser(userId: string): Promise<ServiceResult<Contact[]>> {
    await this.ensureInitialized();
    return this.queryService.getByUser(userId);
  }

  async getByOrg(orgId: string): Promise<ServiceResult<Contact[]>> {
    await this.ensureInitialized();
    return this.queryService.getByOrg(orgId);
  }

  async getByOrganization(company: string): Promise<ServiceResult<Contact[]>> {
    await this.ensureInitialized();
    return this.queryService.getByOrganization(company);
  }

  async searchContacts(query: string): Promise<ServiceResult<Contact[]>> {
    await this.ensureInitialized();
    return this.queryService.searchContacts(query);
  }

  // ============================================
  // Operations (delegated to OperationsService)
  // ============================================

  async bulkUpdate(updates: any[]): Promise<ServiceResult<boolean>> {
    await this.ensureInitialized();
    return this.operationsService.bulkUpdate(updates);
  }

  async updateLastContacted(contactId: string, date?: string): Promise<ServiceResult<boolean>> {
    await this.ensureInitialized();
    return this.operationsService.updateLastContacted(contactId, date);
  }

  async validateContact(data: any): Promise<ServiceResult<boolean>> {
    await this.ensureInitialized();
    return this.operationsService.validateContact(data);
  }

  // ============================================
  // Legacy Compatibility Methods
  // ============================================

  async createContact(data: any): Promise<Contact | null> {
    await this.ensureInitialized();
    return this.operationsService.createContact(data, (d) => this.coreService.create(d));
  }

  async deleteContact(id: string): Promise<boolean> {
    await this.ensureInitialized();
    return this.operationsService.deleteContact(id, (i) => this.coreService.delete(i));
  }

  async getContactById(id: string): Promise<Contact | null> {
    await this.ensureInitialized();
    return this.operationsService.getContactById(id, (i) => this.coreService.getById(i));
  }

  async getContacts(filters?: ContactFilter): Promise<ServiceResult<{ success: boolean; contacts: Contact[] }>> {
    await this.ensureInitialized();
    return this.operationsService.getContacts(filters, (f) => this.getAll(f));
  }

  async getContactsByUser(userId: string): Promise<ServiceResult<Contact[]>> {
    await this.ensureInitialized();
    return this.getByUser(userId);
  }

  async getContactsByOrg(orgId: string): Promise<ServiceResult<Contact[]>> {
    await this.ensureInitialized();
    return this.getByOrg(orgId);
  }

  async updateContact(id: string, data: Partial<Contact>): Promise<Contact | null> {
    await this.ensureInitialized();
    return this.operationsService.updateContact(id, data, (i, d) => this.coreService.update(i, d));
  }

  // ============================================
  // Tag Operations (delegated to TagService)
  // ============================================

  async addTag(contactId: string, tagName: string): Promise<ServiceResult<boolean>> {
    await this.ensureInitialized();
    return executeWithServiceInit(
      this,
      'ContactOrchestratorService',
      'addTag',
      async () => this.tagService.addTag(contactId, tagName)
    );
  }

  async removeTag(contactId: string, tagName: string): Promise<ServiceResult<boolean>> {
    await this.ensureInitialized();
    return executeWithServiceInit(
      this,
      'ContactOrchestratorService',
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

  // ============================================
  // Contact Method Operations (delegated to MethodService)
  // ============================================

  async addContactMethod(contactId: string, method: any): Promise<ServiceResult<string>> {
    await this.ensureInitialized();
    return await this.methodService.addContactMethod(contactId, method, true);
  }

  async getContactMethods(contactId: string, methodType?: string): Promise<ServiceResult<any[]>> {
    await this.ensureInitialized();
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

  // ============================================
  // Export Operations (delegated to ExportService)
  // ============================================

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

  // ============================================
  // AI/Intelligence Operations (delegated to IntelligenceService & EnhancementService)
  // ============================================

  async findDuplicates(contactId?: string): Promise<any[]> {
    try {
      await this.ensureInitialized();
      const contactsResult = await this.getAll();
      const contacts = contactsResult.success ? contactsResult.data || [] : [];
      return await this.intelligenceService.findDuplicates(contactId, contacts);
    } catch (error) {
      logger.error('Error in duplicate detection', { error });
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
        throw new Error(result.error || 'Failed to merge duplicates');
      }
    } catch (error) {
      logger.error('Error merging contacts', { error, duplicateId });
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
      logger.error('Error enhancing contact', { error, contactId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Enhancement failed'
      };
    }
  }

  async getEnhancementHistory(contactId: string): Promise<ServiceResult<any[]>> {
    await this.ensureInitialized();
    return await this.enhancementService.getEnhancementHistory(contactId);
  }

  async shutdown(): Promise<void> {
    // Shutdown all sub-services
    await Promise.all([
      this.coreService.shutdown(),
      this.queryService.shutdown(),
      this.operationsService.shutdown()
    ]);

    this.initialized = false;
    logger.info('ContactOrchestratorService shut down');
  }
}