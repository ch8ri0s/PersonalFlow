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
import { ContactSourceRecordRepository } from '../../../../repositories/ContactSourceRecordRepository';
import { buildCreateSourceRecordInput } from './sourceRecordTap';
import { BlockingKeyRepository } from '../../../../repositories/BlockingKeyRepository';
import { BlockingKeyService } from '../deduplication/blocking/BlockingKeyService';

export class ContactWorkflowFacade extends BaseService {
  private readonly creationWorkflow: ContactCreationWorkflow;
  private readonly updateWorkflow: ContactUpdateWorkflow;
  private readonly noteWorkflow: ContactNoteWorkflow;
  private readonly validationService: ContactWorkflowFacadeServices['validationService'];
  /** Story 52.1 Phase B: raw source-record tap for create-path writes. */
  private readonly sourceRecordRepo: ContactSourceRecordRepository;
  /** Story 52.3 Phase B: indexed blocking-key population tap for create-path writes. */
  private readonly blockingKeyService: BlockingKeyService;

  constructor(services: ContactWorkflowFacadeServices) {
    super('ContactWorkflowService', services.db as any);
    this.validationService = services.validationService;
    this.sourceRecordRepo = new ContactSourceRecordRepository(services.db);
    this.blockingKeyService = new BlockingKeyService({
      repo: new BlockingKeyRepository(services.db),
    });

    this.creationWorkflow = new ContactCreationWorkflow({
      entityService: services.entityService,
      searchService: services.searchService,
      transactionManager: services.transactionManager,
      validationService: services.validationService,
      contactRelationService: services.contactRelationService,
      opikService: services.opikService,
      dedupeKeyService: services.dedupeKeyService,
      duplicateDetectionService: services.duplicateDetectionService,
      unifiedMatcher: services.unifiedMatcher,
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
  async createContact(
    options: ContactCreationWorkflowOptions
  ): Promise<ServiceResult<ContactCreationResult>> {
    const result = await this.creationWorkflow.createContact(options);

    // Story 52.1 Phase B: additive side-effect tap into the raw
    // source-record layer. Never runs for check_only (no entity was
    // written) and never mutates `result` — a raw-layer hiccup must not
    // break contact creation (AC6).
    if (result.success && result.data?.contact?.id && !options.check_only) {
      this.recordCreateSourceRecord(
        result.data.contact.id,
        options.contact_data
      );
      this.recordBlockingKeys(result.data.contact.id, options.contact_data);
    }

    return result;
  }

  /**
   * Best-effort tap: record the connector's raw payload for a newly
   * created contact. Swallows all errors — a source-record write failure
   * must never surface to the caller of `createContact`.
   */
  private recordCreateSourceRecord(
    contactId: string,
    contactData: ContactCreationWorkflowOptions['contact_data']
  ): void {
    try {
      const built = buildCreateSourceRecordInput(
        contactId,
        contactData,
        Date.now()
      );
      if (!built) return;
      this.sourceRecordRepo.upsert(built.input, built.connector);
    } catch (error) {
      logger.warn(
        'ContactWorkflowFacade.createContact: source record write failed',
        {
          contactId,
          error: (error as Error).message,
        }
      );
    }
  }

  /**
   * Best-effort tap: populate indexed blocking keys for a newly created
   * contact so dedup candidate generation can find it via `idx_cbk_*`
   * lookups. Swallows all errors — a blocking-key write failure must never
   * surface to the caller of `createContact`.
   */
  private recordBlockingKeys(
    contactId: string,
    contactData: ContactCreationWorkflowOptions['contact_data']
  ): void {
    try {
      this.blockingKeyService.upsertForEntity(contactId, contactData);
    } catch (error) {
      logger.warn(
        'ContactWorkflowFacade.createContact: blocking-key write failed',
        {
          contactId,
          error: (error as Error).message,
        }
      );
    }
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
