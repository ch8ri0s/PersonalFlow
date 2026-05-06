// SPDX-License-Identifier: EUPL-1.2
/**
 * Public facade for the contact-relation surface. Composes four
 * sub-services (Orchestrator, Company, ContactInfoEntityFactory,
 * GenericRelationCrud) and delegates each public method to the right
 * one.
 *
 * Phase 2.5a split — replaces the monolithic `ContactRelationService`
 * class (1299 LOC) with a thin facade + per-concern modules. The legacy
 * file `src/services/kg/workflows/ContactRelationService.ts` re-exports
 * this class as `ContactRelationService` so the 20 existing import sites
 * (production + tests) keep resolving unchanged.
 *
 * The `safeExecute`/telemetry service-name string `'ContactRelationService'`
 * is preserved at the facade level for continuity; each sub-service uses
 * its own name internally where applicable.
 */

import { BaseService } from '../../../BaseService';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { Entity } from '../../EntityService.types';
import type { Relation } from '../../RelationshipService.types';
import type { TransactionManager } from '../../TransactionManager';
import { logger } from '../../../../utils/logger';
import { CompanyRelationManager } from './company/CompanyRelationManager';
import { ContactInfoEntityFactory } from './factories/ContactInfoEntityFactory';
import { GenericRelationCrud } from './crud/GenericRelationCrud';
import { ContactRelationsOrchestrator } from './orchestrator/ContactRelationsOrchestrator';

// `entityService`, `relationshipService`, and `searchService` stay as
// `any` until Phase 3.1 narrows them to facade types — alias indirection
// removed per Sonar typescript:S6564.

export class ContactRelationFacade extends BaseService {
  private readonly companyRelationManager: CompanyRelationManager;
  private readonly entityFactory: ContactInfoEntityFactory;
  private readonly genericCrud: GenericRelationCrud;
  private readonly orchestrator: ContactRelationsOrchestrator;

  constructor(
    db: IDatabaseAccess,
    entityService: any,
    relationshipService: any,
    searchService: any,
    transactionManager?: TransactionManager
  ) {
    super('ContactRelationService', db as any);

    this.entityFactory = new ContactInfoEntityFactory({
      entityService,
    });

    this.genericCrud = new GenericRelationCrud({
      relationshipService,
    });

    this.companyRelationManager = new CompanyRelationManager({
      entityService,
      relationshipService,
      searchService,
      transactionManager,
    });

    this.orchestrator = new ContactRelationsOrchestrator({
      entityService,
      relationshipService,
      searchService,
      transactionManager,
      companyRelationManager: this.companyRelationManager,
      entityFactory: this.entityFactory,
      genericCrud: this.genericCrud,
    });
  }

  protected async initializeService(): Promise<void> {
    logger.info('ContactRelationService initialized');
  }

  /**
   * Create all relations for a contact entity
   * Handles emails, phones, video accounts, tags, and company relationships
   */
  createContactRelations(
    contact: Entity,
    userId?: string
  ): Promise<Relation[]> {
    return this.orchestrator.createContactRelations(contact, userId);
  }

  /**
   * Create company relationship for a contact
   * Priority: company_id > company name search > skip
   */
  createCompanyRelation(
    contact: Entity,
    companyData: {
      company_id?: string;
      company?: string;
      job_title?: string;
      industry?: string;
      start_date?: string;
    },
    userId?: string
  ): Promise<Relation | null> {
    return this.companyRelationManager.createCompanyRelation(
      contact,
      companyData,
      userId
    );
  }

  /**
   * Find existing company or create new one with confidence threshold
   */
  findOrCreateCompany(
    companyName: string,
    industry?: string,
    userId?: string
  ): Promise<Entity | null> {
    return this.companyRelationManager.findOrCreateCompany(
      companyName,
      industry,
      userId
    );
  }

  /**
   * Create works_at relationship between contact and company
   */
  createWorksAtRelation(
    contact: Entity,
    company: Entity,
    options: {
      jobTitle?: string;
      startDate?: string;
      userId?: string;
      endDate?: string;
      isCurrent?: boolean;
    } = {}
  ): Promise<Relation | null> {
    return this.companyRelationManager.createWorksAtRelation(
      contact,
      company,
      options
    );
  }

  /**
   * Update an existing works_at relationship
   * Story 1.8: Edit employment dates and job title
   */
  updateWorksAtRelation(
    relationId: string,
    updates: {
      startDate?: string;
      endDate?: string;
      isCurrent?: boolean;
      jobTitle?: string;
    },
    userId?: string
  ): Promise<{ success: boolean; data?: Relation; error?: string }> {
    return this.companyRelationManager.updateWorksAtRelation(
      relationId,
      updates,
      userId
    );
  }

  /**
   * Helper: Create email entity
   */
  createEmailEntity(emailData: any, userId?: string): Promise<Entity> {
    return this.entityFactory.createEmailEntity(emailData, userId);
  }

  /**
   * Helper: Create phone entity (E.164 normalized).
   */
  createPhoneEntity(phoneData: any, userId?: string): Promise<Entity> {
    return this.entityFactory.createPhoneEntity(phoneData, userId);
  }

  /**
   * Helper: Create video account entity
   */
  createVideoAccountEntity(
    videoData: any,
    userId?: string
  ): Promise<Entity> {
    return this.entityFactory.createVideoAccountEntity(videoData, userId);
  }

  /**
   * Helper: Create contact relation
   */
  createContactRelation(
    fromId: string,
    toId: string,
    type: string,
    properties: any,
    userId?: string
  ): Promise<Relation> {
    return this.genericCrud.createContactRelation(
      fromId,
      toId,
      type,
      properties,
      userId
    );
  }

  /**
   * Helper: Remove contact relation
   */
  removeContactRelation(
    fromId: string,
    toId: string,
    type: string
  ): Promise<void> {
    return this.genericCrud.removeContactRelation(fromId, toId, type);
  }

  /**
   * Helper: Check if entity is orphaned (has no relationships)
   */
  isEntityOrphaned(entityId: string): Promise<boolean> {
    return this.genericCrud.isEntityOrphaned(entityId);
  }

  /**
   * Helper: Update contact relation properties
   */
  updateContactRelationProperties(
    fromId: string,
    toId: string,
    type: string,
    properties: any
  ): Promise<Relation> {
    return this.genericCrud.updateContactRelationProperties(
      fromId,
      toId,
      type,
      properties
    );
  }
}
