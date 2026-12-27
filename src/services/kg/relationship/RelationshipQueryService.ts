// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import {
  agentScopedEntitySql,
  type AgentReadScope,
} from '../../../types/kg/agentReadScope';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { batchCheckRelationExists } from './helpers/batchCheckRelationExists';
import { sqliteToBool } from '../../../utils/sqliteBooleans';
import { RelationRepository } from '../../../repositories/RelationRepository';
import { readOnboardingGraph } from './helpers/readOnboardingGraph';

// Import types from RelationshipService.types
import type {
  RelationType,
  GraphEdgeRelation,
  ContactPersonRelation,
  EmploymentAsOf,
  ContactAtCompany,
  OnboardingGraphSnapshot,
} from '../RelationshipService.types';

/**
 * Story 56.2 (FR-AR40) — point-in-time `works_at` predicate over the Story 56.1
 * indexed generated columns `works_at_start_date` / `works_at_end_date`
 * (json_extract of `$.start_date` / `$.end_date`; ADR-015).
 *
 * - Effective end = `COALESCE(works_at_end_date, valid_to)` (review D1): a role
 *   ended via the generic lifecycle (`RelationshipCRUDService.endRelation`, used
 *   by the LinkedIn job-change rotation and Apple-Contacts sync) sets the
 *   `valid_to`/`is_current` COLUMNS ONLY — the JSON `properties.end_date` the
 *   generated `works_at_end_date` reads stays unset (NULL). Coalescing to
 *   `valid_to` recovers that genuine tenure end, so the relation is INCLUDED for
 *   dates within `[start, valid_to]` and EXCLUDED after it. There is NO
 *   unconditional `is_current = 1` guard: that dropped such rows from EVERY asOf
 *   answer, even dates during their real tenure (data-loss-from-query). A truly
 *   soft-deleted row is still excluded by `deleted_at IS NULL`.
 * - Null `works_at_start_date` rows (dateless) are EXCLUDED (ADR-015 rule).
 * - Boundary params (review D4): the start bound is padded to end-of-day so a
 *   full-ISO start captured today is visible on its own date; a year- or
 *   month-only `works_at_end_date` is compared at its own granularity so a job
 *   ending "2022" stays active through all of 2022. The granularity branch reads
 *   the JSON column directly (not the COALESCE): `valid_to` from `endRelation` is
 *   always full-ISO, so only the JSON `works_at_end_date` is ever coarse. The
 *   `works_at_end_date != ''` guard keeps a malformed empty-string end (no
 *   writer persists one today) from reading as active-forever in this branch.
 *
 * The SELECT projects `COALESCE(works_at_end_date, valid_to) AS end_date` (not
 * the raw JSON column) so a row INCLUDED via the coalesced tenure end is
 * labelled with its real end date, and `is_current` derives false from it — a
 * lifecycle-ended role is never mislabelled "ongoing" (end_date null / current).
 *
 * Placeholders (in order): startUpper, date, date. The queries are driven by the
 * from/to_entity_id index; the date columns are post-filters, so this stays
 * index-backed, not a json_extract scan (NFR-AR5).
 */
export const EMPLOYMENT_ASOF_PREDICATE = `
  r.relation_type = 'works_at'
  AND r.deleted_at IS NULL
  AND r.works_at_start_date <= ?
  AND (
    COALESCE(r.works_at_end_date, r.valid_to) IS NULL
    OR COALESCE(r.works_at_end_date, r.valid_to) >= ?
    OR (
      r.works_at_end_date != ''
      AND length(r.works_at_end_date) <= 7
      AND r.works_at_end_date >= substr(?, 1, length(r.works_at_end_date))
    )
  )
`;

/** Pad a bare `YYYY-MM-DD` to end-of-day so same-day full-ISO starts match. */
function endOfDay(date: string): string {
  return date.length === 10 ? `${date}T23:59:59.999Z` : date;
}

interface EmploymentAsOfRow {
  relation_id: string;
  entity_id: string;
  entity_name: string | null;
  properties: string | null;
  start_date: string | null;
  end_date: string | null;
}

/** Parse a relation `properties` blob defensively — a corrupt row degrades to
 *  an empty object rather than failing the whole query (review P4). */
function safeParseProps(json: string | null): Record<string, unknown> {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** Employment `job_title`: CompanyRelationManager writes `title`; the
 *  LinkedIn-capture paths write `job_title` (the vocabulary split ADR-015
 *  records for dates). */
function parseJobTitle(propertiesJson: string | null): string | null {
  const props = safeParseProps(propertiesJson);
  const title = props.title ?? props.job_title;
  return typeof title === 'string' && title.length > 0 ? title : null;
}

function isCurrentEmployment(
  propertiesJson: string | null,
  endDate: string | null
): boolean {
  if (endDate != null) return false;
  // Explicit `is_current: false` in JSON wins over a null end date.
  return safeParseProps(propertiesJson).is_current !== false;
}

/**
 * Handles advanced query operations for relationships and entities.
 * Extracted from RelationshipService following the facade pattern.
 */
export class RelationshipQueryService extends BaseService {
  private readonly relationRepo: RelationRepository;

  constructor(db: IDatabaseAccess) {
    super('RelationshipQueryService', db as any);
    this.relationRepo = new RelationRepository(db);
  }

  protected async initializeService(): Promise<void> {
    // No special initialization needed
  }

  /**
   * Get relationship statistics and aggregations
   *
   * @example
   * const stats = await relationshipService.getRelationshipStats(contactId);
   * // { total: 15, byType: { has_email: 3, has_phone: 2, works_at: 1, ... }}
   */
  async getRelationshipStats(entityId: string): Promise<
    ServiceResult<{
      total: number;
      byType: Record<string, number>;
      incoming: number;
      outgoing: number;
    }>
  > {
    return safeExecute(
      async () => {
        return this.relationRepo.getRelationshipStats(entityId);
      },
      {
        service: this.serviceName,
        operation: 'getRelationshipStats',
      }
    );
  }

  /**
   * Find entities that have no relationships (orphaned)
   *
   * @example
   * // Find orphaned emails (not connected to any contact)
   * const orphans = await relationshipService.findOrphanedEntities('Email');
   */
  /**
   * Find distinct to_entity_ids reached from any of the given from_entity_ids
   * via the specified relation type. Used for orphan-cleanup workflows that
   * need to discover targets linked to a set of sources before those sources
   * are removed (e.g. discovering Company entities linked to a set of Contacts
   * before deleting the Contacts).
   *
   * Chunks the IN-clause inside RelationRepository to stay under SQLite's
   * 999-parameter limit.
   */
  async findToEntityIdsByFromIds(
    fromEntityIds: string[],
    relationType: string
  ): Promise<ServiceResult<string[]>> {
    return safeExecute(
      async () => {
        const ids = this.relationRepo.findToEntityIdsByFromIds(
          fromEntityIds,
          relationType
        );
        return [...ids];
      },
      {
        service: this.serviceName,
        operation: 'findToEntityIdsByFromIds',
      }
    );
  }

  /**
   * Filter the given entity IDs down to those still current AND with no
   * active incoming relation of the specified type. Returns the IDs that
   * are now orphans and can safely be deleted.
   */
  async findOrphanedEntityIds(
    candidateEntityIds: string[],
    relationType: string
  ): Promise<ServiceResult<string[]>> {
    return safeExecute(
      async () => {
        return this.relationRepo.findOrphanedEntityIds(
          candidateEntityIds,
          relationType
        );
      },
      {
        service: this.serviceName,
        operation: 'findOrphanedEntityIds',
      }
    );
  }

  async findOrphanedEntities(
    entityType?: string
  ): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        let query = `
          SELECT e.*
          FROM entities e
          WHERE e.is_current = 1
            AND e.deleted_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM relations r
              WHERE (r.from_entity_id = e.id OR r.to_entity_id = e.id)
                AND r.is_current = 1
                AND r.deleted_at IS NULL
            )
        `;

        const params: any[] = [];

        if (entityType) {
          query += ' AND e.type = ?';
          params.push(entityType);
        }

        query += ' ORDER BY e.created_at DESC';

        // Canonical IDatabaseAccess primitive — no raw better-sqlite3 handle.
        const rows = await this.db!.all(query, params);

        return rows.map((row) => this.rowToEntity(row));
      },
      {
        service: this.serviceName,
        operation: 'findOrphanedEntities',
      }
    );
  }

  /**
   * Find common connections between two entities
   * (Mutual friends, shared companies, etc.)
   *
   * @example
   * const common = await relationshipService.findCommonConnections(
   *   contact1Id,
   *   contact2Id,
   *   ['works_at', 'tagged_with']
   * );
   */
  async findCommonConnections(
    entity1Id: string,
    entity2Id: string,
    relationTypes?: (RelationType | string)[],
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        let query = `
          SELECT DISTINCT
            e.id,
            e.type,
            e.name,
            r1.relation_type as relation_type
          FROM relations r1
          JOIN relations r2 ON r1.to_entity_id = r2.to_entity_id AND r1.relation_type = r2.relation_type
          JOIN entities e ON e.id = r1.to_entity_id
          WHERE r1.from_entity_id = ?
            AND r2.from_entity_id = ?
            AND r1.is_current = 1
            AND r2.is_current = 1
            AND r1.deleted_at IS NULL
            AND r2.deleted_at IS NULL
            AND e.is_current = 1
            AND e.deleted_at IS NULL
        `;

        const params: any[] = [entity1Id, entity2Id];

        if (relationTypes && relationTypes.length > 0) {
          const placeholders = relationTypes.map(() => '?').join(',');
          query += ` AND r1.relation_type IN (${placeholders})`;
          params.push(...relationTypes);
        }

        // Story 72.5: the shared entity must be in the agent scope.
        if (agent_scope) query += ` AND ${agentScopedEntitySql('e')}`;

        // Canonical IDatabaseAccess primitive — no raw better-sqlite3 handle.
        return await this.db!.all(query, params);
      },
      {
        service: this.serviceName,
        operation: 'findCommonConnections',
      }
    );
  }

  /**
   * Lean edge-list query for the "show all" relationship graph view.
   *
   * Returns active relations touching any of the given entity ids (either
   * direction), projected down to only the fields the graph renderer
   * consumes — replaces the previous unbounded `relationDirectClient.query({})`
   * "load the entire relations table" pattern.
   *
   * @param entityIds - Entity ids (contacts/companies/tags) currently loaded
   *   by the graph view. Chunked internally to stay under SQLite's
   *   999-parameter limit.
   * @param limit - Hard cap on returned edges (default:
   *   RelationQueryRepository.GRAPH_EDGE_DEFAULT_LIMIT).
   */
  async getGraphEdges(
    entityIds: string[],
    limit?: number
  ): Promise<ServiceResult<GraphEdgeRelation[]>> {
    return safeExecute(
      async () => {
        return this.relationRepo.getGraphEdgesForEntities(entityIds, limit);
      },
      {
        service: this.serviceName,
        operation: 'getGraphEdges',
      }
    );
  }

  /**
   * Story 95.2 — the contact profile's person relations, both directions,
   * current and ended. See `RelationQueryRepository.listPersonRelationsForContact`.
   */
  async listPersonRelationsForContact(
    contactId: string
  ): Promise<ServiceResult<ContactPersonRelation[]>> {
    return safeExecute(
      async () => this.relationRepo.listPersonRelationsForContact(contactId),
      {
        service: this.serviceName,
        operation: 'listPersonRelationsForContact',
      }
    );
  }

  /**
   * Batch check if relationships exist (prevents N+1 queries)
   *
   * Uses new idx_relations_unique_active index for fast lookups.
   *
   * @param checks - Array of relationship triplets to check
   * @returns Set of existing relationship keys (format: "from:to:type")
   */
  async batchCheckRelationExists(
    checks: Array<{ from: string; to: string; type: string }>
  ): Promise<Set<string>> {
    return batchCheckRelationExists(this.db as IDatabaseAccess, checks);
  }

  /**
   * Convert database row to Entity object
   */
  private rowToEntity(row: any): any {
    const properties = row.properties ? JSON.parse(row.properties) : {};

    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties,
      embedding: row.embedding,
      confidence: row.confidence,
      source: row.source,
      source_metadata: properties.source_metadata,
      is_encrypted: Boolean(row.is_encrypted),
      encryption_key_id: row.encryption_key_id,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: sqliteToBool(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
      updated_by: row.updated_by,
    };
  }

  /**
   * Story 56.2 (FR-AR40) — the `works_at` relation(s) active for `contactId` on
   * `date`. Usually one; multiple only for genuinely concurrent roles. A date
   * before the first job → empty (not an error).
   *
   * @param contactId - the contact (`from_entity_id` of the works_at relation)
   * @param date - ISO date/timestamp compared against the 56.1 indexed
   *   `works_at_start_date` / `works_at_end_date` columns.
   */
  async employerAsOf(
    contactId: string,
    date: string
  ): Promise<ServiceResult<EmploymentAsOf[]>> {
    return safeExecute(
      async () => {
        const query = `
          SELECT
            r.id AS relation_id,
            r.to_entity_id AS entity_id,
            e.name AS entity_name,
            r.properties AS properties,
            r.works_at_start_date AS start_date,
            COALESCE(r.works_at_end_date, r.valid_to) AS end_date
          FROM relations r
          JOIN entities e ON e.id = r.to_entity_id
            AND e.is_current = 1 AND e.deleted_at IS NULL
          WHERE r.from_entity_id = ?
            AND ${EMPLOYMENT_ASOF_PREDICATE}
          ORDER BY r.works_at_start_date DESC
        `;
        const rows = (await this.db!.all(query, [
          contactId,
          endOfDay(date),
          date,
          date,
        ])) as EmploymentAsOfRow[];
        return rows.map((row) => ({
          relation_id: row.relation_id,
          company_id: row.entity_id,
          company_name: row.entity_name,
          job_title: parseJobTitle(row.properties),
          start_date: row.start_date,
          end_date: row.end_date,
          is_current: isCurrentEmployment(row.properties, row.end_date),
        }));
      },
      { service: this.serviceName, operation: 'employerAsOf' }
    );
  }

  /**
   * Story 56.2 (FR-AR40) — the contacts whose `works_at` at a company was active
   * on `date`, or (when `periodEnd` is given) overlapped the period
   * `[date, periodEnd]`. Interval-overlap semantics
   * `start <= periodEnd AND (end IS NULL OR end >= date)` — the same definition
   * Story 1.9 `doPeriodsOverlap` and Story 56.3's matcher use (one definition).
   *
   * @param companyId - the company (`to_entity_id` of the works_at relation)
   * @param date - ISO date; the point-in-time, or the START of the period
   * @param periodEnd - optional ISO date; the END of the period (defaults to `date`)
   */
  async contactsAtCompany(
    companyId: string,
    date: string,
    periodEnd?: string
  ): Promise<ServiceResult<ContactAtCompany[]>> {
    return safeExecute(
      async () => {
        const rangeEnd = periodEnd ?? date;
        const query = `
          SELECT
            r.id AS relation_id,
            r.from_entity_id AS entity_id,
            e.name AS entity_name,
            r.properties AS properties,
            r.works_at_start_date AS start_date,
            COALESCE(r.works_at_end_date, r.valid_to) AS end_date
          FROM relations r
          JOIN entities e ON e.id = r.from_entity_id
            AND e.is_current = 1 AND e.deleted_at IS NULL
          WHERE r.to_entity_id = ?
            AND ${EMPLOYMENT_ASOF_PREDICATE}
          ORDER BY r.works_at_start_date DESC
        `;
        const rows = (await this.db!.all(query, [
          companyId,
          endOfDay(rangeEnd),
          date,
          date,
        ])) as EmploymentAsOfRow[];
        return rows.map((row) => ({
          relation_id: row.relation_id,
          contact_id: row.entity_id,
          contact_name: row.entity_name,
          job_title: parseJobTitle(row.properties),
          start_date: row.start_date,
          end_date: row.end_date,
        }));
      },
      { service: this.serviceName, operation: 'contactsAtCompany' }
    );
  }

  /**
   * Story 93.2 — the onboarding graph pane's compact read: true contact and
   * organisation totals plus at most `limit` (≤ 10,000) contacts and
   * organisations in arrival order, and the current `works_at` rows between
   * them. See `readOnboardingGraph`.
   */
  async getOnboardingGraph(
    limit?: number
  ): Promise<ServiceResult<OnboardingGraphSnapshot>> {
    return safeExecute(
      () => readOnboardingGraph(this.db as IDatabaseAccess, limit),
      {
        service: this.serviceName,
        operation: 'getOnboardingGraph',
      }
    );
  }
}
