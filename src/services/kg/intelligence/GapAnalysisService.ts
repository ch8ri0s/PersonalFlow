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
 * 49.3/49.5) and the MCP `gap-analysis` tool (Story 32.8). The constructor
 * depends ONLY on services present in the MCP `ServiceContainer`
 * (`db`, `entityService`, `relationshipService`) so Story 32.8 can construct it
 * headlessly — deliberately no `AIProviderManager`, whose absence is the
 * compile-time guarantee of determinism.
 */

import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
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

/** Relation row shape as returned by RelationshipServiceFacade (subset used here). */
interface RelationRow {
  relation_type: string;
  from_entity_id: string;
  to_entity_id: string;
  is_current?: boolean | number;
}

export class GapAnalysisService {
  constructor(
    private readonly db: IDatabaseAccess,
    private readonly entityService: any,
    private readonly relationshipService: any
  ) {}

  /**
   * Compute the gap signals for one contact. Returns an empty array for a
   * non-Contact or a missing/soft-deleted entity (never throws — callers wrap
   * in `safeExecute` for the `ServiceResult` envelope).
   */
  async analyze(
    entityId: string,
    options?: GapAnalysisOptions
  ): Promise<GapSignal[]> {
    const entityResult = await this.entityService.getEntity(entityId);
    const entity = entityResult?.data;
    if (!entity || !isContact(entity)) return [];

    const properties = this.parseProperties(entity);
    const relations = await this.loadCurrentRelations(entityId);
    const lastInteractionIso = await this.loadLastInteractionIso(entityId);
    const stalenessDays = options?.staleness_days ?? RECENCY_HALF_LIFE_DAYS;

    const signals: (GapSignal | null)[] = [
      this.checkOrphan(entityId, relations),
      this.checkMissingEmail(entityId, properties, relations),
      this.checkMissingPhone(entityId, properties, relations),
      this.checkMissingLinkedin(entityId, properties, relations),
      this.checkCompanyRole(entityId, properties, relations),
      this.checkStaleInteraction(entityId, lastInteractionIso, stalenessDays),
    ];

    return signals
      .filter((s): s is GapSignal => s !== null)
      .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  }

  // ---- data loading -------------------------------------------------------

  /** Parse entity.properties (EntityService may return it as a JSON string). */
  private parseProperties(entity: any): Record<string, any> {
    const raw = entity?.properties;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) || {};
      } catch {
        return {};
      }
    }
    return raw || {};
  }

  /** All current relations touching the contact (either direction). */
  private async loadCurrentRelations(entityId: string): Promise<RelationRow[]> {
    const result = await this.relationshipService.getEntityRelations(
      entityId,
      'both'
    );
    const rows: RelationRow[] = result?.data ?? [];
    return rows.filter((r) => r.is_current !== 0 && r.is_current !== false);
  }

  /**
   * Most-recent interaction timestamp (ISO), or null if the contact has never
   * had one. Reuses the canonical recency predicate from
   * `EntityCacheService.recalculateActivityFields`: `MAX(created_at)` over
   * Meeting/Call/Note entities reached via `participated_in`/`has_note`
   * relations. One targeted aggregate query (NFR-GA1 perf bar).
   */
  private async loadLastInteractionIso(
    entityId: string
  ): Promise<string | null> {
    const row = await this.db.get(
      `SELECT MAX(e.created_at) AS last_interaction
         FROM relations r
         JOIN entities e ON r.to_entity_id = e.id
        WHERE r.from_entity_id = ?
          AND r.relation_type IN ('participated_in', 'has_note')
          AND r.is_current = 1
          AND e.type IN ('Meeting', 'Call', 'Note')
          AND e.is_current = 1`,
      [entityId]
    );
    return row?.last_interaction ?? null;
  }

  // ---- gap rules (each returns GapSignal | null) --------------------------

  private hasRelationType(
    entityId: string,
    relations: RelationRow[],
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
    relations: RelationRow[]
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
    relations: RelationRow[]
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
    relations: RelationRow[]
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
    relations: RelationRow[]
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
   * Company present (works_at relation OR company property) → no gap.
   * Otherwise: has a role/title → missing_company_relation; no role → incomplete_role.
   */
  private checkCompanyRole(
    entityId: string,
    properties: Record<string, any>,
    relations: RelationRow[]
  ): GapSignal | null {
    const hasCompany =
      this.hasRelationType(entityId, relations, 'works_at') ||
      !!properties.company ||
      !!properties.company_id;
    if (hasCompany) return null;

    const hasRole =
      !!properties.job_title ||
      !!properties.title ||
      !!properties.current_position;

    if (hasRole) {
      return this.signal(
        entityId,
        'missing_company_relation',
        'Has a job title but is not linked to a company.',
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
   * stale_interaction — most recent interaction older than the staleness
   * window (default {@link RECENCY_HALF_LIFE_DAYS}), or none ever recorded.
   * The days-since value is included in the description (AC6).
   */
  private checkStaleInteraction(
    entityId: string,
    lastInteractionIso: string | null,
    stalenessDays: number
  ): GapSignal | null {
    if (lastInteractionIso === null) {
      return this.signal(
        entityId,
        'stale_interaction',
        'No interactions (meeting, call, or note) recorded yet.',
        'Log a meeting, call, or note to start tracking interactions.'
      );
    }
    const daysSince = Math.floor(
      (Date.now() - new Date(lastInteractionIso).getTime()) / MS_PER_DAY
    );
    if (daysSince <= stalenessDays) return null;
    return this.signal(
      entityId,
      'stale_interaction',
      `Last interaction was ${daysSince} days ago.`,
      'Reach out and log a fresh interaction.'
    );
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
    };
  }
}
