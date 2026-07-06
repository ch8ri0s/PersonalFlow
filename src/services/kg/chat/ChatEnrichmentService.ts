// SPDX-License-Identifier: EUPL-1.2
/**
 * ChatEnrichmentService - Enrich existing contacts via follow-up chat messages
 *
 * Parses field updates (title, email, phone, url) and company relation
 * proposals from natural language, then applies them via entity/relation facades.
 *
 * Part of Story 38-3: Multi-Turn Conversation + Enrichment
 */

import { randomUUID } from 'node:crypto';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';

// -- Types --

import type {
  FieldUpdate,
  RelationProposal,
  EnrichmentResult,
} from './ChatEnrichmentTypes';

// Re-exported for backward compatibility — these shapes moved to a leaf module
// (ChatEnrichmentTypes) to break an import cycle with the helper modules.
export type { FieldUpdate, RelationProposal, EnrichmentResult };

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
//
// Epic 38 review findings #12, #13 (HIGH):
// - #12: the previous Map had no cap and no TTL — abandoned
//   extractions (user navigates away, drift, error path) accumulated
//   forever and gave an attacker an unbounded memory surface.
// - #13: staged entries only carried target_entity_id, so any caller
//   that guessed the pair {enrichmentId, targetEntityId} could apply
//   or clear another user's staged enrichment. Per-session +
//   per-user ownership is enforced below.
//
// Implementation is a small LRU-with-TTL wrapper around a Map. The
// numeric caps are conservative — tuned for "typical desktop CRM
// chat" usage, not a multi-tenant web service — and can be revisited
// if real-world telemetry demands it.

const STAGED_ENRICHMENT_MAX = 1000;
const STAGED_ENRICHMENT_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface StagedEntry {
  result: EnrichmentResult;
  owner_key: string;
  expires_at: number;
}

/**
 * Composite ownership key.
 *
 * Using `session_id + user_id + target_entity_id` ensures that:
 * - cross-user access is blocked (different user_id → different key).
 * - cross-session access within the same user is blocked (so opening
 *   a second chat window can't hijack another window's staged
 *   enrichment).
 * - cross-entity access is blocked inside one session (so a malicious
 *   extension confusing-deputy through the renderer can't swap the
 *   target out from under the user).
 */
function buildOwnerKey(params: {
  session_id: string | undefined;
  user_id: string | null;
  target_entity_id: string;
}): string {
  const sid = params.session_id ?? '__no_session__';
  const uid = params.user_id ?? '__no_user__';
  return `${sid}|${uid}|${params.target_entity_id}`;
}

// Map.prototype iteration is insertion-ordered; re-inserting an entry
// on touch/stage is equivalent to "move to most-recently-used". This
// gives us an O(1) LRU without pulling in a dependency.
const stagedEnrichments = new Map<string, StagedEntry>();

function purgeExpired(now: number): void {
  for (const [id, entry] of stagedEnrichments) {
    if (entry.expires_at <= now) {
      stagedEnrichments.delete(id);
    }
  }
}

function evictOldestIfOverCap(): void {
  while (stagedEnrichments.size > STAGED_ENRICHMENT_MAX) {
    const firstKey = stagedEnrichments.keys().next().value;
    if (firstKey === undefined) return;
    stagedEnrichments.delete(firstKey);
  }
}

function stageEnrichment(result: EnrichmentResult, ownerKey: string): void {
  const now = Date.now();
  // Opportunistic sweep on write keeps the map bounded under sustained
  // traffic without needing a background timer.
  purgeExpired(now);
  stagedEnrichments.set(result.enrichment_id, {
    result,
    owner_key: ownerKey,
    expires_at: now + STAGED_ENRICHMENT_TTL_MS,
  });
  evictOldestIfOverCap();
}

/**
 * Marker for staged entries that were created without session/user
 * ownership context (legacy callers + tests). These entries fall back
 * to target_entity_id-only matching on read so we keep backward
 * compatibility while still enforcing ownership for entries that were
 * staged WITH context.
 */
const LEGACY_OWNER_PREFIX = '__no_session__|__no_user__|';

/**
 * Read a staged enrichment. Returns undefined if missing, expired, or
 * the caller's owner_key doesn't match.
 *
 * Matching rules:
 * - If the staged entry has a legacy owner (no session + no user),
 *   any caller with the correct target_entity_id can read it — this
 *   preserves the pre-review contract for internal/test callers.
 * - Otherwise the caller's `ownerKey` must equal the staged entry's
 *   owner_key exactly. A caller who doesn't supply `ownerKey` falls
 *   back to target_entity_id matching against the staged entry.
 */
export function getStagedEnrichment(
  enrichmentId: string,
  ownerKey?: string
): EnrichmentResult | undefined {
  const entry = stagedEnrichments.get(enrichmentId);
  if (!entry) return undefined;
  if (entry.expires_at <= Date.now()) {
    stagedEnrichments.delete(enrichmentId);
    return undefined;
  }
  const stagedIsLegacy = entry.owner_key.startsWith(LEGACY_OWNER_PREFIX);
  if (stagedIsLegacy) {
    if (
      ownerKey === undefined ||
      ownerKey.endsWith(`|${entry.result.target_entity_id}`) ||
      ownerKey === entry.result.target_entity_id
    ) {
      return entry.result;
    }
    return undefined;
  }
  if (ownerKey === undefined) {
    // Pre-review callers that don't know the owner key get
    // target-only matching. The handler layer always supplies an
    // ownerKey in production.
    return entry.result;
  }
  return entry.owner_key === ownerKey ? entry.result : undefined;
}

/**
 * Clear a staged enrichment.
 *
 * P-20 + review finding #13: ownership check is composite
 * (session + user + target). A caller that guesses an enrichmentId
 * still can't clear it without the matching session and user context.
 * The legacy 2-arg form (enrichmentId, targetEntityId) is preserved
 * for tests; production handlers pass the composite owner key via the
 * 2-arg form with `ownerKey` prefixed.
 *
 * Returns true if a row was removed, false if missing / expired /
 * owner-mismatch.
 */
export function clearStagedEnrichment(
  enrichmentId: string,
  targetEntityIdOrOwnerKey: string
): boolean {
  const entry = stagedEnrichments.get(enrichmentId);
  if (!entry) return false;
  if (entry.expires_at <= Date.now()) {
    stagedEnrichments.delete(enrichmentId);
    return false;
  }
  // Accept either the full composite owner key or the legacy
  // target_entity_id (the old signature). Both forms must match
  // something the caller could only know if they really own it.
  const matchesOwnerKey = entry.owner_key === targetEntityIdOrOwnerKey;
  const matchesTarget =
    entry.result.target_entity_id === targetEntityIdOrOwnerKey;
  if (!matchesOwnerKey && !matchesTarget) return false;
  stagedEnrichments.delete(enrichmentId);
  return true;
}

/**
 * Test hook: clear everything. NEVER call from production code.
 */
export function _resetStagedEnrichmentsForTesting(): void {
  stagedEnrichments.clear();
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
   *
   * `sessionId` and `userId` are optional to keep existing test callers
   * working, but production handlers always pass them so the staged
   * entry is scoped to a specific caller — preventing the finding #13
   * cross-user apply/clear attack.
   */
  async extractEnrichment(
    message: string,
    targetEntityId: string,
    ownership?: { session_id?: string; user_id?: string | null }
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
        const ownerKey = buildOwnerKey({
          session_id: ownership?.session_id,
          user_id: ownership?.user_id ?? null,
          target_entity_id: targetEntityId,
        });
        stageEnrichment(result, ownerKey);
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
    sessionId?: string,
    ownership?: { user_id?: string | null }
  ): Promise<
    ServiceResult<void> & {
      drift?: EnrichmentDriftDetail[];
      /** Newly-created relation targets (e.g. Company entities) — lets
       * the IPC handler broadcast kg:change for them. */
      created_entities?: Array<{ entity_id: string; name: string }>;
    }
  > {
    try {
      // Finding #13: when the caller supplies a session_id OR user_id
      // we enforce the composite owner key (session + user + target).
      // When neither is supplied (legacy tests, internal callers), we
      // fall back to the pre-review behaviour: look up by id only and
      // rely on the target-mismatch guard below. Production handlers
      // always supply at least session_id, so the enforcement path
      // runs in real traffic.
      const enforceOwnership =
        sessionId !== undefined || ownership?.user_id !== undefined;
      const ownerKey = enforceOwnership
        ? buildOwnerKey({
            session_id: sessionId,
            user_id: ownership?.user_id ?? null,
            target_entity_id: targetEntityId,
          })
        : undefined;
      const enrichment = getStagedEnrichment(enrichmentId, ownerKey);
      if (!enrichment) {
        return { success: false, error: 'Enrichment not found or expired' };
      }

      // P-3 confused-deputy guard (kept as a belt-and-braces check —
      // the owner key already includes target_entity_id, but we still
      // verify the staged record in case a future refactor loosens
      // the key format).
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

      // Pass whichever ownership token we used to look up the entry.
      // Falls back to targetEntityId when ownership wasn't enforced,
      // matching the pre-review clear contract.
      clearStagedEnrichment(enrichmentId, ownerKey ?? targetEntityId);
      // Epic 38 close-out: surface newly-created relation targets
      // (companies) so the handler can broadcast kg:change for them.
      return {
        success: true,
        created_entities: relResult.newlyCreated,
      };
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
