// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-params -- constructor preserves the original 10-parameter signature so 15+ existing call sites (production + tests) keep working unchanged; options-object refactor is queued for Phase 2.4b */
/**
 * Public facade for the contact workflow surface. Composes three
 * sub-services (Creation, Update, Note) and delegates each public method
 * to the right one.
 *
 * Phase 2.4a split — replaces the monolithic `ContactWorkflowService`
 * class (1397 LOC) with a thin facade + per-concern modules. The legacy
 * file `src/services/kg/workflows/ContactWorkflowService.ts` re-exports
 * this class as `ContactWorkflowService` so the 15+ existing import sites
 * (production + tests) keep resolving unchanged.
 *
 * The `safeExecute`/telemetry service-name string `'ContactWorkflowService'`
 * is preserved at the facade level for continuity; each sub-service uses
 * its own name internally.
 */

import { BaseService } from '../../../BaseService';
import type { ServiceResult } from '../../../../types/services';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { Entity } from '../../EntityService.types';
import { TransactionManager } from '../../TransactionManager';
import { ValidationService } from '../../ValidationService';
import type { OpikService } from '../../integrations/OpikService';
import { logger } from '../../../../utils/logger';
import type { DedupeKeyService } from '../deduplication/DedupeKeyService';
import type { DuplicateDetectionServiceInterface } from '../../../../types/services';
import type { NoteFileService } from '../../NoteFileService';
import type { EntityService } from '../../EntityServiceFacade';
import type {
  ContactCreationWorkflowOptions,
  ContactCreationResult,
  ContactUpdateOptions,
  ContactUpdateResult,
} from './ContactWorkflowFacade.types';
import { ContactCreationWorkflow } from './creation/ContactCreationWorkflow';
import { ContactUpdateWorkflow } from './update/ContactUpdateWorkflow';
import { ContactNoteWorkflow } from './note/ContactNoteWorkflow';

// Remaining DI types still use 'any' — narrowed in subsequent phases
type SearchServiceDep = any;
type ContactRelationServiceDep = any;
type RelationshipServiceDep = any;

export class ContactWorkflowFacade extends BaseService {
  private readonly creationWorkflow: ContactCreationWorkflow;
  private readonly updateWorkflow: ContactUpdateWorkflow;
  private readonly noteWorkflow: ContactNoteWorkflow;
  private readonly validationService: ValidationService;

  constructor(
    db: IDatabaseAccess,
    entityService: EntityService,
    relationshipService: RelationshipServiceDep,
    searchService: SearchServiceDep,
    validationService: ValidationService,
    transactionManager: TransactionManager,
    contactRelationService: ContactRelationServiceDep,
    opikService?: OpikService,
    dedupeKeyService?: DedupeKeyService,
    duplicateDetectionService?: DuplicateDetectionServiceInterface // Story 4.1: Background duplicate detection
  ) {
    super('ContactWorkflowService', db as any);
    this.validationService = validationService;

    this.creationWorkflow = new ContactCreationWorkflow({
      entityService,
      searchService,
      transactionManager,
      validationService,
      contactRelationService,
      opikService,
      dedupeKeyService,
      duplicateDetectionService,
    });

    this.updateWorkflow = new ContactUpdateWorkflow({
      entityService,
      transactionManager,
      contactRelationService,
      opikService,
      dedupeKeyService,
    });

    this.noteWorkflow = new ContactNoteWorkflow({
      entityService,
      transactionManager,
      relationshipService,
      searchService,
    });
  }

  /**
   * Set the NoteFileService (injected after construction due to initialization order)
   */
  setNoteFileService(service: NoteFileService): void {
    this.noteWorkflow.setNoteFileService(service);
  }

  protected async initializeService(): Promise<void> {
    // Initialize validation service if it has initialize method
    if (typeof (this.validationService as any).initialize === 'function') {
      await (this.validationService as any).initialize();
    }

    logger.info('ContactWorkflowService initialized');
  }

  /**
   * Create a contact with advanced workflow capabilities
   */
  createContact(
    options: ContactCreationWorkflowOptions
  ): Promise<ServiceResult<ContactCreationResult>> {
    return this.creationWorkflow.createContact(options);
  }

  /**
   * Update contact with emails, phones, and video accounts atomically
   */
  updateContact(
    contactId: string,
    options: ContactUpdateOptions
  ): Promise<ServiceResult<ContactUpdateResult>> {
    return this.updateWorkflow.updateContact(contactId, options);
  }

  /**
   * Add a note to a contact atomically.
   * File write + all DB operations wrapped in a transaction with compensating cleanup.
   */
  addNote(params: {
    contactId: string;
    content: string;
    title?: string;
    format?: 'plain' | 'markdown';
    userId?: string;
  }): Promise<ServiceResult<Entity>> {
    return this.noteWorkflow.addNote(params);
  }

  /**
   * Update a note atomically.
   * File update + all DB operations with compensating cleanup on failure.
   */
  updateNote(params: {
    noteId: string;
    content?: string;
    title?: string;
    format?: 'plain' | 'markdown';
    userId?: string;
  }): Promise<ServiceResult<Entity>> {
    return this.noteWorkflow.updateNote(params);
  }
}
