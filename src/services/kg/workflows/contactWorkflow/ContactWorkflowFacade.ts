// SPDX-License-Identifier: EUPL-1.2
/**
 * Public facade for the contact workflow surface. Composes three
 * sub-services (Creation, Update, Note) and delegates each public method
 * to the right one.
 *
 * Phase 2.4a split — replaces the monolithic `ContactWorkflowService`
 * class (1397 LOC) with a thin facade + per-concern modules. The legacy
 * file `src/services/kg/workflows/ContactWorkflowService.ts` re-exports
 * this class as `ContactWorkflowService` so the existing import sites
 * (production + tests) keep resolving unchanged. Phase 2.4b replaced the
 * 10-positional-parameter constructor with an options object
 * (`ContactWorkflowFacadeServices`).
 *
 * The `safeExecute`/telemetry service-name string `'ContactWorkflowService'`
 * is preserved at the facade level for continuity; each sub-service uses
 * its own name internally.
 */

import { BaseService } from '../../../BaseService';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { Entity } from '../../EntityService.types';
import { logger } from '../../../../utils/logger';
import type { NoteFileService } from '../../NoteFileService';
import type {
  ContactCreationWorkflowOptions,
  ContactCreationResult,
  ContactUpdateOptions,
  ContactUpdateResult,
  ContactWorkflowFacadeServices,
} from './ContactWorkflowFacade.types';
import { ContactCreationWorkflow } from './creation/ContactCreationWorkflow';
import { ContactUpdateWorkflow } from './update/ContactUpdateWorkflow';
import { ContactNoteWorkflow } from './note/ContactNoteWorkflow';

export class ContactWorkflowFacade extends BaseService {
  private readonly creationWorkflow: ContactCreationWorkflow;
  private readonly updateWorkflow: ContactUpdateWorkflow;
  private readonly noteWorkflow: ContactNoteWorkflow;
  private readonly validationService: ContactWorkflowFacadeServices['validationService'];

  constructor(services: ContactWorkflowFacadeServices) {
    super('ContactWorkflowService', services.db as any);
    this.validationService = services.validationService;

    this.creationWorkflow = new ContactCreationWorkflow({
      entityService: services.entityService,
      searchService: services.searchService,
      transactionManager: services.transactionManager,
      validationService: services.validationService,
      contactRelationService: services.contactRelationService,
      opikService: services.opikService,
      dedupeKeyService: services.dedupeKeyService,
      duplicateDetectionService: services.duplicateDetectionService,
    });

    this.updateWorkflow = new ContactUpdateWorkflow({
      entityService: services.entityService,
      transactionManager: services.transactionManager,
      contactRelationService: services.contactRelationService,
      opikService: services.opikService,
      dedupeKeyService: services.dedupeKeyService,
    });

    this.noteWorkflow = new ContactNoteWorkflow({
      entityService: services.entityService,
      transactionManager: services.transactionManager,
      relationshipService: services.relationshipService,
      searchService: services.searchService,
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
