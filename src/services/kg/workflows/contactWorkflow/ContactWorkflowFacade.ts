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
import type { DuplicateDetectionServiceInterface } from '../../../../types/services';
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
import { FieldPinRepository } from '../../../../repositories/FieldPinRepository';
import { buildCreateSourceRecordInput } from './sourceRecordTap';
import type { BlockingKeyService } from '../deduplication/blocking/BlockingKeyService';
import { createStoredStateBlockingKeyService } from '../deduplication/blocking/createStoredStateBlockingKeyService';
import { FieldProvenanceRepository } from '../../../../repositories/FieldProvenanceRepository';
import { SurvivorshipService } from '../survivorship/SurvivorshipService';

export class ContactWorkflowFacade extends BaseService {
  private readonly creationWorkflow: ContactCreationWorkflow;
  private readonly updateWorkflow: ContactUpdateWorkflow;
  private readonly noteWorkflow: ContactNoteWorkflow;
  private readonly validationService: ContactWorkflowFacadeServices['validationService'];
  /** Story 52.1 Phase B: raw source-record tap for create-path writes. */
  private readonly sourceRecordRepo: ContactSourceRecordRepository;
  /** Story 52.3 Phase B: indexed blocking-key population tap for create-path writes. */
  private readonly blockingKeyService: BlockingKeyService;
  /** Story 52.5 Phase B: provenance-on-write tap for create-path writes. */
  private readonly fieldProvenanceRepo: FieldProvenanceRepository;
  private readonly fieldPinRepo: FieldPinRepository;
  private readonly survivorshipService: SurvivorshipService;

  constructor(services: ContactWorkflowFacadeServices) {
    super('ContactWorkflowService', services.db as any);
    this.validationService = services.validationService;
    this.sourceRecordRepo = new ContactSourceRecordRepository(services.db);
    // DW-282: keys are recomputed from the contact's stored state
    // (properties + Email/Phone entities + source records), so the service
    // reads relations and source records too.
    this.blockingKeyService = createStoredStateBlockingKeyService(
      services.db,
      this.sourceRecordRepo
    );
    this.fieldProvenanceRepo = new FieldProvenanceRepository(services.db);
    this.fieldPinRepo = new FieldPinRepository(services.db);
    this.survivorshipService = new SurvivorshipService();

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
      graphChangePort: services.graphChangePort,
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
   * DW-282: wire the duplicate detection service the background duplicate
   * check after a create calls (injected after construction: the
   * composition root builds it in a later init phase).
   */
  setDuplicateDetectionService(
    service: Pick<DuplicateDetectionServiceInterface, 'checkContacts'>
  ): void {
    this.creationWorkflow.setDuplicateDetectionService(service);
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
      // DW-282: keyed from the STORED contact (after the source-record tap
      // above), not the incoming payload — on an auto-merge `contact` is the
      // survivor, whose stored emails/phones the payload does not carry.
      this.recordBlockingKeys(result.data.contact.id, 'createContact');
    }

    return result;
  }

  /**
   * Best-effort tap: record the connector's raw payload for a newly
   * created contact, then delegate to `recordFieldProvenance` (Story 52.5
   * Phase B) so the raw record and its provenance rows are decided
   * together. Swallows all errors — a source-record write failure must
   * never surface to the caller of `createContact`. When the source-record
   * write itself fails (or is a no-op because the source doesn't map to a
   * known connector), the provenance write is skipped entirely.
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
      return;
    }
    this.recordFieldProvenance(contactId, contactData);
  }

  /**
   * Best-effort tap: record `entity_field_provenance` rows for a newly
   * created contact from its raw `contact_source_records` set (Story 52.5
   * Phase B, AC4/AC5). Never throws — swallows all errors so a
   * provenance-write hiccup never breaks contact creation.
   */
  private recordFieldProvenance(
    contactId: string,
    contactData: ContactCreationWorkflowOptions['contact_data']
  ): void {
    try {
      const records = this.sourceRecordRepo.getLiveByEntity(contactId);
      // Include pins so a pinned field's provenance names the pinned source,
      // not the un-pinned winner (Story 52.5 review, AC4).
      const pins = this.fieldPinRepo.getByEntity(contactId);
      // Nothing to weigh: survivorship short-circuits to "no provenance".
      if (records.length === 0 && pins.length === 0) return;
      const { provenance } = this.survivorshipService.computeGoldenView(
        contactId,
        records,
        {
          existingProperties: contactData as Record<string, unknown>,
          pins,
        }
      );
      // DW-363: a full recompute over every live record and pin.
      this.fieldProvenanceRepo.replaceForEntity(
        contactId,
        provenance.map((p) => ({
          field: p.field,
          source: p.source,
          confidence: p.confidence,
          set_at: p.setAt,
        }))
      );
    } catch (error) {
      logger.warn(
        'ContactWorkflowFacade.createContact: field provenance write failed',
        {
          contactId,
          error: (error as Error).message,
        }
      );
    }
  }

  /**
   * Best-effort tap: recompute the indexed blocking keys of a created or
   * updated contact from its stored state (DW-282) so dedup candidate
   * generation finds it via `idx_cbk_*` lookups with its current
   * emails/phones. Swallows all errors — a blocking-key write failure must
   * never surface to the caller of `createContact` / `updateContact`.
   */
  private recordBlockingKeys(
    contactId: string,
    operation: 'createContact' | 'updateContact'
  ): void {
    try {
      this.blockingKeyService.recomputeForEntity(contactId);
    } catch (error) {
      logger.warn(
        `ContactWorkflowFacade.${operation}: blocking-key write failed`,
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
  async updateContact(
    contactId: string,
    options: ContactUpdateOptions
  ): Promise<ServiceResult<ContactUpdateResult>> {
    const result = await this.updateWorkflow.updateContact(contactId, options);

    // Story 52.5 review: a re-capture of an existing contact (e.g. a LinkedIn
    // re-capture) routes through updateContact, not createContact, and
    // previously wrote no source record or provenance. Record the connector's
    // raw payload + provenance here too. Reuses the create tap (an upsert, so
    // idempotent). No-ops when the update carries no connector-mapped source;
    // never throws (the tap swallows its own errors).
    if (result.success && options.contact_data) {
      this.recordCreateSourceRecord(
        contactId,
        options.contact_data as ContactCreationWorkflowOptions['contact_data']
      );
    }

    // DW-282: an edit can add or change an email/phone through properties
    // or through Email/Phone entities (`add_emails` / `add_phones`); keys
    // written at create time would otherwise go stale.
    if (result.success) {
      this.recordBlockingKeys(contactId, 'updateContact');
    }

    return result;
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
