// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation query sub-repository — owns filter / search / lookup
 * methods that produce arrays or booleans without graph traversal.
 * Composed by `RelationRepositoryFacade`. Phase 2.6 split.
 */

import {
  notKnownPersonallyMarkerSql,
  visibleRelationTypeSql,
} from '../../types/kg/hiddenKinds';
import {
  agentScopedRelationSql,
  type AgentReadScope,
} from '../../types/kg/agentReadScope';
import { BaseRelationSliceRepository } from './BaseRelationSliceRepository';
import {
  PERSON_RELATION_TYPES,
  isPersonRelationType,
} from '../../shared/relations/personRelationTypes';
import type {
  ContactPersonRelation,
  Relation,
  RelationEdge,
  RelationSearchOptions,
} from '../interfaces/IRelationRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import * as SearchHelper from '../helpers/RelationSearchHelper';
import { mapRowToRelation as mapRowToRelationHelper } from '../helpers/RelationMapperHelper';

export class RelationQueryRepository extends BaseRelationSliceRepository {
  /**
   * Default hard cap for `getGraphEdgesForEntities` when the caller does not
   * specify one. At an average of ~5-10 relations/contact (email, phone,
   * works_at, tags, colleagues) this comfortably covers real graphs while
   * still bounding the worst case (previously: the entire relations table,
   * no limit at all).
   */
  static readonly GRAPH_EDGE_DEFAULT_LIMIT = 5000;

  // Mirrors RelationBatchRepository.BATCH_CHUNK_SIZE: each entity id is
  // bound twice (once per side of the OR), so chunk at 499 to stay under
  // SQLite's 999-parameter limit.
  private static readonly GRAPH_EDGE_CHUNK_SIZE = 499;

  constructor(db: IDatabaseAccess) {
    super(db, 'relations');
  }

  async findByEntityId(
    entityId: string,
    options?: Omit<RelationSearchOptions, 'from_entity_id' | 'to_entity_id'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      bidirectional: true, // Search both directions
    };

    let whereConditions: string[] = ['is_current = 1'];
    let params: any[] = [];

    // Bidirectional search
    whereConditions.push('(from_entity_id = ? OR to_entity_id = ?)');
    params.push(entityId, entityId);

    return SearchHelper.executeSearch({
      db: this.db,
      baseConditions: whereConditions,
      baseParams: params,
      options: searchOptions,
      buildOrderByClause: this.buildOrderByClause.bind(this),
      buildLimitClause: this.buildLimitClause.bind(this),
      mapRowToRelation: mapRowToRelationHelper,
    });
  }

  async findFromEntity(
    fromEntityId: string,
    options?: Omit<RelationSearchOptions, 'from_entity_id'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      from_entity_id: fromEntityId,
    };

    return this.search(searchOptions);
  }

  async findToEntity(
    toEntityId: string,
    options?: Omit<RelationSearchOptions, 'to_entity_id'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      to_entity_id: toEntityId,
    };

    return this.search(searchOptions);
  }

  async findByType(
    relationType: string,
    options?: Omit<RelationSearchOptions, 'relation_type'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      relation_type: relationType,
    };
    return this.search(searchOptions);
  }

  async findByTypes(
    relationTypes: string[],
    options?: Omit<RelationSearchOptions, 'relation_types'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      relation_types: relationTypes,
    };
    return this.search(searchOptions);
  }

  async search(options: RelationSearchOptions): Promise<Relation[]> {
    let whereConditions: string[] = [];
    let params: any[] = [];

    // Always filter by is_current unless including deleted
    if (!options.include_deleted) {
      whereConditions.push('is_current = 1');
    }

    return SearchHelper.executeSearch({
      db: this.db,
      baseConditions: whereConditions,
      baseParams: params,
      options,
      buildOrderByClause: this.buildOrderByClause.bind(this),
      buildLimitClause: this.buildLimitClause.bind(this),
      mapRowToRelation: mapRowToRelationHelper,
    });
  }

  /**
   * Query relations with flexible filters.
   * Migrated from QueryOperationsHelper.queryRelations.
   *
   * is_current is filtered in SQL. The old app-side filter (justified by an
   * alleged better-sqlite3 bug that does not reproduce on the production
   * driver) ran AFTER LIMIT/OFFSET, so pages silently shrank whenever
   * soft-deleted rows landed inside the SQL page.
   */
  queryRelations(options: {
    from_entity_id?: string;
    to_entity_id?: string;
    relation_type?: string;
    is_current?: boolean;
    includeEnded?: boolean;
    limit?: number;
    offset?: number;
  }): Relation[] {
    let sql = 'SELECT * FROM relations WHERE 1=1';
    const params: any[] = [];

    if (options.includeEnded) {
      // Return current AND lifecycle-ended rows (is_current column 0/1) so
      // career-history dedup sees a stint rotated away by endRelation. Still
      // exclude tombstones (deleted_at set) so a user-deleted relation is not
      // resurrected — mirrors the asOf predicate's `deleted_at IS NULL`.
      sql += ' AND deleted_at IS NULL';
    } else {
      const isCurrent = options.is_current ?? true;
      sql += ' AND is_current = ?';
      params.push(isCurrent ? 1 : 0);
    }

    if (options.from_entity_id) {
      sql += ' AND from_entity_id = ?';
      params.push(options.from_entity_id);
    }
    if (options.to_entity_id) {
      sql += ' AND to_entity_id = ?';
      params.push(options.to_entity_id);
    }
    if (options.relation_type) {
      sql += ' AND relation_type = ?';
      params.push(options.relation_type);
    }

    sql += ' ORDER BY created_at DESC';

    if (options.limit) {
      sql += ' LIMIT ?';
      params.push(options.limit);
    }
    if (options.offset) {
      sql += ' OFFSET ?';
      params.push(options.offset);
    }

    const rows = this.executeQuery<any>(sql, params);

    return rows.map((row) => mapRowToRelationHelper(row));
  }

  /**
   * Get all relationships for an entity in a given direction.
   * Migrated from QueryOperationsHelper.getEntityRelations.
   */
  getEntityRelationsByDirection(
    entityId: string,
    direction: 'incoming' | 'outgoing' | 'both',
    agent_scope?: AgentReadScope
  ): Relation[] {
    let sql: string;
    const params: any[] = [];

    if (agent_scope) {
      // Story 72.5: current relations whose both endpoints are in scope.
      let endpoint = '(r.from_entity_id = ? OR r.to_entity_id = ?)';
      if (direction === 'outgoing') endpoint = 'r.from_entity_id = ?';
      if (direction === 'incoming') endpoint = 'r.to_entity_id = ?';
      sql = `SELECT r.* FROM relations r WHERE ${endpoint} AND ${agentScopedRelationSql('r')}`;
      params.push(entityId);
      if (direction === 'both') params.push(entityId);
    } else if (direction === 'outgoing') {
      sql =
        'SELECT * FROM relations WHERE from_entity_id = ? AND is_current = 1';
      params.push(entityId);
    } else if (direction === 'incoming') {
      sql = 'SELECT * FROM relations WHERE to_entity_id = ? AND is_current = 1';
      params.push(entityId);
    } else {
      sql =
        'SELECT * FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1';
      params.push(entityId, entityId);
    }

    const rows = this.executeQuery<any>(sql, params);
    return rows.map((row) => mapRowToRelationHelper(row));
  }

  /**
   * Find active (is_current) relations for an entity in BOTH directions,
   * sorted by `properties.strength` DESC and capped at `limit`.
   *
   * Replaces EntitySearchService.fetchEntityRelations. The legacy SQL used
   * `ORDER BY strength DESC` but `relations` has NO `strength` column
   * (strength lives in the properties JSON), so ordering was undefined /
   * unsupported. This honors the INTENT by sorting in JS on
   * `properties.strength ?? 0`. `strength` is surfaced on each returned
   * relation for parity with RelationDatabaseHelper.rowToRelation.
   */
  findActiveForEntity(
    entityId: string,
    limit = 10
  ): Array<Relation & { strength?: number }> {
    const relations = this.getEntityRelationsByDirection(entityId, 'both');

    const withStrength = relations.map((relation) => ({
      ...relation,
      strength: (relation.properties as Record<string, any> | undefined)
        ?.strength as number | undefined,
    }));

    withStrength.sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0));

    return withStrength.slice(0, limit);
  }

  /**
   * Check if a specific relationship exists (active).
   * Migrated from QueryOperationsHelper.relationExists.
   *
   * is_current is part of the SQL predicate — the old LIMIT 1 with no ORDER
   * BY inspected an arbitrary row, so a soft-deleted + re-created pair could
   * report false for a relation that is in fact active.
   */
  relationExists(from: string, to: string, type: string): boolean {
    const sql = `
      SELECT 1 FROM relations
      WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?
        AND is_current = 1
      LIMIT 1
    `;
    const row = this.executeQueryOne<{ 1: number }>(sql, [from, to, type]);
    return row !== undefined && row !== null;
  }

  /**
   * Story 95.3 — the id of the single `User` entity (the origin of the "I
   * know them" marker), or null before one exists. PersonalFLOW holds one
   * User by construction; the oldest wins should a second ever appear.
   */
  findUserEntityId(): string | null {
    const row = this.executeQueryOne<{ id: string }>(
      `SELECT id FROM entities
       WHERE type = 'User' AND is_current = 1 AND deleted_at IS NULL
       ORDER BY created_at, id
       LIMIT 1`,
      []
    );
    return row?.id ?? null;
  }

  /**
   * Story 95.3 — the undeleted `knows` row from a `User` entity to this
   * contact ("I know them"), current or ended, or null. The unique active
   * index allows at most one undeleted row per user; a current row wins.
   */
  findKnownPersonallyMarker(
    contactId: string
  ): { id: string; from_entity_id: string; is_current: boolean } | null {
    const row = this.executeQueryOne<{
      id: string;
      from_entity_id: string;
      is_current: number;
    }>(
      `SELECT r.id, r.from_entity_id, r.is_current FROM relations r
       JOIN entities u ON u.id = r.from_entity_id AND u.type = 'User'
         AND u.is_current = 1 AND u.deleted_at IS NULL
       WHERE r.to_entity_id = ? AND r.relation_type = 'knows'
         AND r.deleted_at IS NULL
       ORDER BY r.is_current DESC, r.created_at
       LIMIT 1`,
      [contactId]
    );
    return row
      ? {
          id: row.id,
          from_entity_id: row.from_entity_id,
          is_current: Number(row.is_current) === 1,
        }
      : null;
  }

  /**
   * Story 95.2 — the person relations of one contact, both directions,
   * current and ended, newest first. Only Contact↔Contact rows of the shared
   * person types are returned: the User→contact `knows` row ("I know them")
   * and non-person types (`works_at`, `met_at`, …) are not. Soft-deleted
   * relations and relations whose other contact is soft-deleted are omitted.
   * Rows are not filtered by `properties.source`: a relation from a hidden
   * source is listed like any other (FR-L10).
   *
   * Two index-friendly legs (one per endpoint column) instead of an OR across
   * columns.
   */
  listPersonRelationsForContact(contactId: string): ContactPersonRelation[] {
    const typeList = PERSON_RELATION_TYPES.map(() => '?').join(',');
    const leg = (side: 'from' | 'to'): string => {
      const self = side === 'from' ? 'from_entity_id' : 'to_entity_id';
      const other = side === 'from' ? 'to_entity_id' : 'from_entity_id';
      return `
        SELECT r.id AS relation_id, r.relation_type, '${side}' AS side,
          o.id AS other_contact_id, o.name AS other_name,
          o.properties AS other_properties, r.is_current, r.created_at,
          r.valid_to
        FROM relations r
        JOIN entities o ON o.id = r.${other}
          AND o.type = 'Contact' AND o.is_current = 1 AND o.deleted_at IS NULL
        WHERE r.${self} = ? AND r.${other} <> r.${self}
          AND r.deleted_at IS NULL
          AND r.relation_type IN (${typeList})`;
    };
    const sql = `
      SELECT * FROM (${leg('from')} UNION ALL ${leg('to')})
      WHERE EXISTS (
        SELECT 1 FROM entities self WHERE self.id = ?
          AND self.type = 'Contact' AND self.is_current = 1
          AND self.deleted_at IS NULL
      )
      ORDER BY created_at DESC, relation_id`;
    const rows = this.executeQuery<PersonRelationRow>(sql, [
      contactId,
      ...PERSON_RELATION_TYPES,
      contactId,
      ...PERSON_RELATION_TYPES,
      contactId,
    ]);
    return rows.flatMap((row) =>
      isPersonRelationType(row.relation_type)
        ? [
            {
              relation_id: row.relation_id,
              relation_type: row.relation_type,
              side: row.side,
              other_contact_id: row.other_contact_id,
              other_contact_name: contactDisplayName(
                row.other_name,
                row.other_properties
              ),
              is_current: Number(row.is_current) === 1,
              created_at: String(row.created_at),
              valid_to: row.valid_to == null ? null : String(row.valid_to),
            },
          ]
        : []
    );
  }

  /**
   * Lean edge-list query for graph-rendering consumers: returns active
   * relations touching ANY of the given entity ids (either direction),
   * projected down to only the fields a graph renderer consumes (id,
   * endpoints, type, properties) — no confidence/source/timestamps/audit
   * columns.
   *
   * Replaces the previous `relationDirectClient.query({})` "show all"
   * pattern, which loaded the ENTIRE relations table (unbounded, full rows)
   * over IPC regardless of how many entities the graph actually renders.
   *
   * Chunks the IN-clause at GRAPH_EDGE_CHUNK_SIZE (mirrors
   * `batchGetRelationsForEntities`) to stay under SQLite's 999-parameter
   * limit, de-duplicates rows that could otherwise be returned by two
   * different chunks (a relation whose two endpoints land in different
   * id chunks would match both chunks' WHERE clauses), and stops once
   * `limit` edges have been collected.
   *
   * is_current is filtered in SQL (not app-side) per the fix documented on
   * `queryRelations` above.
   */
  getGraphEdgesForEntities(
    entityIds: string[],
    limit: number = RelationQueryRepository.GRAPH_EDGE_DEFAULT_LIMIT
  ): RelationEdge[] {
    const edges: RelationEdge[] = [];
    if (entityIds.length === 0 || limit <= 0) return edges;

    const uniqueIds = Array.from(new Set(entityIds));
    const seenRelationIds = new Set<string>();
    const chunkSize = RelationQueryRepository.GRAPH_EDGE_CHUNK_SIZE;

    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');

      const sql = `
        SELECT id, from_entity_id, to_entity_id, relation_type, properties
        FROM relations
        WHERE (from_entity_id IN (${placeholders}) OR to_entity_id IN (${placeholders}))
          AND is_current = 1
          AND ${visibleRelationTypeSql()}
          AND ${notKnownPersonallyMarkerSql()}
        ORDER BY created_at DESC
      `;

      const rows = this.executeQuery<any>(sql, [...chunk, ...chunk]);

      for (const row of rows) {
        if (seenRelationIds.has(row.id)) continue;
        seenRelationIds.add(row.id);

        edges.push({
          id: row.id,
          from_entity_id: row.from_entity_id,
          to_entity_id: row.to_entity_id,
          relation_type: row.relation_type,
          properties:
            typeof row.properties === 'string'
              ? JSON.parse(row.properties)
              : row.properties || {},
        });

        if (edges.length >= limit) return edges;
      }
    }

    return edges;
  }
}

interface PersonRelationRow {
  relation_id: string;
  relation_type: string;
  side: 'from' | 'to';
  other_contact_id: string;
  other_name: string | null;
  other_properties: string | null;
  is_current: number;
  created_at: string;
  valid_to: string | null;
}

/** Stored name, else first + last name from properties, else null. */
function contactDisplayName(
  name: string | null,
  properties: string | null
): string | null {
  if (name) return name;
  let parsed: Record<string, unknown> = {};
  try {
    parsed = properties
      ? (JSON.parse(properties) as Record<string, unknown>)
      : {};
  } catch {
    return null;
  }
  const first = typeof parsed.first_name === 'string' ? parsed.first_name : '';
  const last = typeof parsed.last_name === 'string' ? parsed.last_name : '';
  return `${first} ${last}`.trim() || null;
}
