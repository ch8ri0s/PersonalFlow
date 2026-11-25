// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact creation sub-service.
 *
 * Owns `createContact` (the deduplication-aware contact creation pipeline)
 * extracted from the monolithic `ContactWorkflowService` in Phase 2.4a.
 * Phase 2.4b decomposed the god-method into named private stages
 * (`runValidation`, `runDeduplication` → `tryHashBasedDedup` /
 * `trySimilarityDedup` / `applyAutoMerge`, `createContactEntity`,
 * `generateDedupeKeysIfPossible`, `createRelations`,
 * `runBackgroundDuplicateCheck`) wired by a slim orchestrator.
 * Behaviour, logging, span/trace names, and error semantics are
 * preserved verbatim — this is structural only.
 */

import { setImmediate } from 'node:timers';
import type {
  ServiceResult,
  DuplicateDetectionServiceInterface,
} from '../../../../../types/services';
import type { Entity } from '../../../EntityService.types';
import type { TransactionManager } from '../../../TransactionManager';
import type { ValidationService } from '../../../ValidationService';
import type { OpikService } from '../../../integrations/OpikService';
import type { DedupeKeyService } from '../../deduplication/DedupeKeyService';
import type { EntityService } from '../../../EntityServiceFacade';
import type { UnifiedDedupMatcher } from '../../deduplication/scoring/UnifiedDedupMatcher';
import { queuedDuplicatesAnnouncer } from './announceQueuedDuplicates';
import { DEFAULT_DEDUP_CONFIG } from '../../deduplication/config';
import { partialContactNameErrors } from '../../../schemas/ContactValidationSchemas';
import { logger } from '../../../../../utils/logger';
import { DatabaseError } from '../../../../../utils/errors';
import type {
  ContactCreationWorkflowOptions,
  ContactCreationResult,
  SearchServiceLike,
  ContactRelationServiceLike,
} from '../ContactWorkflowFacade.types';
import type { ContactCreationWorkflowServices } from './ContactCreationWorkflow.types';
import {
  gatherDedupeKeyInput,
  scoreBestMatchCandidate,
} from './creationTimeDedupRouting';
import {
  reconcileMergeFields,
  buildReconcileIncoming,
} from './reconcileMergeFields';

// Phase 3.1: `SearchServiceLike` and `ContactRelationServiceLike` are now
// imported from `../ContactWorkflowFacade.types` (single source of truth
// shared by all sub-services). They derive their method signatures from
// the concrete facade classes via `Pick<...>`.

/** The one duplicate-detection method the background check calls (DW-282). */
type DuplicateChecker = Pick<
  DuplicateDetectionServiceInterface,
  'checkContacts'
>;

/**
 * Mutable context threaded through every stage of `createContact`.
 * Owns the destructured options and the accumulating `result`. Stages
 * read whatever inputs they need from `contactData` and write outcomes
 * (merged contact, warnings, relations) into `result`. `hashMatchFound`
 * is the only inter-stage signal — set by the hash-dedup sub-stage so
 * the similarity-dedup sub-stage knows to skip.
 */
interface CreationContext {
  contactData: ContactCreationWorkflowOptions['contact_data'];
  autoDeduplicate: boolean;
  skipDeduplication: boolean;
  autoMerge: boolean;
  createRelationsFlag: boolean;
  checkOnly: boolean;
  /** False when the caller opted out of the background duplicate scan. */
  backgroundDuplicateCheck: boolean;
  userId: string | undefined;
  result: ContactCreationResult;
  hashMatchFound: boolean;
}

export class ContactCreationWorkflow {
  private readonly entityService: EntityService;
  private readonly searchService: SearchServiceLike;
  private readonly transactionManager: TransactionManager;
  private readonly validationService: ValidationService;
  private readonly contactRelationService: ContactRelationServiceLike;
  private readonly opikService?: OpikService;
  private readonly dedupeKeyService?: DedupeKeyService;
  /** Late-bound (DW-282): see {@link setDuplicateDetectionService}. */
  private duplicateDetectionService?: DuplicateChecker;
  private readonly unifiedMatcher?: UnifiedDedupMatcher;
  /** DW-303: announces a queued review group (no port → no-op). */
  private readonly announceQueued: () => void;

  constructor(services: ContactCreationWorkflowServices) {
    this.entityService = services.entityService;
    this.searchService = services.searchService;
    this.transactionManager = services.transactionManager;
    this.validationService = services.validationService;
    this.contactRelationService = services.contactRelationService;
    this.opikService = services.opikService;
    this.dedupeKeyService = services.dedupeKeyService;
    this.duplicateDetectionService = services.duplicateDetectionService;
    this.unifiedMatcher = services.unifiedMatcher;
    this.announceQueued = queuedDuplicatesAnnouncer(services.graphChangePort);
  }

  /**
   * DW-282: wire the duplicate detection service after construction. The
   * composition root builds it in a later init phase than the contact
   * workflow (see `ElectronAdapter`), so without this setter the background
   * duplicate check never had a service to call.
   */
  setDuplicateDetectionService(service: DuplicateChecker): void {
    this.duplicateDetectionService = service;
  }

  /**
   * Opik trace/span guards. Wraps the optional `opikService` so call sites
   * never `await` an `undefined` (Sonar S6326 / @typescript-eslint/await-
   * thenable). When no Opik provider is configured, every helper resolves
   * to `undefined`/void and downstream span IDs propagate as `undefined`,
   * which the same helpers safely no-op on.
   */
  private async opikStartTrace(
    name: string,
    metadata?: Record<string, unknown>
  ): Promise<string | undefined> {
    if (!this.opikService) return undefined;
    return this.opikService.startTrace(name, metadata);
  }

  private async opikStartSpan(
    parentTraceId: string | undefined,
    name: string
  ): Promise<string | undefined> {
    if (!this.opikService || !parentTraceId) return undefined;
    return this.opikService.startSpan(parentTraceId, name);
  }

  private async opikEndSpan(spanId: string | undefined): Promise<void> {
    if (!this.opikService || !spanId) return;
    await this.opikService.endSpan(spanId);
  }

  private async opikEndTrace(
    traceId: string | undefined,
    result?: unknown,
    error?: string
  ): Promise<void> {
    if (!this.opikService || !traceId) return;
    await this.opikService.endTrace(traceId, result, error);
  }

  /**
   * Fetch entities by their IDs using batch API (avoids N+1 query problem)
   */
  private async fetchEntitiesByIds(entityIds: string[]): Promise<Entity[]> {
    if (entityIds.length === 0) return [];

    // Use batch get for O(1) database query instead of N sequential queries
    const batchResult = await this.entityService.batchGet(entityIds);
    if (batchResult.success && batchResult.data) {
      return batchResult.data;
    }
    return [];
  }

  /**
   * Create a contact with advanced workflow capabilities
   */
  async createContact(
    options: ContactCreationWorkflowOptions
  ): Promise<ServiceResult<ContactCreationResult>> {
    const traceId = await this.opikStartTrace('contact_creation_workflow', {
      has_dedup: options.auto_deduplicate ?? true,
      skip_dedup: options.skip_deduplication || false,
      auto_merge: options.auto_merge || false,
      create_relations: options.create_relations ?? true,
    });

    try {
      const validationFailure = await this.runValidation(traceId, options);
      if (validationFailure) return validationFailure;

      // Set only when a new contact was created (not check_only, not an
      // auto-merge short-circuit); the check is launched after the commit.
      const created: { ctx?: CreationContext } = {};
      const result = await this.transactionManager.withTransaction(
        async (_tx) => {
          const ctx = ContactCreationWorkflow.buildCreationContext(options);

          // 1. Deduplication (may short-circuit with auto-merge)
          const dedupShortCircuit = await this.runDeduplication(traceId, ctx);
          if (dedupShortCircuit) return dedupShortCircuit;

          // 1.5. check_only mode: return without creating any entities
          if (ctx.checkOnly) {
            if (ctx.result.duplicates_found.length > 0) {
              ctx.result.requires_confirmation = true;
            }
            await this.opikEndTrace(traceId, ctx.result);
            return ctx.result;
          }

          // 2. Create new contact (mutates ctx.result.contact)
          await this.createContactEntity(traceId, ctx);

          // 2b. Generate dedupe keys for the new contact
          await this.generateDedupeKeysIfPossible(traceId, ctx);

          // 3. Create related entities and relationships
          await this.createRelations(traceId, ctx);

          // 4. Background duplicate detection — scheduled below, after the
          // transaction committed.
          created.ctx = ctx;

          await this.opikEndTrace(traceId, ctx.result);
          return ctx.result;
        }
      );

      // DW-282: fire-and-forget, launched only after the commit and deferred
      // with setImmediate so it never joins the creation transaction and runs
      // after the facade's post-create taps (source record, blocking keys).
      const committedCtx = created.ctx;
      if (committedCtx) {
        setImmediate(() =>
          this.runBackgroundDuplicateCheck(traceId, committedCtx)
        );
      }

      return { success: true, data: result };
    } catch (error) {
      await this.opikEndTrace(traceId, undefined, (error as Error).message);
      logger.error('Contact creation workflow failed:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
        data: undefined,
      };
    }
  }

  /**
   * Stage 0: Validate input data using Zod schemas with regional support.
   * Returns a `ServiceResult` failure to short-circuit the orchestrator
   * when validation fails, or `null` when the pipeline can proceed.
   */
  private async runValidation(
    traceId: string | undefined,
    options: ContactCreationWorkflowOptions
  ): Promise<ServiceResult<ContactCreationResult> | null> {
    const validationSpan = await this.opikStartSpan(traceId, 'validation');
    const partialName = options.allow_partial_name === true;

    const validationResult = await this.validationService.validateContactForm(
      options.contact_data,
      {
        region: this.validationService.getRegion(),
        skipDeduplication: options.skip_deduplication || false,
        // Story 54.2: relaxes the two name fields only; the partial-name
        // rule keeps "at least one name" and the length cap.
        allowPartialData: partialName,
      }
    );
    const errors = validationResult.isValid
      ? []
      : validationResult.errors.map((e) => e.message);
    if (partialName) {
      errors.push(...partialContactNameErrors(options.contact_data));
    }

    await this.opikEndSpan(validationSpan);

    if (errors.length === 0) return null;

    await this.opikEndTrace(traceId, undefined, 'Validation failed');
    return {
      success: false,
      error: errors.join(', '),
      data: undefined,
    };
  }

  /**
   * Build the mutable creation context from caller options. Defaults
   * (auto_deduplicate=true, create_relations=true) are applied here so
   * downstream stages can rely on every flag being a concrete boolean.
   */
  private static buildCreationContext(
    options: ContactCreationWorkflowOptions
  ): CreationContext {
    const {
      contact_data,
      auto_deduplicate = true,
      skip_deduplication = false,
      auto_merge = false,
      create_relations = true,
      check_only = false,
      background_duplicate_check = true,
      user_id,
    } = options;

    return {
      contactData: contact_data,
      autoDeduplicate: auto_deduplicate,
      skipDeduplication: skip_deduplication,
      autoMerge: auto_merge,
      createRelationsFlag: create_relations,
      checkOnly: check_only,
      backgroundDuplicateCheck: background_duplicate_check,
      userId: user_id,
      result: {
        contact: null,
        was_merged: false,
        created_relations: [],
        duplicates_found: [],
        warnings: [],
      },
      hashMatchFound: false,
    };
  }

  /**
   * Stage 1: Deduplication check. Tries the fast O(1) hash-based path
   * first; falls back to slower similarity-based search when no hash
   * match is found. Either branch may short-circuit with auto-merge —
   * returning the final `ContactCreationResult` instead of `null` so
   * the orchestrator skips creation.
   */
  private async runDeduplication(
    traceId: string | undefined,
    ctx: CreationContext
  ): Promise<ContactCreationResult | null> {
    if (!ctx.autoDeduplicate || ctx.skipDeduplication) return null;

    const dedupSpan = await this.opikStartSpan(traceId, 'deduplication');

    const hashMerged = await this.tryHashBasedDedup(traceId, ctx);
    if (hashMerged) {
      await this.opikEndSpan(dedupSpan);
      return hashMerged;
    }

    if (!ctx.hashMatchFound) {
      const simMerged = await this.trySimilarityDedup(traceId, ctx);
      if (simMerged) {
        await this.opikEndSpan(dedupSpan);
        return simMerged;
      }
    }

    await this.opikEndSpan(dedupSpan);
    return null;
  }

  /**
   * Stage 1a: Fast O(1) hash-based duplicate lookup using
   * `DedupeKeyService`. Sets `ctx.hashMatchFound` so the similarity
   * fallback is skipped when this branch found anything (matches were
   * either auto-merged or surfaced as a warning).
   */
  private async tryHashBasedDedup(
    traceId: string | undefined,
    ctx: CreationContext
  ): Promise<ContactCreationResult | null> {
    if (!this.dedupeKeyService) return null;

    const hashSpan = await this.opikStartSpan(traceId, 'hash_lookup');

    const keysResult = this.dedupeKeyService.generateKeys(
      gatherDedupeKeyInput(ctx.contactData)
    );

    if (!keysResult.success || !keysResult.data) {
      await this.opikEndSpan(hashSpan);
      return null;
    }

    const matchResult = await this.dedupeKeyService.findMatches({
      keys: keysResult.data,
      limit: 10,
    });

    const hasMatches =
      matchResult.success &&
      matchResult.data &&
      matchResult.data.matchedEntityIds.length > 0;

    if (!hasMatches) {
      await this.opikEndSpan(hashSpan);
      return null;
    }

    ctx.hashMatchFound = true;
    const matchedEntities = await this.fetchEntitiesByIds(
      matchResult.data!.matchedEntityIds
    );
    ctx.result.duplicates_found = matchedEntities;

    let merged: ContactCreationResult | null = null;
    if (ctx.autoMerge && matchedEntities.length > 0) {
      merged = await this.applyAutoMerge(
        traceId,
        ctx,
        matchedEntities[0],
        matchedEntities[0].properties || {},
        'auto_merge_hash'
      );
    } else if (matchedEntities.length > 0) {
      ctx.result.warnings.push(
        `Found ${matchedEntities.length} exact duplicate(s) via hash match`
      );
    }

    await this.opikEndSpan(hashSpan);
    return merged;
  }

  /**
   * Stage 1b: Slower similarity-based duplicate search via
   * `searchService.findDuplicates`. Only runs when the hash lookup
   * found nothing; the highest-similarity match wins for auto-merge
   * candidacy — the FINAL decision to auto-merge is then routed through
   * `UnifiedDedupMatcher` (Story 52.4 Phase 3) when wired.
   */
  private async trySimilarityDedup(
    traceId: string | undefined,
    ctx: CreationContext
  ): Promise<ContactCreationResult | null> {
    const duplicateSearchData = {
      first_name: ctx.contactData.first_name,
      last_name: ctx.contactData.last_name,
      email: ctx.contactData.email,
      emails: ctx.contactData.emails,
      phone: ctx.contactData.phone,
      phones: ctx.contactData.phones,
    };

    // Story 52.4 Phase 3: candidate GENERATION stays a lenient recall
    // step — the review threshold (not the old hardcoded 0.7) is the
    // floor for what's worth considering at all. The precise auto-merge
    // vs. review decision is made below by `UnifiedDedupMatcher`'s band,
    // not by this raw similarity score.
    const duplicateSearch = await this.searchService.findDuplicates({
      entity_type: 'Contact',
      properties: duplicateSearchData,
      similarity_threshold: DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold,
      max_results: 10,
    });

    if (!duplicateSearch.data || duplicateSearch.data.length === 0) {
      return null;
    }

    // Extract entities from search results (format: { entity, similarity })
    ctx.result.duplicates_found = duplicateSearch.data.map(
      (r: any) => r.entity
    );

    if (!ctx.autoMerge) {
      ctx.result.warnings.push(
        `Found ${duplicateSearch.data.length} potential duplicate(s)`
      );
      return null;
    }

    // Auto-merge with highest similarity duplicate. The earlier
    // `length === 0` guard means `data` is non-empty, so seeding the
    // reduce with `data[0]` matches the verbatim semantics of the
    // original no-seed call while satisfying Sonar S6959 (reduce
    // without initial value is a runtime hazard if the array becomes
    // empty under future refactors).
    const bestMatch = duplicateSearch.data.reduce(
      (best: any, current: any) =>
        (current.similarity || 0) > (best.similarity || 0) ? current : best,
      duplicateSearch.data[0]
    );

    // Story 52.4 Phase 3: route the final auto-merge decision through
    // UnifiedDedupMatcher's band (null when no matcher is wired → pre-52.4
    // unconditional-merge fallback).
    const scored = scoreBestMatchCandidate(
      this.unifiedMatcher,
      ctx.contactData,
      bestMatch.entity
    );

    // AC5 / UU-2: when the adapter is wired and doesn't classify this as
    // an auto-band match (same-source recaptures are downgraded to
    // `review` by the matcher, regardless of score), never auto-merge —
    // surface it as a warning instead, same as the `!ctx.autoMerge` path.
    if (scored && scored.band !== 'auto') {
      ctx.result.warnings.push(
        `Found ${duplicateSearch.data.length} potential duplicate(s)`
      );
      return null;
    }

    return await this.applyAutoMerge(
      traceId,
      ctx,
      bestMatch.entity,
      bestMatch.entity.properties || {},
      'auto_merge'
    );
  }

  /**
   * Run `entityService.updateEntity` to merge incoming `contactData`
   * onto an existing entity, populate the result envelope, and end the
   * outer dedup trace. Returns the merged result on success, `null`
   * when the update returned no data (caller falls back to creating).
   * Shared by both hash and similarity branches — the only difference
   * is the Opik span name.
   */
  private async applyAutoMerge(
    traceId: string | undefined,
    ctx: CreationContext,
    bestMatchEntity: Entity,
    bestMatchProperties: Record<string, unknown>,
    spanName: string
  ): Promise<ContactCreationResult | null> {
    const mergeSpan = await this.opikStartSpan(traceId, spanName);

    // Story 50.6 (FR-AR8 / UU-3): explicit per-field reconcile replaces the
    // stale-wins spread `{ ...incoming, ...stored }` (stored won every
    // populated field, silently dropping the fresher capture value). Fills
    // apply; conflicts are surfaced (warnings + the matched pair already in
    // `duplicates_found`) — never dropped, never blindly overwritten.
    // `buildReconcileIncoming` flattens contactData and restricts it to the
    // 50.6 scalar allowlist so no control-plane/array field is ever filled.
    const { fills, conflicts } = reconcileMergeFields(
      bestMatchProperties,
      buildReconcileIncoming(ctx.contactData)
    );

    // Skip the update entirely when there is nothing to fill — an empty
    // `properties` write is a pointless mutation (and would broadcast a
    // no-op change downstream).
    const mergeResult =
      Object.keys(fills).length > 0
        ? await this.entityService.updateEntity({
            id: bestMatchEntity.id,
            // Fills only: EntityUpdateService deep-merges into the stored
            // props, so untouched fields survive and no conflicting field is
            // overwritten.
            data: { properties: fills },
            userId: ctx.userId,
          })
        : { data: bestMatchEntity };

    await this.opikEndSpan(mergeSpan);

    if (!mergeResult.data) return null;

    for (const conflict of conflicts) {
      ctx.result.warnings.push(
        `Auto-merge conflict on "${conflict.field}": stored "${String(
          conflict.prior
        )}" vs incoming "${String(
          conflict.next
        )}" — kept stored value, review required`
      );
    }

    ctx.result.contact = mergeResult.data;
    ctx.result.was_merged = true;
    await this.opikEndTrace(traceId, ctx.result);
    return ctx.result;
  }

  /**
   * Stage 2: Persist the new contact via `entityService.createEntity`.
   * Mutates `ctx.result.contact`. Throws `DatabaseError` on failure so
   * the orchestrator's transaction rolls back cleanly.
   */
  private async createContactEntity(
    traceId: string | undefined,
    ctx: CreationContext
  ): Promise<void> {
    const createSpan = await this.opikStartSpan(traceId, 'create_entity');

    // Normalize field names - accept data as-is from frontend
    const contactProperties = {
      first_name: ctx.contactData.first_name,
      last_name: ctx.contactData.last_name,
      // Accept both email formats (backward compatibility)
      email: ctx.contactData.email,
      emails: ctx.contactData.emails,
      phone: ctx.contactData.phone,
      phones: ctx.contactData.phones,
      // Video accounts
      video_accounts: ctx.contactData.video_accounts,
      // Accept job_title OR title (frontend uses job_title, some legacy code uses title)
      title: ctx.contactData.title || ctx.contactData.job_title,
      job_title: ctx.contactData.job_title || ctx.contactData.title,
      company: ctx.contactData.company,
      company_id: ctx.contactData.company_id,
      linkedin_url: ctx.contactData.linkedin_url,
      // LinkedIn extension fields
      location: ctx.contactData.location,
      profile_photo_url: ctx.contactData.profile_photo_url,
      company_logo_url: ctx.contactData.company_logo_url,
      headline: ctx.contactData.headline,
      source: ctx.contactData.source,
      // Pass through any additional fields from frontend
      notes: ctx.contactData.notes,
      tags: ctx.contactData.tags,
      meetingIds: ctx.contactData.meetingIds || ctx.contactData.meeting_ids,
      // Spread any other properties
      ...ctx.contactData.properties,
    };

    const contactResult = await this.entityService.createEntity({
      type: 'Contact',
      data: contactProperties,
      userId: ctx.userId,
    });

    await this.opikEndSpan(createSpan);

    if (!contactResult.data) {
      // Field names only, never values: on the sync path contactData is a
      // third-party account's contact (names, emails, phones). The error is
      // logged again by the caller, so its details stay value-free too.
      const fields = Object.keys(ctx.contactData);
      logger.error('Failed to create contact entity', {
        fields,
        operation: 'createContact',
        error: contactResult.error,
      });
      throw new DatabaseError(
        `Failed to create contact entity: ${contactResult.error || 'Unknown error'}`,
        {
          fields,
          operation: 'createContact',
          error: contactResult.error,
        }
      );
    }

    ctx.result.contact = contactResult.data;
  }

  /**
   * Stage 2b: Generate dedupe keys for the new contact when
   * `DedupeKeyService` is wired. Failures are logged + appended to
   * `ctx.result.warnings`; they do NOT fail the creation.
   */
  private async generateDedupeKeysIfPossible(
    traceId: string | undefined,
    ctx: CreationContext
  ): Promise<void> {
    const contact = ctx.result.contact;
    if (!this.dedupeKeyService || !contact?.id) return;

    const keyGenSpan = await this.opikStartSpan(
      traceId,
      'generate_dedupe_keys'
    );

    const keyGenResult = await this.dedupeKeyService.generateAndSaveKeys(
      contact.id
    );

    if (!keyGenResult.success) {
      // Log warning but don't fail the creation
      logger.warn('Failed to generate dedupe keys for new contact', {
        contactId: contact.id,
        error: keyGenResult.error,
      });
      ctx.result.warnings.push('Failed to generate dedupe keys');
    }

    await this.opikEndSpan(keyGenSpan);
  }

  /**
   * Stage 3: Create related entities and relationships when
   * `create_relations` is true (default). Mutates
   * `ctx.result.created_relations`.
   */
  private async createRelations(
    traceId: string | undefined,
    ctx: CreationContext
  ): Promise<void> {
    if (!ctx.createRelationsFlag || !ctx.result.contact) return;

    const relationsSpan = await this.opikStartSpan(traceId, 'create_relations');
    const relations = await this.contactRelationService.createContactRelations(
      ctx.result.contact,
      ctx.userId
    );
    ctx.result.created_relations = relations;
    await this.opikEndSpan(relationsSpan);
  }

  /**
   * Stage 4 (Story 4.1, Task 4, Subtask 4.1): Background duplicate
   * detection. Runs asynchronously after contact save to queue
   * potential duplicates without blocking the creation transaction.
   * Errors are caught and logged for monitoring (Subtask 4.4). Skipped
   * when the caller passed `background_duplicate_check: false`.
   *
   * DW-282: runs the unified matcher for this contact against the whole
   * base (`checkContacts`, targeted historical sweep) and writes the review
   * queue (`duplicate_groups`) — no longer the legacy `checkSingleContact`,
   * whose `duplicate_suggestions` nothing reads. Review-only: this automatic
   * check never auto-merges, whatever the score.
   */
  private runBackgroundDuplicateCheck(
    traceId: string | undefined,
    ctx: CreationContext
  ): void {
    const contact = ctx.result.contact;
    if (!ctx.backgroundDuplicateCheck) return;
    if (!this.duplicateDetectionService || !contact?.id) return;

    const dupCheckSpanPromise = this.opikStartSpan(
      traceId,
      'background_duplicate_check'
    );

    this.duplicateDetectionService
      .checkContacts([contact.id], { autoMerge: false })
      .then((dupResult) => {
        // An unsuccessful result is logged by the catch below.
        if (!dupResult.success) throw new Error(dupResult.error);
        if (dupResult.data && dupResult.data.queued > 0) {
          // Subtask 4.4: matches are queued for review in duplicate_groups.
          logger.info('Background duplicate check queued matches', {
            contactId: contact.id,
            queued: dupResult.data.queued,
          });
          // DW-303: the queue write has committed once `checkContacts`
          // resolves — announce it so the renderer refreshes.
          this.announceQueued();
        }
      })
      .catch((error: Error) => {
        // Don't fail contact creation if background check fails
        // Code Review Fix: Track errors for monitoring
        logger.error('Background duplicate check failed', {
          contactId: contact.id,
          error: error.message,
          stack: error.stack,
          operation: 'background_duplicate_check',
        });
      })
      .finally(async () => {
        await this.opikEndSpan(await dupCheckSpanPromise);
      });
  }
}
