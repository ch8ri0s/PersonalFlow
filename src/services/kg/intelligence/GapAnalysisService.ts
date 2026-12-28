// SPDX-License-Identifier: EUPL-1.2
/**
 * GapAnalysisService (Epic 49, Story 49.1) — deterministic per-contact
 * "honest absence" analysis.
 *
 * Returns a structured list of `GapSignal`s naming what the Knowledge Graph
 * does NOT know for a contact (missing email/phone/company/role/LinkedIn,
 * stale interaction, orphan). Computed entirely from graph state — NO LLM/AI
 * provider is touched (NFR-GA5). It never invents a value; it only points
 * to where a value should exist.
 *
 * Single source of truth for the Electron "Profile Gaps" panel (Stories
 * 49.3/49.5) and the MCP `gap-analysis` tool (Story 32.8). It reads only
 * `getEntity` and `getEntityRelations`, both present in the MCP
 * `ServiceContainer`, so Story 32.8 can construct it headlessly; the
 * interaction and disposition (Story 49.4) readers are optional. The narrowed dependency types leave no AI
 * provider in reach — the compile-time guarantee of determinism.
 */

import type { Entity, EntityService } from '../EntityService.types';
import type { AgentReadScope } from '../../../types/kg/agentReadScopeToken';
import type {
  Relation,
  RelationshipService,
} from '../RelationshipService.types';
import type {
  GapSignal,
  GapType,
  GapAnalysisOptions,
} from '../IntelligenceService.types';
import type { LatestInteraction } from '../../../repositories/ContactInteractionRepository.types';
import { isContact } from '../entityType';
import {
  RECENCY_HALF_LIFE_DAYS,
  MS_PER_DAY,
} from '../integrations/recencyConstants';
import { ValidationError } from '../../../utils/errors';
import {
  KNOWN_PERSONALLY_RELATION_TYPE,
  USER_ENTITY_TYPE,
} from '../validation/personRelationRules';
import { GAP_ORDER, toMs } from './gapPrimitives';
import {
  applyGapSuppression,
  readDispositionContexts,
  type GapDispositionReader,
} from './gapDisposition';
import {
  hasEmail,
  hasLinkedin,
  hasPhone,
  hasRole,
  hasTypedCompany,
} from './gapPresence';
import * as hiddenGaps from './hiddenGaps';

export { GAP_ORDER, toMs } from './gapPrimitives';

/**
 * Deterministic severity table (Story 49.1 AC8 / 49.5 prioritization). The
 * returned array is sorted by this so consumers render/prioritize without
 * re-sorting.
 */
const SEVERITY_BY_GAP: Record<GapType, GapSignal['severity']> = {
  missing_email: 'high',
  orphan: 'high',
  missing_company_relation: 'medium',
  stale_interaction: 'medium',
  incomplete_role: 'medium',
  missing_phone: 'low',
  missing_linkedin: 'low',
};

const SEVERITY_RANK: Record<GapSignal['severity'], number> = {
  high: 0,
  medium: 1,
  low: 2,
};

type GapEntityReader = Pick<EntityService, 'getEntity'>;
type GapRelationReader = Pick<RelationshipService, 'getEntityRelations'>;

/**
 * Reads the newest `contact_interactions` row straight from SQLite. Optional so
 * the MCP container can build the service without it. When present it covers
 * the case `entities.last_interaction_at` cannot: `getEntity` may serve that
 * column from the entity cache, which interaction writers never invalidate.
 * It is read bounded by the future horizon: an unbounded "newest row" would be
 * a far-future row, discarded as corrupt, hiding every valid one behind it.
 * The same far-future row also bumps `last_interaction_at`, so without the
 * reader (MCP) that column is discarded and notes are the only fallback.
 */
export interface GapInteractionReader {
  getLatestInteraction(
    contactId: string,
    notAfter?: string
  ): LatestInteraction | null;
}

/** Validate the caller's staleness window; reject rather than guess. */
function resolveStalenessDays(options?: GapAnalysisOptions): number {
  const days = options?.staleness_days;
  if (days === undefined) return RECENCY_HALF_LIFE_DAYS;
  if (typeof days !== 'number' || !Number.isFinite(days) || days <= 0) {
    throw new ValidationError(
      'staleness_days must be a positive, finite number of days',
      { staleness_days: days }
    );
  }
  return days;
}

/**
 * A `works_at` is a current job unless it carries an end date or says
 * `is_current: false`. Employment currency lives in the relation's properties,
 * not the row flag — the same rule as `isCurrentEmployment` in
 * `RelationshipQueryService`.
 */
function isCurrentEmployment(
  properties: Record<string, unknown> | undefined
): boolean {
  if (properties?.end_date != null) return false;
  return properties?.is_current !== false;
}

/** Parse entity.properties (a raw row may still carry it as a JSON string). */
export function parseProperties(raw: unknown): Record<string, any> {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) || {};
    } catch {
      return {};
    }
  }
  return (raw as Record<string, any>) || {};
}

/**
 * The latest of the candidate timestamps (epoch ms) at or before `horizon`, or
 * null when none qualifies. Anything past the horizon is corrupt or
 * clock-skewed and ignored, so a stuck far-future value cannot hide a gap.
 */
export function latestOf(
  candidates: readonly (number | null)[],
  horizon: number
): number | null {
  const valid = candidates.filter(
    (ms): ms is number => ms !== null && ms <= horizon
  );
  return valid.length > 0 ? Math.max(...valid) : null;
}

/** Everything the gap rules read for one contact, already loaded. */
export interface GapEvaluationInput {
  entityId: string;
  /** A raw row may carry `created_at` as NULL; the stale rule reads only it. */
  entity: { created_at?: string | Date | null };
  properties: Record<string, any>;
  /** Current relations; presence rules read only the outgoing ones. */
  relations: Relation[];
  /** Whether any current relation touches the contact, either direction. */
  hasAnyRelation: boolean;
  /** Latest interaction (epoch ms), see {@link latestOf}. */
  lastMs: number | null;
  stalenessDays: number;
  now: number;
}

/**
 * The 49.1 gap rules over one contact's loaded inputs: pure and synchronous,
 * so `analyze` (one contact) and the graph-wide rollup (Story 49.2, every
 * contact bulk-loaded) share one definition. Sorted by severity, then
 * {@link GAP_ORDER}.
 */
export function evaluateGaps(input: GapEvaluationInput): GapSignal[] {
  const { entityId, properties, relations } = input;
  const signals: (GapSignal | null)[] = [
    checkOrphan(entityId, input.hasAnyRelation),
    checkMissingEmail(entityId, properties, relations),
    checkMissingPhone(entityId, properties, relations),
    checkMissingLinkedin(entityId, properties, relations),
    checkCompanyRole(entityId, properties, relations),
    checkStaleInteraction(input),
  ];

  return signals
    .filter((s): s is GapSignal => s !== null)
    .sort(
      (a, b) =>
        SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
        GAP_ORDER.indexOf(a.gap_type) - GAP_ORDER.indexOf(b.gap_type)
    );
}

// ---- gap rules (each returns GapSignal | null) ----------------------------

/** orphan — contact has zero relations of any kind, in either direction. */
function checkOrphan(
  entityId: string,
  hasAnyRelation: boolean
): GapSignal | null {
  if (hasAnyRelation) return null;
  return signal(
    entityId,
    'orphan',
    'This contact has no relationships of any kind.',
    'Link this contact to a company, email, or interaction.'
  );
}

/** missing_email — absent in BOTH properties and relations (AC2 dual representation). */
function checkMissingEmail(
  entityId: string,
  properties: Record<string, any>,
  relations: Relation[]
): GapSignal | null {
  if (hasEmail(entityId, properties, relations)) return null;
  return signal(
    entityId,
    'missing_email',
    'No email address on file.',
    'Add an email address for this contact.'
  );
}

/** missing_phone — absent in BOTH properties and relations. */
function checkMissingPhone(
  entityId: string,
  properties: Record<string, any>,
  relations: Relation[]
): GapSignal | null {
  if (hasPhone(entityId, properties, relations)) return null;
  return signal(
    entityId,
    'missing_phone',
    'No phone number on file.',
    'Add a phone number for this contact.'
  );
}

/** missing_linkedin — no LinkedIn social-profile relation and no linkedin property. */
function checkMissingLinkedin(
  entityId: string,
  properties: Record<string, any>,
  relations: Relation[]
): GapSignal | null {
  if (hasLinkedin(entityId, properties, relations)) return null;
  return signal(
    entityId,
    'missing_linkedin',
    'No LinkedIn profile linked.',
    'Find and link a LinkedIn profile for this contact.'
  );
}

/**
 * missing_company_relation vs incomplete_role — mutually exclusive (AC4).
 * Only a current `works_at` relation counts as a company link. Without one:
 * a role/title or a typed company name → missing_company_relation (link
 * this contact to their company); neither → incomplete_role.
 */
function checkCompanyRole(
  entityId: string,
  properties: Record<string, any>,
  relations: Relation[]
): GapSignal | null {
  const hasCurrentEmployer = relations.some(
    (r) =>
      r.relation_type === 'works_at' &&
      r.from_entity_id === entityId &&
      isCurrentEmployment(r.properties)
  );
  if (hasCurrentEmployer) return null;

  if (hasRole(properties) || hasTypedCompany(properties)) {
    return signal(
      entityId,
      'missing_company_relation',
      'Has role or company details but is not linked to a company.',
      'Link this contact to their company.'
    );
  }
  return signal(
    entityId,
    'incomplete_role',
    'No role or company information.',
    'Add a job title and link a company.'
  );
}

/**
 * stale_interaction — the latest interaction is more than the staleness
 * window (default {@link RECENCY_HALF_LIFE_DAYS}) whole days old. A contact
 * that has never had one is stale only once it has existed longer than the
 * window, counted the same way; with no usable `created_at` its age is
 * unknown, so no staleness is claimed.
 */
function checkStaleInteraction({
  entityId,
  entity,
  lastMs,
  stalenessDays,
  now,
}: GapEvaluationInput): GapSignal | null {
  if (lastMs === null) {
    const addedMs = toMs(entity.created_at);
    if (addedMs === null) return null;
    const daysSinceAdded = Math.floor((now - addedMs) / MS_PER_DAY);
    if (daysSinceAdded <= stalenessDays) return null;
    return signal(
      entityId,
      'stale_interaction',
      'No interactions (email, meeting, or note) recorded yet.',
      'Reach out, or log a note about your last conversation.'
    );
  }

  const daysSince = Math.floor((now - lastMs) / MS_PER_DAY);
  if (daysSince <= stalenessDays) return null;
  return {
    ...signal(
      entityId,
      'stale_interaction',
      `Last interaction was ${daysSince} days ago.`,
      'Reach out and log a fresh interaction.'
    ),
    days_since: daysSince,
  };
}

/** `properties` without `keys` (Story 72.5); the same object when none. */
function withoutKeys<T extends object>(
  properties: T,
  keys: readonly string[] | undefined
): T {
  if (!keys || keys.length === 0) return properties;
  return Object.fromEntries(
    Object.entries(properties).filter(([key]) => !keys.includes(key))
  ) as T;
}

/** Build a deterministic GapSignal (confidence 1.0; severity from the table). */
function signal(
  entityId: string,
  gapType: GapType,
  description: string,
  recommendedAction: string
): GapSignal {
  return {
    entity_id: entityId,
    gap_type: gapType,
    severity: SEVERITY_BY_GAP[gapType],
    description,
    recommended_action: recommendedAction,
    confidence: 1.0,
    days_since: null,
  };
}

export class GapAnalysisService {
  constructor(
    private readonly entityService: GapEntityReader,
    private readonly relationshipService: GapRelationReader,
    private readonly interactionReader?: GapInteractionReader,
    /**
     * Story 49.4: dismissals and snoozes. Optional like the interaction
     * reader, so the MCP container can build it over its own handle; without
     * it no gap is ever hidden.
     */
    private readonly dispositionReader?: GapDispositionReader
  ) {}

  /**
   * Compute the gap signals for one contact. Throws — never returns `[]` — for
   * an unknown, soft-deleted or non-Contact id, an invalid `staleness_days`,
   * or a failed lookup, so "no gaps" always means a real contact with nothing
   * missing. Callers wrap in `safeExecute` for the `ServiceResult` envelope.
   *
   * Dismissed and snoozed gaps (Story 49.4) are left out unless
   * `include_dismissed` is set, which keeps them annotated with their
   * `disposition`.
   */
  async analyze(
    entityId: string,
    options?: GapAnalysisOptions,
    agent_scope?: AgentReadScope
  ): Promise<GapSignal[]> {
    // AD-31 (Story 89.6): never a gap that points to a hidden source.
    return hiddenGaps.dropFrom(
      (await this.analyzeDetailed(entityId, options, agent_scope)).gaps
    );
  }

  /**
   * {@link analyze}, plus the latest interaction it read (epoch ms, or null),
   * which the disposition recorder needs to tell whether a `stale_interaction`
   * dismissal is still in force.
   */
  async analyzeDetailed(
    entityId: string,
    options?: GapAnalysisOptions,
    /** Story 72.5: an agent call reads only in-scope relations. */
    agent_scope?: AgentReadScope
  ): Promise<{ gaps: GapSignal[]; lastInteractionMs: number | null }> {
    const stalenessDays = resolveStalenessDays(options);

    const entityResult = await this.entityService.getEntity(entityId);
    if (!entityResult.success) {
      throw new Error(entityResult.error ?? 'getEntity failed');
    }
    const entity = entityResult.data;
    if (!entity) {
      throw new Error(`gapAnalysis: entity ${entityId} not found`);
    }
    if (!isContact(entity)) {
      throw new ValidationError('gapAnalysis applies to contacts only', {
        entity_id: entityId,
        type: entity.type,
      });
    }

    const relations = await this.loadCurrentRelations(entityId, agent_scope);
    const now = Date.now();
    const lastMs = await this.latestInteractionMs(
      entity,
      relations,
      now,
      stalenessDays
    );

    const signals = evaluateGaps({
      entityId,
      entity,
      properties: withoutKeys(
        parseProperties(entity.properties),
        options?.ignore_property_keys
      ),
      relations,
      hasAnyRelation: relations.length > 0,
      lastMs,
      stalenessDays,
      now,
    });

    // Story 49.4: one disposition read per call, not one per gap.
    const context = this.dispositionReader
      ? readDispositionContexts(this.dispositionReader, [entityId], now).get(
          entityId
        )
      : undefined;
    const gaps = applyGapSuppression({
      signals,
      context,
      lastInteractionMs: lastMs,
      now,
      includeDismissed: options?.include_dismissed === true,
    });
    return { gaps, lastInteractionMs: lastMs };
  }

  // ---- data loading -------------------------------------------------------

  /** All current relations touching the contact (either direction). */
  private async loadCurrentRelations(
    entityId: string,
    agent_scope?: AgentReadScope
  ): Promise<Relation[]> {
    const result = agent_scope
      ? await this.relationshipService.getEntityRelations(
          entityId,
          'both',
          agent_scope
        )
      : await this.relationshipService.getEntityRelations(entityId, 'both');
    if (!result.success) {
      throw new Error(result.error ?? 'getEntityRelations failed');
    }
    const current = (result.data ?? []).filter((r) => r.is_current !== false);
    return agent_scope
      ? current
      : this.withoutKnownPersonallyMarker(entityId, current);
  }

  /**
   * Story 95.3: the User → contact `knows` marker ("I know them") is a flag,
   * not a relationship, so it never clears `orphan`. The scoped read already
   * hides it (the User is outside every agent scope); this keeps the app's
   * answer equal to the agent's. Reads only incoming `knows` sources.
   */
  private async withoutKnownPersonallyMarker(
    entityId: string,
    relations: Relation[]
  ): Promise<Relation[]> {
    const markers = new Set<Relation>();
    for (const r of relations) {
      if (
        r.relation_type !== KNOWN_PERSONALLY_RELATION_TYPE ||
        r.to_entity_id !== entityId
      ) {
        continue;
      }
      const source = await this.entityService.getEntity(r.from_entity_id);
      if (source.success && source.data?.type === USER_ENTITY_TYPE) {
        markers.add(r);
      }
    }
    return markers.size === 0
      ? relations
      : relations.filter((r) => !markers.has(r));
  }

  /** Creation time of each note the contact owns (`has_note` → Note). */
  private async noteTimestamps(
    entityId: string,
    relations: Relation[]
  ): Promise<(number | null)[]> {
    const noteIds = relations
      .filter(
        (r) => r.relation_type === 'has_note' && r.from_entity_id === entityId
      )
      .map((r) => r.to_entity_id);
    const stamps: (number | null)[] = [];
    for (const noteId of noteIds) {
      const result = await this.entityService.getEntity(noteId);
      if (!result.success) {
        throw new Error(result.error ?? 'getEntity failed');
      }
      // A deleted note no longer evidences an interaction.
      if (result.data) stamps.push(toMs(result.data.created_at));
    }
    return stamps;
  }

  /**
   * Latest interaction (epoch ms), or null if the contact has never had one:
   * the latest of `entities.last_interaction_at`, the newest
   * `contact_interactions` row (when an interaction reader is wired), and the
   * creation time of the newest note.
   *
   * Both interaction reads count only recorded sources: the column and the
   * reader skip hidden-source rows (Gmail, Calendar — Story 89.5), so they
   * reflect what the user or an assistant (MCP) recorded. Notes never reach
   * `contact_interactions`, so they are read through `has_note`. A note is
   * dated by the Note entity itself, not by its relation: a merge re-creates
   * the relation, which would make an old note look new. `participated_in` is
   * not read: its `created_at` is the calendar sync time.
   *
   * A future timestamp is an upcoming meeting and counts as fresh, but only up
   * to one staleness window ahead. Anything later is treated as corrupt or
   * clock-skewed and ignored, so a stuck far-future value cannot hide a gap.
   *
   * This is deliberately NOT the reconnect-suggestion recency
   * (`EngagementSuggestionService`): that one also counts `last_verified_at`,
   * rejects every future signal, skips never-touched contacts and ignores
   * notes. The two share the 90-day constant, not the definition.
   */
  private async latestInteractionMs(
    entity: Entity,
    relations: Relation[],
    now: number,
    stalenessDays: number
  ): Promise<number | null> {
    const horizon = now + stalenessDays * MS_PER_DAY;
    return latestOf(
      [
        toMs(entity.last_interaction_at),
        toMs(
          this.interactionReader?.getLatestInteraction(
            entity.id,
            new Date(horizon).toISOString()
          )?.occurred_at
        ),
        ...(await this.noteTimestamps(entity.id, relations)),
      ],
      horizon
    );
  }
}
