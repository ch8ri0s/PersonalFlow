// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityQueryBuilder - SQL Query Construction for Knowledge Graph
 *
 * Responsibilities:
 * - Build complex WHERE clauses from filters
 * - JSON property filtering with security validation
 * - Pagination and sorting
 * - Prepared statement caching
 */

import { DatabaseService as BaseServiceDB } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { logger } from '../../../utils/logger';
import { ValidationError } from '../../../utils/errors';
import { stalenessCutoffIso } from '../staleness/stalenessConstants';
import {
  agentScopedEntityIdSql,
  type AgentReadScope,
} from '../../../types/kg/agentReadScope';
import type {
  Entity,
  EntityType,
  EntityQueryFilter,
  EntityQueryOptions,
  EntityQueryResult,
} from '../../../types/kg';

export class EntityQueryBuilder extends BaseServiceDB {
  private readonly statementCache: Map<string, any> = new Map();

  // Security allowlists
  private readonly ALLOWED_JSON_PATHS = new Set([
    'first_name',
    'last_name',
    'email',
    'phone',
    'company_name',
    'job_title',
    'bio',
    'location',
    'website',
    'industry',
    'address',
    'title',
    'start_time',
    'end_time',
    'description',
    'key',
    'value',
    'category',
    'linkedin_url',
    'company',
    'headline',
    'profile_photo_url',
    'company_logo_url',
    'source',
    'provider',
    'status',
    // Calendar sync — Meeting entities store these camelCase (meetingEntity.ts);
    // findExistingMeeting dedups on the pair. Absent here, the filter was
    // silently dropped and every synced event matched the first Meeting row.
    'externalId',
    'calendarAccountId',
    // LinkedIn tab / capture-reconcile company lookup
    // (`findOrCreateCompany`) filters Company entities on `properties.name`.
    // Absent here, the filter was dropped and `{ type: Company, limit: 1 }`
    // reused the first company in the graph for every apply.
    'name',
    // Story 62.1 — Consent discriminators. `Consent` is two stores wearing one
    // entity type: ConsentService keys on `integration_type`, six other
    // production paths (gmailOAuthEntities, extensionCaptureConsent,
    // dmaConsent, LinkedInService, OpikService, and GdprConsentService via
    // UserServiceHelpers.recordConsent) key on `consent_type`. Absent here,
    // every Consent lookup read across ALL Consent rows of ALL purposes and
    // took the newest — so `getExtensionCaptureConsent`, the sole
    // authorisation for the LinkedIn extension's local HTTP capture routes,
    // returned its hardcoded `granted: true` for any Consent row at all.
    'integration_type',
    'consent_type',
    'granted',
    // Story 71.3 — Assistant Host consents key on `(agent_host, host_id)`.
    // Absent here, the host filter was dropped and every host's lookup
    // matched any `agent_host` Consent (one host's grant enabling another).
    'host_id',
    // Story 62.6 AC7 — AuditLog filters used by ConsentService.getConsentHistory
    // and AuditLogService.getAuditLog / countEntities. Absent here, both were
    // silently dropped and every AuditLog row was returned (filters decorative).
    'event_type',
    'integration',
    // #802 — UserSessionService looks a Session up by its token. Absent here,
    // the filter was dropped and any token resolved to the newest Session.
    'session_token',
  ]);

  private readonly ALLOWED_ORDER_COLUMNS = new Set([
    'id',
    'type',
    'name',
    'created_at',
    'updated_at',
    'confidence',
    'is_current',
    // Story 55.3: verification-staleness sort. `last_verified_at` is the raw
    // column; `verification_staleness` is a synthetic key handled by a
    // dedicated branch in buildOrderClause (never-verified NULL first — most
    // stale).
    'last_verified_at',
    'verification_staleness',
    // Story 55.5: interaction-recency sort. `last_interaction` is a synthetic
    // key handled by a dedicated branch in buildOrderClause (most-recent first,
    // never-interacted NULL LAST — the mirror of verification_staleness).
    'last_interaction',
    // Story 11.2: relationship-strength sort. Synthetic key handled by a
    // dedicated branch in buildOrderClause (strongest first, unscored LAST).
    'strength',
  ]);

  // Maps sortable field names to SQL expressions for JSON properties
  private readonly SORT_FIELD_MAP: Record<string, string> = {
    industry: "json_extract(properties, '$.industry')",
    website: "json_extract(properties, '$.website')",
    location: "json_extract(properties, '$.location')",
    job_title: "json_extract(properties, '$.job_title')",
    company_name: "json_extract(properties, '$.company_name')",
  };

  constructor(db: IDatabaseAccess) {
    super('EntityQueryBuilder', db as any);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /** Column list for list rows — every column but `embedding`; resolved once. */
  private listColumnsSql: string | null = null;

  /**
   * PERF — list rows never carry the `embedding` BLOB (~3 KB/row) unless the
   * caller opts in via `include_embedding`. The projection is discovered from
   * the live schema (`PRAGMA table_xinfo`, which — unlike `table_info` — also
   * lists generated columns) so a migration that adds a column keeps flowing
   * through, exactly as `SELECT *` did. Falls back to `*` when the schema
   * cannot be read.
   */
  private selectColumns(includeEmbedding: boolean): string {
    if (includeEmbedding) return '*';
    if (this.listColumnsSql === null) {
      const names = this.executeQuery<{ name: string }>(
        'PRAGMA table_xinfo(entities)'
      )
        .map((c) => c.name)
        .filter((name) => name !== 'embedding');
      this.listColumnsSql =
        names.length > 0 ? names.map((n) => `"${n}"`).join(', ') : '*';
    }
    return this.listColumnsSql;
  }

  /**
   * Build and execute entity query
   */
  async buildEntityQuery(
    filters: EntityQueryFilter,
    options?: EntityQueryOptions,
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<EntityQueryResult>> {
    return safeExecute(
      async () => {
        const { sql: whereClause, params: whereParams } = this.buildWhereClause(
          filters,
          agent_scope
        );

        const orderClause = this.buildOrderClause(options);
        const limitClause = this.buildLimitClause(options);

        const query = `
          SELECT ${this.selectColumns(options?.include_embedding === true)}
          FROM entities
          ${whereClause}
          ${orderClause}
          ${limitClause}
        `;

        const rawRows = this.executeQuery<Entity>(query, whereParams);

        // Parse JSON properties - executeQuery returns raw rows with properties as JSON string
        const entities = rawRows.map((row) => ({
          ...row,
          properties:
            typeof row.properties === 'string'
              ? JSON.parse(row.properties || '{}')
              : row.properties || {},
        }));

        const countResult = agent_scope
          ? await this.countEntities(filters, agent_scope)
          : await this.countEntities(filters);
        const total = countResult.success ? (countResult.data ?? 0) : 0;

        return {
          entities,
          total,
          limit: options?.limit ?? entities.length,
          offset: options?.offset ?? 0,
        };
      },
      {
        service: this.serviceName,
        operation: 'buildEntityQuery',
      }
    );
  }

  /**
   * Count entities matching filters
   */
  async countEntities(
    filters: EntityQueryFilter,
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<number>> {
    return safeExecute(
      async () => {
        const { sql: whereClause, params: whereParams } = this.buildWhereClause(
          filters,
          agent_scope
        );

        const query = `SELECT COUNT(*) as count FROM entities ${whereClause}`;
        const result = this.executeQuery<{ count: number }>(query, whereParams);
        return result[0]?.count ?? 0;
      },
      {
        service: this.serviceName,
        operation: 'countEntities',
      }
    );
  }

  /**
   * Build WHERE clause from filters
   */
  private buildWhereClause(
    filters: EntityQueryFilter,
    agent_scope?: AgentReadScope
  ): {
    sql: string;
    params: any[];
  } {
    const conditions: string[] = [];
    const params: any[] = [];

    conditions.push('is_current = 1');
    conditions.push('deleted_at IS NULL');

    if (filters.type) {
      if (Array.isArray(filters.type)) {
        const placeholders = filters.type.map(() => '?').join(', ');
        conditions.push(`type IN (${placeholders})`);
        params.push(...filters.type);
      } else {
        conditions.push('type = ?');
        params.push(filters.type);
      }
    }

    this.appendPropertyConditions(filters, conditions, params);

    if (filters.created_after) {
      conditions.push('created_at >= ?');
      params.push(filters.created_after.toISOString());
    }

    if (filters.created_before) {
      conditions.push('created_at <= ?');
      params.push(filters.created_before.toISOString());
    }

    if (filters.confidence_min !== undefined) {
      conditions.push('confidence >= ?');
      params.push(filters.confidence_min);
    }

    if (filters.confidence_max !== undefined) {
      conditions.push('confidence <= ?');
      params.push(filters.confidence_max);
    }

    this.appendStalenessCondition(filters, conditions, params);
    this.appendCompanyCondition(filters, conditions, params);
    this.appendKnownPersonallyCondition(filters, conditions);
    // Story 72.5: an agent read sees only in-scope entities.
    if (agent_scope) {
      conditions.push(agentScopedEntityIdSql('entities.id', 'aqe'));
    }

    const sql =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return { sql, params };
  }

  /**
   * Append the `properties` JSON filters. Extracted from buildWhereClause to
   * keep that method inside the complexity budget.
   *
   * Keys outside ALLOWED_JSON_PATHS are dropped with a warning — a dropped
   * filter WIDENS the result set, so callers relying on it silently match the
   * wrong rows (calendar meeting dedup, and every `Consent` lookup before
   * Story 62.1 allowlisted the consent discriminators).
   *
   * DW-180 / #788: with `filters.strict_properties` set, such a key throws a
   * `ValidationError` naming it instead — the caller's `safeExecute` turns it
   * into `success: false`. Destructive callers opt in so a dropped filter
   * fails loudly rather than widening a delete to every row of the type.
   */
  private appendPropertyConditions(
    filters: EntityQueryFilter,
    conditions: string[],
    params: any[]
  ): void {
    if (!filters.properties) return;

    for (const [key, value] of Object.entries(filters.properties)) {
      if (!this.acceptPropertyKey(key, filters.strict_properties === true)) {
        continue;
      }

      // json_extract RAISES on malformed JSON, so one corrupt row used to
      // fail the whole query (every Consent lookup at once). The CASE makes
      // a malformed row's value NULL, which no `=`/`LIKE` matches; CASE, not
      // AND, because SQLite does not promise to evaluate AND terms in order.
      const extracted = `CASE WHEN json_valid(properties) THEN json_extract(properties, '$.${key}') END`;

      if (value === null) {
        conditions.push(`(json_valid(properties) AND ${extracted} IS NULL)`);
        continue;
      }

      if (typeof value === 'string' && value.includes('%')) {
        conditions.push(`${extracted} LIKE ?`);
        params.push(value);
        continue;
      }

      conditions.push(`${extracted} = ?`);
      // SQLite cannot bind a JS boolean, and `json_extract` surfaces JSON
      // `true`/`false` as integer 1/0 — so booleans (e.g. the Consent
      // `granted` flag) must be bound as integers or the query throws at
      // bind time.
      params.push(typeof value === 'boolean' ? (value ? 1 : 0) : value);
    }
  }

  /**
   * Gate one `properties` filter key: true when it may be filtered on. A key
   * outside ALLOWED_JSON_PATHS is dropped with a warning (false) — or, under
   * `strict_properties`, refused with a `ValidationError` naming it (DW-180).
   * Extracted from appendPropertyConditions to keep it inside the complexity
   * budget.
   */
  private acceptPropertyKey(key: string, strict: boolean): boolean {
    if (this.validateJsonPath(key)) return true;
    if (strict) {
      throw new ValidationError(
        `EntityQueryBuilder: property filter '${key}' not in ALLOWED_JSON_PATHS — refused (strict_properties)`,
        { key }
      );
    }
    logger.warn(
      `EntityQueryBuilder: property filter '${key}' not in ALLOWED_JSON_PATHS — ignored`
    );
    return false;
  }

  /**
   * Story 55.3: append the "unverified ≥ 6 months (incl. never-verified NULL)"
   * predicate. The cutoff is a BOUND parameter (never interpolated); NULL
   * `last_verified_at` = most-stale, so it is INCLUDED in the stale set.
   * Extracted from buildWhereClause to keep that method under the complexity
   * budget.
   */
  private appendStalenessCondition(
    filters: EntityQueryFilter,
    conditions: string[],
    params: any[]
  ): void {
    if (!filters.verification_stale) return;
    conditions.push('(last_verified_at IS NULL OR last_verified_at < ?)');
    params.push(
      filters.verification_stale_before ?? stalenessCutoffIso(new Date())
    );
  }

  /**
   * Contacts-page company filter (`?company=` URL param): keep entities that
   * have a `works_at` relation ROW (relation `is_current = 1`, i.e. not
   * soft-deleted) pointing at the company. Reuses the "works at company X"
   * semantics of `company:getContacts` / `queryRelations` — employment
   * CURRENCY (relation `properties.is_current`) is intentionally NOT
   * consulted, so former employees whose relation row is still current match,
   * mirroring the company detail Contacts tab default (include_former=true).
   * The company id is a BOUND parameter (never interpolated). Applied by both
   * buildEntityQuery and countEntities, so pagination `total` reflects the
   * filtered count.
   */
  private appendCompanyCondition(
    filters: EntityQueryFilter,
    conditions: string[],
    params: any[]
  ): void {
    if (!filters.company_id) return;
    conditions.push(
      `EXISTS (SELECT 1 FROM relations r
        WHERE r.relation_type = 'works_at'
          AND r.is_current = 1
          AND r.from_entity_id = entities.id
          AND r.to_entity_id = ?)`
    );
    params.push(filters.company_id);
  }

  /**
   * Story 95.3 — "People I know": keep entities that hold a current,
   * undeleted `knows` relation whose origin is the `User` entity. No user id
   * parameter is needed. Applied by both buildEntityQuery and countEntities,
   * so pagination `total` reflects the filtered count.
   */
  private appendKnownPersonallyCondition(
    filters: EntityQueryFilter,
    conditions: string[]
  ): void {
    if (filters.known_personally !== true) return;
    conditions.push(
      `EXISTS (SELECT 1 FROM relations kp
        JOIN entities kpu ON kpu.id = kp.from_entity_id AND kpu.type = 'User'
          AND kpu.is_current = 1 AND kpu.deleted_at IS NULL
        WHERE kp.to_entity_id = entities.id
          AND kp.relation_type = 'knows'
          AND kp.is_current = 1
          AND kp.deleted_at IS NULL)`
    );
  }

  private buildOrderClause(options?: EntityQueryOptions): string {
    if (!options?.order_by || !this.validateOrderColumn(options.order_by)) {
      return 'ORDER BY created_at DESC';
    }

    // Story 55.3: verification-staleness sort — stalest-first with
    // never-verified (NULL) FIRST (most stale — consistent with the
    // filter/tile/insight, which all treat NULL as most-stale), tie-broken by
    // name. Dedicated branch (NOT a SORT_FIELD_MAP entry, which always appends
    // a direction). The CASE form is version-safe — no reliance on `NULLS
    // FIRST`. Direction is ignored: this ordering is inherently stalest-first
    // regardless of the header toggle.
    if (options.order_by === 'verification_staleness') {
      return 'ORDER BY (CASE WHEN last_verified_at IS NULL THEN 0 ELSE 1 END), last_verified_at ASC, name ASC';
    }

    // Story 55.5: interaction-recency sort — most-recent first with
    // never-interacted (NULL) LAST (least recent), tie-broken by name. The
    // mirror of the verification_staleness branch, flipped: NULL sorts to the
    // END and the timestamp is DESC. Dedicated branch (NOT a SORT_FIELD_MAP
    // entry, which always appends a direction). Portable CASE form — no
    // reliance on `NULLS LAST`. Direction is ignored: this ordering is
    // inherently most-recent-first regardless of the header toggle.
    if (options.order_by === 'last_interaction') {
      return 'ORDER BY (CASE WHEN last_interaction_at IS NULL THEN 1 ELSE 0 END), last_interaction_at DESC, name ASC';
    }

    // Story 11.2: relationship-strength sort — strongest first, contacts with
    // no stored score LAST, tie-broken by name. A correlated subquery on the
    // `relationship_scores` PK (not a JOIN) so an unscored contact is ordered
    // last instead of dropped, and no WHERE/COUNT path has to learn about the
    // satellite. Portable CASE form, direction ignored (inherently strongest
    // first), like last_interaction above.
    if (options.order_by === 'strength') {
      const scoreOf =
        '(SELECT rs.score FROM relationship_scores rs WHERE rs.contact_id = entities.id)';
      return `ORDER BY (CASE WHEN ${scoreOf} IS NULL THEN 1 ELSE 0 END), ${scoreOf} DESC, name ASC`;
    }

    const dir = (options.order_direction ?? 'DESC').toUpperCase();
    const direction = dir === 'ASC' ? 'ASC' : 'DESC';
    const sortExpr = this.SORT_FIELD_MAP[options.order_by] ?? options.order_by;
    return `ORDER BY ${sortExpr} ${direction}`;
  }

  private buildLimitClause(options?: EntityQueryOptions): string {
    if (!options?.limit) return '';

    const limit = options.limit;
    const offset = options.offset ?? 0;
    return `LIMIT ${limit} OFFSET ${offset}`;
  }

  private validateJsonPath(path: string): boolean {
    const basePath = path.replaceAll(/\[\d+\]/g, '');
    return this.ALLOWED_JSON_PATHS.has(basePath);
  }

  private validateOrderColumn(column: string): boolean {
    return (
      this.ALLOWED_ORDER_COLUMNS.has(column) || column in this.SORT_FIELD_MAP
    );
  }

  clearCache(): void {
    this.statementCache.clear();
  }

  getCacheStats(): { size: number } {
    return { size: this.statementCache.size };
  }

  /**
   * Get navigation info for an entity (previous and next IDs)
   * Optimized for cursor-based navigation without loading all entities
   */
  async getEntityNavigation(
    currentId: string,
    entityType?: EntityType
  ): Promise<
    ServiceResult<{
      previousId?: string;
      nextId?: string;
      currentPosition?: number;
      totalItems?: number;
    }>
  > {
    return safeExecute(
      async () => {
        // Get current entity to determine its type if not provided
        let type = entityType;
        if (!type) {
          const currentRow = this.executeQuerySingle<{ type: EntityType }>(
            'SELECT type FROM entities WHERE id = ?',
            [currentId]
          );
          if (!currentRow) {
            return { previousId: undefined, nextId: undefined };
          }
          type = currentRow.type;
        }

        // Get previous entity ID (ordered by created_at DESC, then by id for consistency)
        const prevRow = this.executeQuerySingle<{ id: string }>(
          `SELECT id FROM entities
          WHERE type = ?
            AND is_current = 1
            AND (created_at < (SELECT created_at FROM entities WHERE id = ?)
                 OR (created_at = (SELECT created_at FROM entities WHERE id = ?) AND id < ?))
          ORDER BY created_at DESC, id DESC
          LIMIT 1`,
          [type, currentId, currentId, currentId]
        );
        const previousId = prevRow?.id;

        // Get next entity ID (ordered by created_at ASC, then by id for consistency)
        const nextRow = this.executeQuerySingle<{ id: string }>(
          `SELECT id FROM entities
          WHERE type = ?
            AND is_current = 1
            AND (created_at > (SELECT created_at FROM entities WHERE id = ?)
                 OR (created_at = (SELECT created_at FROM entities WHERE id = ?) AND id > ?))
          ORDER BY created_at ASC, id ASC
          LIMIT 1`,
          [type, currentId, currentId, currentId]
        );
        const nextId = nextRow?.id;

        // Count total entities and current position in a single query
        const positionRow = this.executeQuerySingle<{
          total: number;
          position_before: number;
        }>(
          `SELECT
            COUNT(*) AS total,
            SUM(CASE
              WHEN created_at < (SELECT created_at FROM entities WHERE id = ?)
                OR (created_at = (SELECT created_at FROM entities WHERE id = ?) AND id < ?)
              THEN 1 ELSE 0 END) AS position_before
          FROM entities
          WHERE type = ? AND is_current = 1`,
          [currentId, currentId, currentId, type]
        );
        const totalItems = positionRow?.total ?? undefined;
        const currentPosition =
          positionRow != null
            ? (positionRow.position_before ?? 0) + 1
            : undefined;

        return {
          previousId,
          nextId,
          currentPosition,
          totalItems,
        };
      },
      {
        operation: 'getEntityNavigation',
        context: 'EntityQueryBuilder',
      }
    );
  }
}
