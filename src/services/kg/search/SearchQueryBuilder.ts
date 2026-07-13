// SPDX-License-Identifier: EUPL-1.2
import type { EntityType } from '../EntityService.types';

export interface WhereClause {
  sql: string;
  params: any[];
}

export interface SearchQuery {
  sql: string;
  params: any[];
}

export class SearchQueryBuilder {
  private static readonly VALID_TABLES = new Set([
    'entities',
    'relations',
    'entities_fts',
    'observations',
  ]);

  private static readonly VALID_ORDER_FIELDS = new Set([
    'created_at',
    'updated_at',
    'name',
    'type',
    'id',
    'rank',
    'similarity',
    'depth',
  ]);

  private static readonly VALID_ALIASES = new Set(['e', 'r', 'fts', 'o', 'n']);

  private readonly whereClauses: WhereClause[] = [];
  private baseQuery: string = '';
  private orderBy: string = '';
  private readonly orderByParams: any[] = [];
  private limitValue: number | null = null;
  private offsetValue: number | null = null;

  constructor() {}

  static create(): SearchQueryBuilder {
    return new SearchQueryBuilder();
  }

  from(table: string, alias?: string): this {
    if (!SearchQueryBuilder.VALID_TABLES.has(table)) {
      throw new Error(`Invalid table name: ${table}`);
    }
    if (alias && !SearchQueryBuilder.VALID_ALIASES.has(alias)) {
      throw new Error(`Invalid table alias: ${alias}`);
    }
    this.baseQuery = `SELECT * FROM ${table}${alias ? ` ${alias}` : ''}`;
    return this;
  }

  select(fields: string): this {
    // Validate that fields only contain safe characters (alphanumeric, underscore, dot, comma, space, star, parens, single-quote, AS keyword)
    if (!/^[a-zA-Z0-9_.,* ()']+$/.test(fields)) {
      throw new Error(`Invalid select fields: ${fields}`);
    }
    this.baseQuery = this.baseQuery.replace('SELECT *', `SELECT ${fields}`);
    return this;
  }

  where(condition: string, ...params: any[]): this {
    this.whereClauses.push({ sql: condition, params });
    return this;
  }

  whereEntityType(type: EntityType): this {
    return this.where('type = ?', type);
  }

  whereIsCurrent(): this {
    return this.where('is_current = 1');
  }

  wherePropertyEquals(propertyPath: string, value: any): this {
    return this.where(`properties->>'$.${propertyPath}' = ?`, value);
  }

  wherePropertyLike(propertyPath: string, value: string): this {
    return this.where(`properties->>'$.${propertyPath}' LIKE ?`, `%${value}%`);
  }

  wherePropertyContains(propertyPath: string, value: string): this {
    return this.wherePropertyLike(propertyPath, value);
  }

  whereNameLike(name: string): this {
    return this.where('name LIKE ?', `%${name}%`);
  }

  whereIdIn(ids: string[]): this {
    if (ids.length === 0) return this;
    const placeholders = ids.map(() => '?').join(',');
    return this.where(`id IN (${placeholders})`, ...ids);
  }

  orderByField(field: string, direction: 'ASC' | 'DESC' = 'ASC'): this {
    if (!SearchQueryBuilder.VALID_ORDER_FIELDS.has(field)) {
      throw new Error(`Invalid order field: ${field}`);
    }
    this.orderBy = `ORDER BY ${field} ${direction}`;
    return this;
  }

  orderByCreatedAt(direction: 'ASC' | 'DESC' = 'DESC'): this {
    return this.orderByField('created_at', direction);
  }

  orderByUpdatedAt(direction: 'ASC' | 'DESC' = 'DESC'): this {
    return this.orderByField('updated_at', direction);
  }

  limit(count: number): this {
    this.limitValue = count;
    return this;
  }

  offset(count: number): this {
    this.offsetValue = count;
    return this;
  }

  build(): SearchQuery {
    let sql = this.baseQuery;
    const params: any[] = [];

    // Add WHERE clauses
    if (this.whereClauses.length > 0) {
      const conditions = this.whereClauses.map((clause) => {
        params.push(...clause.params);
        return clause.sql;
      });
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }

    // Add ORDER BY
    if (this.orderBy) {
      sql += ` ${this.orderBy}`;
    }

    // Add ORDER BY params (currently none, but reserved for future use)
    params.push(...this.orderByParams);

    // Add LIMIT
    if (this.limitValue !== null) {
      sql += ` LIMIT ?`;
      params.push(this.limitValue);
    }

    // Add OFFSET
    if (this.offsetValue !== null) {
      sql += ` OFFSET ?`;
      params.push(this.offsetValue);
    }

    return { sql, params };
  }

  buildEmailSearchQuery(email: string): SearchQuery {
    return SearchQueryBuilder.create()
      .from('entities')
      .whereEntityType('Email')
      .whereIsCurrent()
      .wherePropertyEquals('address', email)
      .orderByCreatedAt('DESC')
      .build();
  }

  buildPhoneSearchQuery(phone: string): SearchQuery {
    return SearchQueryBuilder.create()
      .from('entities')
      .whereEntityType('Phone')
      .whereIsCurrent()
      .wherePropertyEquals('number', phone)
      .orderByCreatedAt('DESC')
      .build();
  }

  buildContactsByCompanyQuery(companyId: string): SearchQuery {
    const sql = `
      SELECT DISTINCT e.*
      FROM entities e
      JOIN relations r ON e.id = r.from_entity_id
      WHERE r.to_entity_id = ?
        AND r.relation_type = 'works_at'
        AND r.is_current = 1
        AND r.deleted_at IS NULL
        AND e.type = 'Contact'
        AND e.is_current = 1
        AND e.deleted_at IS NULL
      ORDER BY e.name ASC
    `;
    return { sql, params: [companyId] };
  }

  buildEntityNetworkQuery(entityId: string, maxDepth: number = 2): SearchQuery {
    const sql = `
      WITH RECURSIVE entity_network(id, type, name, depth, path) AS (
        -- Base case: starting entity
        SELECT id, type, name, 0 as depth, id as path
        FROM entities
        WHERE id = ? AND is_current = 1

        UNION ALL

        -- Recursive case: connected entities
        SELECT
          e.id,
          e.type,
          e.name,
          n.depth + 1,
          n.path || ',' || e.id
        FROM entity_network n
        JOIN relations r ON (
          r.from_entity_id = n.id OR r.to_entity_id = n.id
        )
        JOIN entities e ON (
          e.id = CASE
            WHEN r.from_entity_id = n.id THEN r.to_entity_id
            ELSE r.from_entity_id
          END
        )
        WHERE n.depth < ?
          AND e.is_current = 1
          AND r.is_current = 1
          AND n.path NOT LIKE '%' || e.id || '%'
      )
      SELECT DISTINCT id, type, name, depth
      FROM entity_network
      ORDER BY depth, name
    `;
    return { sql, params: [entityId, maxDepth] };
  }

  buildDuplicateSearchQuery(
    type: EntityType,
    propertyPath: string,
    value: any
  ): SearchQuery {
    return SearchQueryBuilder.create()
      .from('entities')
      .whereEntityType(type)
      .whereIsCurrent()
      .wherePropertyEquals(propertyPath, value)
      .orderByCreatedAt('DESC')
      .build();
  }

  buildFullTextSearchQuery(
    searchTerm: string,
    entityType?: EntityType
  ): SearchQuery {
    const sql = `
      SELECT
        e.id,
        e.type,
        e.name,
        e.properties,
        e.created_at,
        e.updated_at,
        fts.rank
      FROM entities_fts fts
      JOIN entities e ON e.id = fts.id
      WHERE fts.content MATCH ?
        ${entityType ? 'AND e.type = ?' : ''}
        AND e.is_current = 1
      ORDER BY fts.rank DESC
      LIMIT 100
    `;

    const params = entityType ? [searchTerm, entityType] : [searchTerm];
    return { sql, params };
  }

  buildSemanticSearchQuery(
    embedding: Buffer,
    threshold: number = 0.7,
    limit: number = 10
  ): SearchQuery {
    const sql = `
      SELECT
        id,
        type,
        name,
        properties,
        (1 - (vector_distance_cos(embedding, ?) / 2)) as similarity
      FROM entities
      WHERE embedding IS NOT NULL
        AND is_current = 1
        AND (1 - (vector_distance_cos(embedding, ?) / 2)) >= ?
      ORDER BY similarity DESC
      LIMIT ?
    `;
    return { sql, params: [embedding, embedding, threshold, limit] };
  }

  buildEntityHistoryQuery(entityId: string): SearchQuery {
    // Ordered by created_at, not the dropped `valid_from` column (Story 56.1 /
    // ADR-015 removed the dead entities.valid_from). `created_at` is the honest
    // row-birth timestamp used elsewhere for temporal ordering.
    const sql = `
      SELECT *
      FROM entities
      WHERE id = ?
      ORDER BY created_at DESC
    `;
    return { sql, params: [entityId] };
  }

  buildEntitiesWithRelationQuery(
    entityId: string,
    relationType: string,
    targetType?: EntityType
  ): SearchQuery {
    const typeFilter = targetType ? 'AND e.type = ?' : '';
    // Uses UNION instead of OR for efficient index usage on relations table.
    // UNION already deduplicates across branches, so DISTINCT is unnecessary.
    const sql = `
      SELECT e.*
      FROM entities e
      JOIN relations r ON r.from_entity_id = ? AND r.to_entity_id = e.id
      WHERE r.relation_type = ? AND r.is_current = 1 AND r.deleted_at IS NULL AND e.is_current = 1 AND e.deleted_at IS NULL ${typeFilter}
      UNION
      SELECT e.*
      FROM entities e
      JOIN relations r ON r.to_entity_id = ? AND r.from_entity_id = e.id
      WHERE r.relation_type = ? AND r.is_current = 1 AND r.deleted_at IS NULL AND e.is_current = 1 AND e.deleted_at IS NULL ${typeFilter}
      ORDER BY created_at DESC
    `;

    const branchParams = targetType
      ? [entityId, relationType, targetType]
      : [entityId, relationType];

    const params = [...branchParams, ...branchParams];

    return { sql, params };
  }
}
