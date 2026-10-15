// SPDX-License-Identifier: EUPL-1.2
/**
 * GapAnalysisService (Epic 49, Story 49.1) — deterministic per-contact
 * "honest absence" analysis.
 *
 * Returns a structured list of `GapSignal`s naming what the Knowledge Graph
 * does NOT know for a contact (missing email/phone/company/role/LinkedIn,
 * stale interaction, orphan). Computed entirely from graph state — NO LLM/AI
 * provider is touched (NFR-GA1/GA5). It never invents a value; it only points
 * to where a value should exist.
 *
 * Single source of truth for the Electron "Profile Gaps" panel (Stories
 * 49.3/49.5) and the MCP `gap-analysis` tool (Story 32.8). It reads only
 * `getEntity` and `getEntityRelations`, both present in the MCP
 * `ServiceContainer`, so Story 32.8 can construct it headlessly. The narrowed
 * dependency types leave no AI provider in reach — the compile-time guarantee
 * of determinism.
 */

import type { Entity, EntityService } from '../EntityService.types';
import type {
  Relation,
  RelationshipService,
} from '../RelationshipService.types';
import type {
  GapSignal,
  GapType,
  GapAnalysisOptions,
} from '../IntelligenceService.types';
import { isContact } from '../entityType';
import {
  RECENCY_HALF_LIFE_DAYS,
  MS_PER_DAY,
} from '../integrations/recencyConstants';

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

/** Parse a timestamp to epoch ms, or null when absent/unparseable. */
function toMs(value: string | Date | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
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

export class GapAnalysisService {
  constructor(
    private readonly entityService: GapEntityReader,
    private readonly relationshipService: GapRelationReader
  ) {}

  /**
   * Compute the gap signals for one contact. Returns an empty array for a
   * non-Contact or a missing/soft-deleted entity. Throws when a lookup fails,
   * so a read error is never reported as gaps (or as their absence); callers
   * wrap in `safeExecute` for the `ServiceResult` envelope.
   */
  async analyze(
    entityId: string,
    options?: GapAnalysisOptions
  ): Promise<GapSignal[]> {
    const entityResult = await this.entityService.getEntity(entityId);
    if (!entityResult.success) {
      throw new Error(entityResult.error ?? 'getEntity failed');
    }
    const entity = entityResult.data;
    if (!entity || !isContact(entity)) return [];

    const properties = this.parseProperties(entity);
    const relations = await this.loadCurrentRelations(entityId);
    const stalenessDays = options?.staleness_days ?? RECENCY_HALF_LIFE_DAYS;

    const signals: (GapSignal | null)[] = [
      this.checkOrphan(entityId, relations),
      this.checkMissingEmail(entityId, properties, relations),
      this.checkMissingPhone(entityId, properties, relations),
      this.checkMissingLinkedin(entityId, properties, relations),
      this.checkCompanyRole(entityId, properties, relations),
      this.checkStaleInteraction(entity, relations, stalenessDays),
    ];

    return signals
      .filter((s): s is GapSignal => s !== null)
      .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  }

  // ---- data loading -------------------------------------------------------

  /** Parse entity.properties (a raw row may still carry it as a JSON string). */
  private parseProperties(entity: Entity): Record<string, any> {
    const raw: unknown = entity.properties;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) || {};
      } catch {
        return {};
      }
    }
    return (raw as Record<string, any>) || {};
  }

  /** All current relations touching the contact (either direction). */
  private async loadCurrentRelations(entityId: string): Promise<Relation[]> {
    const result = await this.relationshipService.getEntityRelations(
      entityId,
      'both'
    );
    if (!result.success) {
      throw new Error(result.error ?? 'getEntityRelations failed');
    }
    return (result.data ?? []).filter((r) => r.is_current !== false);
  }

  /**
   * Latest interaction (epoch ms), or null if the contact has never had one:
   * the later of `entities.last_interaction_at` and the newest note.
   *
   * `last_interaction_at` holds Gmail, Calendar (meeting start time) and MCP
   * interactions, maintained by `ContactInteractionRepository.recordInteraction`
   * and read by `EngagementSuggestionService`, so the gap and the reconnect
   * suggestions agree. Notes never reach `contact_interactions`, so `has_note`
   * relations are read directly; a note's relation is created with the note.
   * `participated_in` is not read: its `created_at` is the calendar sync time.
   * Meetings synced before Story 55.4 (2026-07-13) never reached
   * `last_interaction_at`; they are all older than the default window.
   */
  private latestInteractionMs(
    entity: Entity,
    relations: Relation[]
  ): number | null {
    let latest = toMs(entity.last_interaction_at);
    for (const r of relations) {
      if (r.relation_type !== 'has_note' || r.from_entity_id !== entity.id) {
        continue;
      }
      const noteMs = toMs(r.created_at);
      if (noteMs !== null && (latest === null || noteMs > latest)) {
        latest = noteMs;
      }
    }
    return latest;
  }

  // ---- gap rules (each returns GapSignal | null) --------------------------

  private hasRelationType(
    entityId: string,
    relations: Relation[],
    type: string
  ): boolean {
    return relations.some(
      (r) => r.relation_type === type && r.from_entity_id === entityId
    );
  }

  private isNonEmptyArray(value: unknown): boolean {
    return Array.isArray(value) && value.length > 0;
  }

  /** orphan — contact has zero relations of any kind (matches crm-summary intent). */
  private checkOrphan(
    entityId: string,
    relations: Relation[]
  ): GapSignal | null {
    if (relations.length > 0) return null;
    return this.signal(
      entityId,
      'orphan',
      'This contact has no relationships of any kind.',
      'Link this contact to a company, email, or interaction.'
    );
  }

  /** missing_email — absent in BOTH properties and relations (AC2 dual representation). */
  private checkMissingEmail(
    entityId: string,
    properties: Record<string, any>,
    relations: Relation[]
  ): GapSignal | null {
    const hasEmail =
      this.hasRelationType(entityId, relations, 'has_email') ||
      this.isNonEmptyArray(properties.emails) ||
      !!properties.email;
    if (hasEmail) return null;
    return this.signal(
      entityId,
      'missing_email',
      'No email address on file.',
      'Add an email address for this contact.'
    );
  }

  /** missing_phone — absent in BOTH properties and relations. */
  private checkMissingPhone(
    entityId: string,
    properties: Record<string, any>,
    relations: Relation[]
  ): GapSignal | null {
    const hasPhone =
      this.hasRelationType(entityId, relations, 'has_phone') ||
      this.isNonEmptyArray(properties.phones) ||
      !!properties.phone;
    if (hasPhone) return null;
    return this.signal(
      entityId,
      'missing_phone',
      'No phone number on file.',
      'Add a phone number for this contact.'
    );
  }

  /** missing_linkedin — no social-profile relation and no linkedin property. */
  private checkMissingLinkedin(
    entityId: string,
    properties: Record<string, any>,
    relations: Relation[]
  ): GapSignal | null {
    const hasLinkedin =
      this.hasRelationType(entityId, relations, 'has_social_profile') ||
      !!properties.linkedin_url ||
      !!properties.linkedin;
    if (hasLinkedin) return null;
    return this.signal(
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
  private checkCompanyRole(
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

    const hasRole =
      !!properties.job_title ||
      !!properties.title ||
      !!properties.current_position;
    const hasTypedCompany = !!properties.company || !!properties.company_id;

    if (hasRole || hasTypedCompany) {
      return this.signal(
        entityId,
        'missing_company_relation',
        'Has role or company details but is not linked to a company.',
        'Link this contact to their company.'
      );
    }
    return this.signal(
      entityId,
      'incomplete_role',
      'No role or company information.',
      'Add a job title and link a company.'
    );
  }

  /**
   * stale_interaction — the latest interaction is older than the staleness
   * window (default {@link RECENCY_HALF_LIFE_DAYS}). A contact that has never
   * had one is stale only once it has existed longer than the window. A future
   * timestamp is an upcoming meeting, so the contact is fresh.
   */
  private checkStaleInteraction(
    entity: Entity,
    relations: Relation[],
    stalenessDays: number
  ): GapSignal | null {
    const now = Date.now();
    const lastMs = this.latestInteractionMs(entity, relations);

    if (lastMs === null) {
      const addedMs = toMs(entity.created_at);
      if (addedMs !== null && (now - addedMs) / MS_PER_DAY <= stalenessDays) {
        return null;
      }
      return this.signal(
        entity.id,
        'stale_interaction',
        'No interactions (email, meeting, or note) recorded yet.',
        'Reach out, or log a note about your last conversation.'
      );
    }

    const daysSince = Math.floor((now - lastMs) / MS_PER_DAY);
    if (daysSince <= stalenessDays) return null;
    return {
      ...this.signal(
        entity.id,
        'stale_interaction',
        `Last interaction was ${daysSince} days ago.`,
        'Reach out and log a fresh interaction.'
      ),
      days_since: daysSince,
    };
  }

  /** Build a deterministic GapSignal (confidence 1.0; severity from the table). */
  private signal(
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
}
