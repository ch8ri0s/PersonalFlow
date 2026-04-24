// SPDX-License-Identifier: EUPL-1.2
/**
 * ChatEnrichmentService - Enrich existing contacts via follow-up chat messages
 *
 * Parses field updates (title, email, phone, url) and company relation
 * proposals from natural language, then applies them via entity/relation facades.
 *
 * Part of Story 38-3: Multi-Turn Conversation + Enrichment
 */

import { randomUUID } from 'crypto';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';

// -- Types --

export interface FieldUpdate {
  field: string; // snake_case: 'title', 'email', 'phone'
  current_value?: string;
  proposed_value: string;
}

export interface RelationProposal {
  relation_type: string; // e.g. 'works_at'
  target_entity_type: string;
  target_entity_name: string;
  target_entity_id?: string; // set if existing entity found
  action: 'create-relation' | 'update-relation';
}

export interface EnrichmentResult {
  enrichment_id: string;
  target_entity_id: string;
  target_entity_name?: string;
  updates: FieldUpdate[];
  relations: RelationProposal[];
}

// -- Extraction patterns --

// Pure text-parsing helpers + drift detection live in a sibling
// module so this file stays under the 500-line cap. See
// ChatEnrichmentParsers.ts for TITLE_PATTERNS / COMPANY_PATTERNS /
// EMAIL_PATTERN / PHONE_PATTERN / URL_PATTERN and the normalizeValue
// + detectDrift implementations.
import {
  extractTitle as parseTitle,
  extractCompany as parseCompany,
  extractEmail as parseEmail,
  extractPhone as parsePhone,
  extractUrl as parseUrl,
  detectDrift,
  type EnrichmentDriftDetail,
} from './ChatEnrichmentParsers';
import {
  parseRelationProposals as parseRelations,
  applyRelationProposals as applyRelations,
  maybeAppendToEventNote as appendToEventNote,
} from './ChatEnrichmentRelations';

// -- Dependency interfaces --

interface EntityService {
  getEntity(id: string): Promise<ServiceResult<any>>;
  updateEntity(
    id: string,
    updates: Record<string, any>
  ): Promise<ServiceResult<any>>;
  createEntity(
    type: string,
    properties: Record<string, any>
  ): Promise<ServiceResult<any>>;
}

interface RelationshipService {
  createRelation(params: {
    from: string;
    to: string;
    type: string;
    properties?: Record<string, any>;
  }): Promise<ServiceResult<any>>;
}

interface SearchService {
  semanticSearch(options: {
    query: string;
    entity_types?: string[];
    limit?: number;
  }): Promise<
    ServiceResult<
      Array<{
        entity_id?: string;
        id?: string;
        name?: string;
        score?: number;
      }>
    >
  >;
}

/**
 * Optional note hook. When provided alongside a session id that has an
 * event_note_path registered (via ChatSessionService.setEventNotePath),
 * applyEnrichment appends newly-created entities to that note. Wired
 * for FR-AC9 so future batch-enrichment ("also met James at that
 * dinner") extends existing event notes instead of creating new ones.
 */
interface NoteAppender {
  appendContactToNote(
    relativePath: string,
    contact: { name: string; entity_id: string }
  ): Promise<ServiceResult<void>>;
}

interface SessionNoteLookup {
  getEventNotePath(session_id: string): string | null;
}

interface ChatEnrichmentDependencies {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
  noteService?: NoteAppender;
  sessionService?: SessionNoteLookup;
}

// EnrichmentDriftDetail lives in ./ChatEnrichmentParsers — re-export
// here for callers that already import it from this module.
export type { EnrichmentDriftDetail } from './ChatEnrichmentParsers';

// -- Staged enrichments (in-memory, per process) --

const stagedEnrichments = new Map<string, EnrichmentResult>();

export function getStagedEnrichment(
  enrichmentId: string
): EnrichmentResult | undefined {
  return stagedEnrichments.get(enrichmentId);
}

/**
 * Clear a staged enrichment. P-20: the caller must prove ownership by
 * supplying the target entity id that was staged — without this, any
 * renderer context (or a leaked enrichmentId) can dismiss another user's
 * pending enrichment. Returns true if the staged enrichment was removed,
 * false if it was not found or the targetEntityId did not match.
 */
export function clearStagedEnrichment(
  enrichmentId: string,
  targetEntityId: string
): boolean {
  const staged = stagedEnrichments.get(enrichmentId);
  if (!staged) return false;
  if (staged.target_entity_id !== targetEntityId) return false;
  stagedEnrichments.delete(enrichmentId);
  return true;
}

// -- Service --

export class ChatEnrichmentService {
  private readonly entityService: EntityService;
  private readonly relationshipService: RelationshipService;
  private readonly searchService: SearchService;
  private readonly noteService?: NoteAppender;
  private readonly sessionService?: SessionNoteLookup;

  constructor(deps: ChatEnrichmentDependencies) {
    this.entityService = deps.entityService;
    this.relationshipService = deps.relationshipService;
    this.searchService = deps.searchService;
    this.noteService = deps.noteService;
    this.sessionService = deps.sessionService;
  }

  /**
   * Extract enrichment proposals from a follow-up message for a target entity.
   * Stages the result for later confirmation.
   */
  async extractEnrichment(
    message: string,
    targetEntityId: string
  ): Promise<ServiceResult<EnrichmentResult>> {
    try {
      const entityResult = await this.entityService.getEntity(targetEntityId);
      const currentEntity = entityResult.success ? entityResult.data : null;

      const updates = this.parseFieldUpdates(message, currentEntity);
      const relations = await this.parseRelationProposals(
        message,
        targetEntityId
      );

      const result: EnrichmentResult = {
        enrichment_id: randomUUID(),
        target_entity_id: targetEntityId,
        target_entity_name: currentEntity?.name,
        updates,
        relations,
      };

      // Only stage if there are actual proposals
      if (updates.length > 0 || relations.length > 0) {
        stagedEnrichments.set(result.enrichment_id, result);
      }

      return { success: true, data: result };
    } catch (error) {
      logger.error('ChatEnrichmentService: extractEnrichment failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Enrichment extraction failed',
      };
    }
  }

  /**
   * Parse field updates (title, email, phone, url) from a message.
   */
  private parseFieldUpdates(
    message: string,
    currentEntity: any
  ): FieldUpdate[] {
    const props = currentEntity?.properties ?? currentEntity ?? {};
    const parsers: Array<[string, (m: string) => string | null]> = [
      ['title', parseTitle],
      ['email', parseEmail],
      ['phone', parsePhone],
      ['url', parseUrl],
    ];
    const updates: FieldUpdate[] = [];
    for (const [field, parser] of parsers) {
      const proposed = parser(message);
      if (proposed) {
        updates.push({
          field,
          current_value: props[field],
          proposed_value: proposed,
        });
      }
    }
    return updates;
  }

  private async parseRelationProposals(
    message: string,
    targetEntityId: string
  ): Promise<RelationProposal[]> {
    return parseRelations(message, targetEntityId, this.searchService);
  }

  /**
   * Apply a staged enrichment result: update entity fields and create relations.
   *
   * P-6: before each field update we re-fetch the entity and compare the
   * freshly-read value to the `current_value` recorded at staging time.
   * If the field was edited elsewhere in the meantime, the whole
   * enrichment is rejected with drift details so the caller can show
   * the fresh values and let the user re-decide. The staged enrichment
   * is intentionally left in place on drift so the UI can re-render it.
   *
   * P-4: relation proposals with no resolved `target_entity_id` (i.e.
   * the company did not already exist when we staged) create the
   * company entity first, then the relation.
   *
   * P-5: when the session has an `event_note_path` registered, any
   * newly-created entity is appended to that note. This wires FR-AC9
   * ("also met James at the dinner" extends the existing event note).
   */
  async applyEnrichment(
    enrichmentId: string,
    targetEntityId: string,
    sessionId?: string
  ): Promise<ServiceResult<void> & { drift?: EnrichmentDriftDetail[] }> {
    try {
      const enrichment = stagedEnrichments.get(enrichmentId);
      if (!enrichment) {
        return { success: false, error: 'Enrichment not found or expired' };
      }

      // P-3 confused-deputy guard. The caller supplies targetEntityId; it
      // MUST match the entity that was staged. Without this check, a
      // renderer bug (or malicious call) can apply enrichment updates —
      // titles, emails, phones — to an arbitrary other contact.
      if (enrichment.target_entity_id !== targetEntityId) {
        logger.warn('ChatEnrichmentService: targetEntityId mismatch', {
          enrichmentId,
          staged: enrichment.target_entity_id,
          supplied: targetEntityId,
        });
        return {
          success: false,
          error: 'targetEntityId does not match the staged enrichment',
        };
      }

      if (enrichment.updates.length > 0) {
        const fieldResult = await this.applyFieldUpdates(
          enrichment,
          targetEntityId,
          enrichmentId
        );
        if (fieldResult) return fieldResult;
      }

      const relResult = await applyRelations(
        enrichment,
        targetEntityId,
        this.entityService,
        this.relationshipService
      );

      if (relResult.error) {
        // Field updates (if any) already landed — we don't roll them
        // back because there's no transactional story for the cross-
        // service update+relation write today. Surface the relation
        // failure so the UI can show a real error state; keep the
        // staged enrichment so a retry can complete the relation half.
        return { success: false, error: relResult.error };
      }

      await appendToEventNote(
        sessionId,
        relResult.newlyCreated,
        this.noteService,
        this.sessionService
      );

      stagedEnrichments.delete(enrichmentId);
      return { success: true };
    } catch (error) {
      logger.error('ChatEnrichmentService: applyEnrichment failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to apply enrichment',
      };
    }
  }

  /**
   * P-6 drift detection + field write. Returns a drift response when
   * any staged field no longer matches the fresh value, otherwise
   * applies the update and returns undefined (meaning "continue").
   *
   * TOCTOU note (Epic 38 review, finding #8): the KG service layer
   * does not expose transactional update today, so the sequence is
   * read → compare → write. To narrow the race window, we re-read
   * and re-compare a second time immediately before the write. If a
   * concurrent writer mutates the entity between the two reads we
   * catch it and bail with a drift error. Full transactional
   * protection would require a version column on `entities` (tracked
   * as a separate follow-up, beyond the scope of this review patch).
   */
  private async applyFieldUpdates(
    enrichment: EnrichmentResult,
    targetEntityId: string,
    enrichmentId: string
  ): Promise<
    (ServiceResult<void> & { drift?: EnrichmentDriftDetail[] }) | undefined
  > {
    const readFreshProps = async (): Promise<Record<string, unknown>> => {
      const res = await this.entityService.getEntity(targetEntityId);
      const ent = res.success ? res.data : null;
      return (ent?.properties ?? ent ?? {}) as Record<string, unknown>;
    };

    const checkDrift = async (
      label: string
    ): Promise<
      | { success: false; error: string; drift: EnrichmentDriftDetail[] }
      | undefined
    > => {
      const freshProps = await readFreshProps();
      const drift = detectDrift(enrichment.updates, freshProps);
      if (drift.length === 0) return undefined;
      logger.info(`ChatEnrichmentService: drift detected (${label})`, {
        enrichmentId,
        fields: drift.map((d) => d.field),
      });
      return {
        success: false,
        error: 'Enrichment values drifted since staging',
        drift,
      };
    };

    // Initial check (before any external IO so we can fail fast).
    const driftResult = await checkDrift('initial');
    if (driftResult) return driftResult;

    // Narrow the TOCTOU window: re-check immediately before the write.
    // A concurrent writer slipping between the two reads is caught
    // instead of silently overwritten. Full protection would need a
    // version column on `entities` — tracked as a separate follow-up.
    const driftResult2 = await checkDrift('pre-write');
    if (driftResult2) return driftResult2;

    const updateData: Record<string, any> = {};
    for (const update of enrichment.updates) {
      updateData[update.field] = update.proposed_value;
    }
    const updateResult = await this.entityService.updateEntity(
      targetEntityId,
      updateData
    );
    if (!updateResult.success) {
      // Don't continue to relation creation — we'd orphan new companies
      // under a failed write. Propagate so the UI can show a real
      // error; keep the staged enrichment so the user can retry.
      logger.warn('ChatEnrichmentService: entity update failed', {
        error: updateResult.error,
      });
      return {
        success: false,
        error: updateResult.error ?? 'Failed to update entity',
      };
    }
    return undefined;
  }

  // -- Extraction helpers (thin delegators to ChatEnrichmentParsers) --
  extractTitle = parseTitle;
  extractCompany = parseCompany;
  extractEmail = parseEmail;
  extractPhone = parsePhone;
  extractUrl = parseUrl;
}

// detectDrift + normalizeValue extracted to ./ChatEnrichmentParsers.
