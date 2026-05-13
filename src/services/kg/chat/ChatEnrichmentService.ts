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

/**
 * Title/role patterns: "CEO of X", "is a VP", "works as PM"
 *
 * P-15 note: the "is/as + noun + at/of/for" pattern is kept narrow —
 * the trailing preposition is required so "he is happy at home"
 * doesn't capture "happy" as a title. The direct-title pattern only
 * matches known exec / IC titles so generic adjectives ("is the
 * best") never match.
 */
const TITLE_PATTERNS = [
  // P-15: the leading capital letter requirement is enforced WITHOUT the
  // /i flag on this pattern — otherwise "he is happy at home" captures
  // "happy" as a title. `is/as` case still allowed to vary via explicit
  // alternation.
  /\b(?:[Ii]s|[Aa]s)\s+(?:a|an|the|A|An|The)?\s*([A-Z][A-Za-z\s&/-]+?)(?:\s+(?:at|of|for)\s+)/,
  /\b(?:CEO|CTO|CFO|COO|VP|SVP|EVP|Director|Manager|Engineer|Designer|Founder|Partner|Head|Lead|Principal)\b/i,
  /\btitle\s*(?:is|:)\s*(.+?)(?:\.|,|$)/i,
];

/** Company patterns: "at X", "of X", "for X", "works at X" */
const COMPANY_PATTERNS = [
  /\b(?:at|of|for|works?\s+(?:at|for))\s+([A-Z][A-Za-z0-9\s&.'-]+?)(?:\.|,|$)/i,
  /\bcompany\s*(?:is|:)\s*(.+?)(?:\.|,|$)/i,
];

/** Email pattern */
const EMAIL_PATTERN = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;

/**
 * Phone pattern.
 *
 * P-15: the original `[\d\s()-]{7,}` happily matched "12 345 (01) abc"
 * in unrelated copy because it only required 7+ characters from the
 * set, not 7+ *digits*. The tightened form requires at least 7 digits
 * total across the span (counted via a post-match digit tally) and
 * drops the capture to a simple span; callers should normalise.
 */
const PHONE_PATTERN = /(\+?(?:[\d][\s()-]?){7,})/;
const PHONE_MIN_DIGITS = 7;

/** URL pattern */
const URL_PATTERN = /(https?:\/\/[^\s,]+)/i;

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

/**
 * Drift result surfaced when a field's current value changed between
 * staging and applying. The staged enrichment is preserved so the
 * caller can re-present it with the fresh values.
 */
export interface EnrichmentDriftDetail {
  field: string;
  staged_current_value?: string;
  fresh_current_value?: string;
}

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
    const updates: FieldUpdate[] = [];
    const props = currentEntity?.properties ?? currentEntity ?? {};

    const title = this.extractTitle(message);
    if (title) {
      updates.push({
        field: 'title',
        current_value: props.title,
        proposed_value: title,
      });
    }

    const email = this.extractEmail(message);
    if (email) {
      updates.push({
        field: 'email',
        current_value: props.email,
        proposed_value: email,
      });
    }

    const phone = this.extractPhone(message);
    if (phone) {
      updates.push({
        field: 'phone',
        current_value: props.phone,
        proposed_value: phone,
      });
    }

    const url = this.extractUrl(message);
    if (url) {
      updates.push({
        field: 'url',
        current_value: props.url,
        proposed_value: url,
      });
    }

    return updates;
  }

  /**
   * Parse relation proposals (company works_at) from a message.
   */
  private async parseRelationProposals(
    message: string,
    targetEntityId: string
  ): Promise<RelationProposal[]> {
    const relations: RelationProposal[] = [];

    const companyName = this.extractCompany(message);
    if (companyName) {
      const proposal = await this.resolveCompanyRelation(
        companyName,
        targetEntityId
      );
      if (proposal) {
        relations.push(proposal);
      }
    }

    return relations;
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

      const newlyCreated = await this.applyRelationProposals(
        enrichment,
        targetEntityId
      );

      await this.maybeAppendToEventNote(sessionId, newlyCreated);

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
   */
  private async applyFieldUpdates(
    enrichment: EnrichmentResult,
    targetEntityId: string,
    enrichmentId: string
  ): Promise<
    (ServiceResult<void> & { drift?: EnrichmentDriftDetail[] }) | undefined
  > {
    const freshResult = await this.entityService.getEntity(targetEntityId);
    const freshEntity = freshResult.success ? freshResult.data : null;
    const freshProps = freshEntity?.properties ?? freshEntity ?? {};

    const drift = detectDrift(enrichment.updates, freshProps);
    if (drift.length > 0) {
      logger.info('ChatEnrichmentService: drift detected, re-staging', {
        enrichmentId,
        fields: drift.map((d) => d.field),
      });
      return {
        success: false,
        error: 'Enrichment values drifted since staging',
        drift,
      };
    }

    const updateData: Record<string, any> = {};
    for (const update of enrichment.updates) {
      updateData[update.field] = update.proposed_value;
    }
    const updateResult = await this.entityService.updateEntity(
      targetEntityId,
      updateData
    );
    if (!updateResult.success) {
      logger.warn('ChatEnrichmentService: entity update failed', {
        error: updateResult.error,
      });
    }
    return undefined;
  }

  /**
   * P-4: for each relation, resolve or create the target entity, then
   * create the relation. Returns the list of newly-created entities so
   * the caller can wire the FR-AC9 note-append hook.
   */
  private async applyRelationProposals(
    enrichment: EnrichmentResult,
    targetEntityId: string
  ): Promise<Array<{ entity_id: string; name: string }>> {
    const newlyCreated: Array<{ entity_id: string; name: string }> = [];
    for (const rel of enrichment.relations) {
      let targetId = rel.target_entity_id;
      if (!targetId) {
        const created = await this.createMissingTarget(rel);
        if (!created) continue;
        targetId = created.entity_id;
        newlyCreated.push(created);
      }
      if (!targetId) continue;
      await this.relationshipService.createRelation({
        from: targetEntityId,
        to: targetId,
        type: rel.relation_type,
      });
    }
    return newlyCreated;
  }

  private async createMissingTarget(
    rel: RelationProposal
  ): Promise<{ entity_id: string; name: string } | null> {
    try {
      const created = await this.entityService.createEntity(
        rel.target_entity_type,
        { name: rel.target_entity_name }
      );
      if (created.success && created.data?.id) {
        return {
          entity_id: created.data.id,
          name: rel.target_entity_name,
        };
      }
      logger.warn('ChatEnrichmentService: create-new entity failed', {
        type: rel.target_entity_type,
        name: rel.target_entity_name,
        error: created.error,
      });
      return null;
    } catch (error) {
      logger.warn('ChatEnrichmentService: create-new entity threw', {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  /**
   * P-5 FR-AC9: append newly-created entities to the session's event
   * note when one is registered. All missing-dependency paths are
   * no-ops — the hook is intentionally best-effort.
   */
  private async maybeAppendToEventNote(
    sessionId: string | undefined,
    newlyCreated: Array<{ entity_id: string; name: string }>
  ): Promise<void> {
    if (
      !sessionId ||
      !this.noteService ||
      !this.sessionService ||
      newlyCreated.length === 0
    ) {
      return;
    }
    const notePath = this.sessionService.getEventNotePath(sessionId);
    if (!notePath) return;

    for (const c of newlyCreated) {
      const appendResult = await this.noteService.appendContactToNote(
        notePath,
        c
      );
      if (!appendResult.success) {
        logger.warn('ChatEnrichmentService: note append failed', {
          notePath,
          entity_id: c.entity_id,
          error: appendResult.error,
        });
      }
    }
  }

  // -- Extraction helpers --

  extractTitle(message: string): string | null {
    // Check "title is X" first (most explicit)
    const titleIsMatch = TITLE_PATTERNS[2].exec(message);
    if (titleIsMatch) {
      return titleIsMatch[1].trim();
    }

    // Check for direct CEO/CTO etc.
    const directMatch = TITLE_PATTERNS[1].exec(message);
    if (directMatch) {
      return directMatch[0];
    }

    // Check "is a [title] at/of"
    const isAMatch = TITLE_PATTERNS[0].exec(message);
    if (isAMatch) {
      return isAMatch[1].trim();
    }

    return null;
  }

  extractCompany(message: string): string | null {
    for (const pattern of COMPANY_PATTERNS) {
      const match = pattern.exec(message);
      if (match) {
        return match[1].trim();
      }
    }
    return null;
  }

  extractEmail(message: string): string | null {
    const match = EMAIL_PATTERN.exec(message);
    return match ? match[1] : null;
  }

  extractPhone(message: string): string | null {
    const match = PHONE_PATTERN.exec(message);
    if (!match) return null;
    // P-15: require PHONE_MIN_DIGITS real digits in the matched span so
    // separator-heavy false positives like "12 (34) 56" are rejected.
    const digitCount = match[1].replace(/\D/g, '').length;
    if (digitCount < PHONE_MIN_DIGITS) return null;
    return match[1].trim();
  }

  extractUrl(message: string): string | null {
    const match = URL_PATTERN.exec(message);
    return match ? match[1] : null;
  }

  /**
   * Search for an existing company entity; propose works_at relation.
   */
  private async resolveCompanyRelation(
    companyName: string,
    _targetEntityId: string
  ): Promise<RelationProposal | null> {
    try {
      const searchResult = await this.searchService.semanticSearch({
        query: companyName,
        entity_types: ['Company'],
        limit: 1,
      });

      if (
        searchResult.success &&
        searchResult.data &&
        searchResult.data.length > 0
      ) {
        const hit = searchResult.data[0];
        const entityId = hit.entity_id ?? hit.id;
        return {
          relation_type: 'works_at',
          target_entity_type: 'Company',
          target_entity_name: hit.name ?? companyName,
          target_entity_id: entityId,
          action: 'create-relation',
        };
      }

      // No existing company found -- propose creation
      return {
        relation_type: 'works_at',
        target_entity_type: 'Company',
        target_entity_name: companyName,
        action: 'create-relation',
      };
    } catch (error) {
      logger.warn('ChatEnrichmentService: company search failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        relation_type: 'works_at',
        target_entity_type: 'Company',
        target_entity_name: companyName,
        action: 'create-relation',
      };
    }
  }
}

/**
 * Treat null, undefined, and empty string as equivalent for drift
 * compare. Entity properties we compare are always strings/numbers in
 * practice, but the type is `unknown` — guard non-primitives so they
 * don't coerce into the useless `"[object Object]"` form (Sonar
 * flagged this as a maintainability smell).
 */
function normalizeValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  // Non-primitive: canonicalise via JSON so objects/arrays still have
  // a stable string form for drift comparison, and never collapse to
  // "[object Object]".
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
}

/**
 * P-6: compare each staged `current_value` against the freshly-read
 * property. Returns one detail entry per drifted field, or empty if
 * the staged view still matches reality.
 */
function detectDrift(
  updates: FieldUpdate[],
  freshProps: Record<string, unknown>
): EnrichmentDriftDetail[] {
  const drift: EnrichmentDriftDetail[] = [];
  for (const update of updates) {
    const freshValue = freshProps[update.field];
    const stagedCurrent = update.current_value;
    if (normalizeValue(freshValue) !== normalizeValue(stagedCurrent)) {
      drift.push({
        field: update.field,
        staged_current_value: stagedCurrent,
        // Reuse the same normalizer the comparison used so non-string
        // property values don't surface as "[object Object]" in the UI
        // drift report. Normalizer returns '' for null/undefined, which
        // we map back to undefined to preserve the "no prior value"
        // signal.
        fresh_current_value:
          freshValue == null ? undefined : normalizeValue(freshValue),
      });
    }
  }
  return drift;
}
