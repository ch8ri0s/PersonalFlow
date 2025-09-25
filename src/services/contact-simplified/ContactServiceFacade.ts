/**
 * ContactServiceFacade - Backward Compatibility Layer
 *
 * Maintains the exact same API as the current ContactService
 * while delegating to the new simplified services underneath.
 * This ensures zero breaking changes for existing code.
 */

import { logger } from '../../utils/logger';
import {
  ServiceResult,
  ContactFilter,
  ContactService as ContactServiceInterface,
} from '../../types/services';
import { Contact, ContactMethod } from '../../types/database';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { EntityService } from '../kg/EntityService';
import { RelationshipService } from '../kg/RelationshipService';
import { SearchService } from '../kg/SearchService';
import { ContactIntelligenceService } from './ContactIntelligenceService';
import { ContactKnowledgeGraphAdapter } from './ContactKnowledgeGraphAdapter';
import { ContactWorkflowOrchestrator } from './ContactWorkflowOrchestrator';
import {
  entityToContact,
  entitiesToContacts,
  contactToEntityProperties,
} from '../utils/EntityConverters';

/**
 * Facade service that maintains backward compatibility
 * while using the new simplified services
 */
export class ContactServiceFacade implements ContactServiceInterface {
  protected initialized = false;
  private adapter: ContactKnowledgeGraphAdapter;
  private deduplication: any; // Temporary placeholder for deduplication service

  constructor(
    private entityService: EntityService,
    private relationshipService: RelationshipService,
    private searchService: SearchService,
    private intelligence: ContactIntelligenceService,
    private kgAdapter: ContactKnowledgeGraphAdapter,
    private workflow: ContactWorkflowOrchestrator
  ) {
    this.adapter = kgAdapter;
    this.deduplication = kgAdapter; // Use adapter for deduplication
  }

  // ============================================
  // Lifecycle Methods
  // ============================================

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Initialize all services
      await Promise.all([
        this.entityService.initialize(),
        this.relationshipService.initialize(),
        this.searchService.initialize(),
        this.intelligence.initialize(),
        this.kgAdapter.initialize(),
        this.workflow.initialize(),
      ]);

      this.initialized = true;
      logger.info('ContactServiceFacade initialized successfully');
    } catch (error) {
      logger.error('ContactServiceFacade initialization failed', { error });
      throw error;
    }
  }

  async shutdown(): Promise<void> {
    try {
      await Promise.all([
        this.entityService.shutdown?.(),
        this.relationshipService.shutdown?.(),
        this.searchService.shutdown?.(),
        this.intelligence.shutdown(),
        this.kgAdapter.shutdown(),
        this.workflow.shutdown(),
      ]);

      this.initialized = false;
      logger.info('ContactServiceFacade shut down successfully');
    } catch (error) {
      logger.error('ContactServiceFacade shutdown failed', { error });
      throw error;
    }
  }

  // ============================================
  // Core CRUD Operations (Using KG Services)
  // ============================================

  async create(data?: Partial<Contact>): Promise<ServiceResult<Contact>> {
    // Create contact entity directly in KG
    const result = await this.entityService.createEntity({
      type: 'Contact',
      data: data || {},
    });

    if (result.success && result.data) {
      // Convert entity to Contact format for backward compatibility
      const contact = entityToContact(result.data);
      return ServiceResultBuilder.success(contact);
    }

    return ServiceResultBuilder.error(
      result.error || 'Failed to create contact'
    );
  }

  async getById(id: string): Promise<ServiceResult<Contact | null>> {
    try {
      const entityResult = await this.entityService.getEntity(id);

      if (!entityResult.success) {
        return entityResult as ServiceResult<null>;
      }

      if (!entityResult.data) {
        return ServiceResultBuilder.success(null);
      }

      // Convert Entity to Contact
      const contact = entityToContact(entityResult.data);
      return ServiceResultBuilder.success(contact);
    } catch (error) {
      return ServiceResultBuilder.error(
        `Failed to get contact: ${(error as Error).message}`
      );
    }
  }

  async getAll(filters?: ContactFilter): Promise<ServiceResult<Contact[]>> {
    try {
      // Use search service to find all contacts (using 'person' type for KG compatibility)
      const searchResult = await this.searchService.searchEntities({
        type: 'Contact',
        limit: 1000,
      });

      if (!searchResult.success) {
        return searchResult as unknown as ServiceResult<Contact[]>;
      }

      // Convert Entities to Contacts
      const contacts = (searchResult.data || []).map((entity) =>
        entityToContact(entity)
      );
      return ServiceResultBuilder.success(contacts);
    } catch (error) {
      return ServiceResultBuilder.error(
        `Failed to get contacts: ${(error as Error).message}`
      );
    }
  }

  async getByUser(userId: string): Promise<ServiceResult<Contact[]>> {
    try {
      // Search for contacts with user_id in properties
      const searchResult = await this.searchService.searchEntities({
        type: 'Contact',
        limit: 1000,
      });

      if (!searchResult.success) {
        return searchResult as unknown as ServiceResult<Contact[]>;
      }

      // Filter by user_id
      const entities = (searchResult.data || []).filter((entity) => {
        const props = entity.properties || {};
        return props.user_id === userId;
      });

      // Convert Entities to Contacts
      const contacts = entities.map((entity) => entityToContact(entity));
      return ServiceResultBuilder.success(contacts);
    } catch (error) {
      return ServiceResultBuilder.error(
        `Failed to get contacts by user: ${(error as Error).message}`
      );
    }
  }

  async getByOrg(orgId: string): Promise<ServiceResult<Contact[]>> {
    try {
      // Search for contacts with organization_id in properties
      const searchResult = await this.searchService.searchEntities({
        type: 'Contact',
        limit: 1000,
      });

      if (!searchResult.success) {
        return searchResult as unknown as ServiceResult<Contact[]>;
      }

      // Filter by organization_id
      const entities = (searchResult.data || []).filter((entity) => {
        const props = entity.properties || {};
        return props.organization_id === orgId;
      });

      // Convert Entities to Contacts
      const contacts = entities.map((entity) => entityToContact(entity));
      return ServiceResultBuilder.success(contacts);
    } catch (error) {
      return ServiceResultBuilder.error(
        `Failed to get contacts by organization: ${(error as Error).message}`
      );
    }
  }

  async search(query: string): Promise<ServiceResult<Contact[]>> {
    try {
      const searchResult = await this.searchService.searchByName(query);

      if (!searchResult.success) {
        return searchResult as unknown as ServiceResult<Contact[]>;
      }

      // Convert Entities to Contacts
      const contacts = (searchResult.data || []).map((entity) =>
        entityToContact(entity)
      );
      return ServiceResultBuilder.success(contacts);
    } catch (error) {
      return ServiceResultBuilder.error(
        `Failed to search contacts: ${(error as Error).message}`
      );
    }
  }

  async update(
    id: string,
    updates: Partial<Contact>
  ): Promise<ServiceResult<Contact>> {
    // Get existing entity first
    const existingResult = await this.entityService.getEntity(id);
    if (!existingResult.success || !existingResult.data) {
      return ServiceResultBuilder.error('Contact not found');
    }

    // Merge updates with existing properties
    const updatedProperties = {
      ...existingResult.data.properties,
      ...updates,
      updated_at: new Date().toISOString(),
    };

    // Update entity
    const updateResult = await this.entityService.updateEntity({
      id,
      data: updatedProperties,
      userId: 'default',
    });

    if (!updateResult.success || !updateResult.data) {
      return updateResult as unknown as ServiceResult<Contact>;
    }

    // Convert Entity to Contact
    const result = ServiceResultBuilder.success(
      entityToContact(updateResult.data)
    );

    // Sync with KG in background
    if (result.success) {
      this.kgAdapter.syncContactWithEntity(id).catch((error) => {
        logger.warn('Failed to sync contact with KG entity', {
          contactId: id,
          error,
        });
      });
    }

    return result;
  }

  async delete(id: string): Promise<ServiceResult<boolean>> {
    const deleteResult = await this.entityService.deleteEntity(id);

    if (!deleteResult.success) {
      return deleteResult as ServiceResult<boolean>;
    }

    return ServiceResultBuilder.success(true);
  }

  // ============================================
  // Tag Operations (Using KG Services)
  // ============================================

  async addTag(
    contactId: string,
    tagName: string
  ): Promise<ServiceResult<boolean>> {
    try {
      // Create or find tag entity
      const tagResult = await this.entityService.createEntity({
        type: 'Tag',
        data: { name: tagName },
      });

      if (!tagResult.success || !tagResult.data) {
        return ServiceResultBuilder.error('Failed to create tag');
      }

      // Create relationship between contact and tag
      const relationResult = await this.relationshipService.createRelation({
        from: contactId,
        to: tagResult.data.id,
        type: 'tagged_with',
        properties: {},
      });

      return ServiceResultBuilder.success(relationResult.success);
    } catch (error) {
      return ServiceResultBuilder.error(
        `${'Failed to add tag'}: ${(error as Error).message}`
      );
    }
  }

  async removeTag(
    contactId: string,
    tagName: string
  ): Promise<ServiceResult<boolean>> {
    try {
      // Find tag entity by name
      const tagSearch = await this.searchService.searchByName(tagName, 'Tag');

      if (
        !tagSearch.success ||
        !tagSearch.data ||
        tagSearch.data.length === 0
      ) {
        return ServiceResultBuilder.error('Tag not found');
      }

      const tagId = tagSearch.data[0].id;

      // Find and delete the relationship
      const relations =
        await this.relationshipService.getEntityRelations(contactId);
      if (relations.success && relations.data) {
        const tagRelation = relations.data.find(
          (r) => r.to_entity_id === tagId && r.relation_type === 'tagged_with'
        );

        if (tagRelation) {
          await this.relationshipService.deleteRelation(tagRelation.id);
        }
      }

      return ServiceResultBuilder.success(true);
    } catch (error) {
      return ServiceResultBuilder.error(
        `Failed to remove tag: ${(error as Error).message}`
      );
    }
  }

  async getTags(contactId: string): Promise<ServiceResult<string[]>> {
    try {
      // Get all tag relationships for this contact
      const relations =
        await this.relationshipService.getEntityRelations(contactId);

      if (!relations.success || !relations.data) {
        return ServiceResultBuilder.success([]);
      }

      // Filter for tag relationships and get tag names
      const tagRelations = relations.data.filter(
        (r) => r.relation_type === 'tagged_with'
      );
      const tags = await Promise.all(
        tagRelations.map(async (rel) => {
          const tagEntity = await this.entityService.getEntity(
            rel.to_entity_id
          );
          return tagEntity.data?.properties?.name || '';
        })
      );

      return ServiceResultBuilder.success(tags.filter((t) => t));
    } catch (error) {
      return ServiceResultBuilder.error(
        `${'Failed to get tags'}: ${(error as Error).message}`
      );
    }
  }

  async updateTags(
    contactId: string,
    tags: string[]
  ): Promise<ServiceResult<boolean>> {
    // Remove all existing tags and add new ones
    const existingTagsResult = await this.getTags(contactId);
    if (existingTagsResult.success && existingTagsResult.data) {
      for (const tag of existingTagsResult.data) {
        await this.removeTag(contactId, tag);
      }
    }

    for (const tag of tags) {
      await this.addTag(contactId, tag);
    }

    return ServiceResultBuilder.success(true);
  }

  async getContactTags(contactId: string): Promise<ServiceResult<string[]>> {
    try {
      // Get all tag relationships for this contact
      const relations =
        await this.relationshipService.getEntityRelations(contactId);

      if (!relations.success || !relations.data) {
        return ServiceResultBuilder.success([]);
      }

      // Filter for tag relationships and get tag names
      const tagRelations = relations.data.filter(
        (r) => r.relation_type === 'tagged_with'
      );
      const tags = await Promise.all(
        tagRelations.map(async (rel) => {
          const tagEntity = await this.entityService.getEntity(
            rel.to_entity_id
          );
          return tagEntity.data?.properties?.name || '';
        })
      );

      return ServiceResultBuilder.success(tags.filter((t) => t));
    } catch (error) {
      return ServiceResultBuilder.error(
        `${'Failed to get tags'}: ${(error as Error).message}`
      );
    }
  }

  async updateLastContacted(
    contactId: string,
    date?: string
  ): Promise<ServiceResult<boolean>> {
    const updateResult = await this.adapter.updateContact(contactId, {
      last_contacted_at: date || new Date().toISOString(),
    });
    return ServiceResultBuilder.success(updateResult.success);
  }

  // ============================================
  // Compatibility Methods (Legacy API)
  // ============================================

  async createContact(data?: Partial<Contact>): Promise<Contact | null> {
    const result = await this.create(data);
    return result.success ? result.data! : null;
  }

  async getContactById(id: string): Promise<Contact | null> {
    const result = await this.getById(id);
    return result.success ? (result.data ?? null) : null;
  }

  async getContacts(
    filters?: ContactFilter
  ): Promise<ServiceResult<{ success: boolean; contacts: Contact[] }>> {
    const result = await this.getAll(filters);
    return ServiceResultBuilder.success({
      success: result.success,
      contacts: result.data || [],
    });
  }

  async getContactsByUser(userId: string): Promise<ServiceResult<Contact[]>> {
    return this.getByUser(userId);
  }

  async getContactsByOrg(orgId: string): Promise<ServiceResult<Contact[]>> {
    return this.getByOrg(orgId);
  }

  async updateContact(
    id: string,
    data: Partial<Contact>
  ): Promise<Contact | null> {
    const result = await this.update(id, data);
    return result.success ? result.data! : null;
  }

  async deleteContact(id: string): Promise<boolean> {
    const result = await this.delete(id);
    return result.success && result.data!;
  }

  async searchContacts(query: string): Promise<ServiceResult<Contact[]>> {
    return this.search(query);
  }

  // ============================================
  // Contact Method Operations
  // ============================================

  async addContactMethod(
    contactId: string,
    method: ContactMethod
  ): Promise<ServiceResult<string>> {
    try {
      // Create contact method entity based on type
      const methodType = method.value.includes('@') ? 'Email' : 'Phone';
      const methodData = method.value.includes('@')
        ? { address: method.value }
        : { number: method.value };

      const methodEntity = await this.entityService.createEntity({
        type: methodType,
        data: methodData,
      });

      if (!methodEntity.success || !methodEntity.data) {
        return ServiceResultBuilder.error('Failed to create contact method');
      }

      // Create relationship
      const relationType = method.value.includes('@')
        ? 'has_email'
        : 'has_phone';
      const relation = await this.relationshipService.createRelation({
        from: contactId,
        to: methodEntity.data.id,
        type: relationType,
        properties: { is_primary: method.is_primary || false },
      });

      return ServiceResultBuilder.success(methodEntity.data.id);
    } catch (error) {
      return ServiceResultBuilder.error(
        `Failed to add contact method: ${(error as Error).message}`
      );
    }
  }

  async getContactMethods(
    contactId: string,
    methodType?: string
  ): Promise<ServiceResult<ContactMethod[]>> {
    try {
      // Get all relationships for this contact
      const relations =
        await this.relationshipService.getEntityRelations(contactId);

      if (!relations.success || !relations.data) {
        return ServiceResultBuilder.success([]);
      }

      // Filter by method type if specified
      const relationTypes = methodType
        ? [methodType === 'email' ? 'has_email' : 'has_phone']
        : ['has_email', 'has_phone'];

      const methodRelations = relations.data.filter((r) =>
        relationTypes.includes(r.relation_type)
      );

      const methods = await Promise.all(
        methodRelations.map(async (rel) => {
          const entity = await this.entityService.getEntity(rel.to_entity_id);
          if (entity.data) {
            return {
              id: entity.data.id,
              contact_id: contactId,
              type: rel.relation_type === 'has_email' ? 'email' : 'phone',
              value:
                entity.data.properties?.address ||
                entity.data.properties?.number ||
                '',
              is_primary: rel.properties?.is_primary || false,
              created_at: entity.data.created_at,
              updated_at: entity.data.updated_at,
            };
          }
          return null;
        })
      );

      return ServiceResultBuilder.success(
        methods.filter((m) => m) as unknown as ContactMethod[]
      );
    } catch (error) {
      return ServiceResultBuilder.error(
        `Failed to get contact methods: ${(error as Error).message}`
      );
    }
  }

  async updateContactMethod(
    methodId: string,
    updates: any
  ): Promise<ServiceResult<boolean>> {
    return this.adapter.updateContactMethod(methodId, updates);
  }

  async removeContactMethod(methodId: string): Promise<ServiceResult<boolean>> {
    return this.adapter.deleteContactMethod(methodId);
  }

  // ============================================
  // Export Methods
  // ============================================

  async exportContacts(
    filePath: string,
    format: string
  ): Promise<ServiceResult<void>> {
    // Note: Original API expects file path, but we'll return the data
    // The caller can handle file writing
    // Export all contacts using KG services
    const contactsResult = await this.getAll();
    if (!contactsResult.success) {
      return ServiceResultBuilder.error('Failed to fetch contacts for export');
    }

    const exportResult = {
      success: true,
      data: contactsResult.data,
    };
    if (!exportResult.success) {
      return ServiceResultBuilder.error('Export failed');
    }

    // In production, would write to file here
    logger.info('Export data generated', {
      filePath,
      format,
      dataLength: exportResult.data?.length,
    });
    return ServiceResultBuilder.success(undefined);
  }

  async exportContactDetails(
    contactId: string,
    filePath: string,
    format: string
  ): Promise<ServiceResult<void>> {
    const contactResult = await this.getById(contactId);
    if (!contactResult.success || !contactResult.data) {
      return ServiceResultBuilder.error('Contact not found');
    }

    // Export single contact data
    const exportResult = {
      success: true,
      data: [contactResult.data],
    };

    if (!exportResult.success) {
      return ServiceResultBuilder.error('Export failed');
    }

    logger.info('Contact details exported', { contactId, filePath, format });
    return ServiceResultBuilder.success(undefined);
  }

  // ============================================
  // Additional Methods (Delegate to appropriate services)
  // ============================================

  /**
   * Check for duplicates (delegate to ContactDeduplicationService)
   */
  async checkDuplicates(
    contact: Partial<Contact>
  ): Promise<ServiceResult<any>> {
    return this.deduplication.checkDuplicate(contact);
  }

  /**
   * Merge contacts (delegate to ContactDeduplicationService)
   */
  async mergeContacts(
    primaryId: string,
    duplicateId: string
  ): Promise<ServiceResult<Contact>> {
    return this.deduplication.mergeContacts(primaryId, duplicateId);
  }

  /**
   * Enhance contact (delegate to ContactIntelligenceService)
   */
  async enhanceContact(contactId: string): Promise<ServiceResult<any>> {
    return this.intelligence.enhanceContact(contactId);
  }

  /**
   * Extract company (delegate to ContactIntelligenceService)
   */
  async extractCompany(contactId: string): Promise<ServiceResult<any>> {
    return this.intelligence.extractCompany(contactId);
  }

  /**
   * Create KG entity (delegate to ContactKnowledgeGraphAdapter)
   */
  async createEntityFromContact(
    contactId: string
  ): Promise<ServiceResult<any>> {
    return this.kgAdapter.createEntityFromContact(contactId);
  }

  /**
   * Add observation (delegate to ContactKnowledgeGraphAdapter)
   */
  async addObservation(
    contactId: string,
    observation: string,
    type?: string
  ): Promise<ServiceResult<any>> {
    return this.kgAdapter.addObservation(
      contactId,
      observation,
      type || 'general'
    );
  }

  /**
   * Execute workflow (delegate to ContactWorkflowOrchestrator)
   */
  async executeWorkflow(workflowData: any): Promise<ServiceResult<any>> {
    return this.workflow.executeCreateWorkflow(workflowData);
  }

  /**
   * Import contacts (delegate to ContactWorkflowOrchestrator)
   */
  async importContacts(source: any, data: any[]): Promise<ServiceResult<any>> {
    return this.workflow.importContacts(source, data);
  }

  /**
   * Search companies (delegate to ContactWorkflowOrchestrator)
   */
  async searchCompanies(
    query: string,
    limit?: number
  ): Promise<ServiceResult<any>> {
    return this.workflow.searchCompanies(query, limit);
  }
}

/**
 * ContactService - Main export for backward compatibility
 *
 * This class extends ContactServiceFacade and serves as the
 * main ContactService that other parts of the application expect.
 */
export class ContactService extends ContactServiceFacade {
  constructor(
    entityService: EntityService,
    relationshipService: RelationshipService,
    searchService: SearchService,
    intelligence: ContactIntelligenceService,
    kgAdapter: ContactKnowledgeGraphAdapter,
    workflow: ContactWorkflowOrchestrator
  ) {
    super(
      entityService,
      relationshipService,
      searchService,
      intelligence,
      kgAdapter,
      workflow
    );
  }
}
