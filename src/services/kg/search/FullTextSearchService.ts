// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity, EntityType } from '../EntityService.types';
import { logger } from '../../../utils/logger';
import { safeExecute } from '../../../utils/modernErrorHandling';

export interface SearchResult<T = Entity> {
  entity: T;
  score?: number;
  similarity?: number;
  relations?: any[];
  highlights?: string[];
}

/**
 * FullTextSearchService
 * Handles SQLite FTS5 full-text search operations for the Knowledge Graph
 */
export class FullTextSearchService extends BaseService {
  private stmtCache: Map<string, any> = new Map();
  /**
   * Concretely-typed IDatabaseAccess handle. BaseService widens `this.db` to
   * the `DbParam` union (which lacks the async `get`/`run` accessors), so reads
   * and parameterless writes routed through the canonical layer use this
   * narrowed reference.
   */
  private readonly idb: IDatabaseAccess;

  constructor(db: IDatabaseAccess) {
    super('FullTextSearchService', db as any);
    this.idb = db;
  }

  protected async initializeService(): Promise<void> {
    // Initialize FTS5 virtual table for full-text search
    // Wrapped in try-catch to ensure initialization never fails
    try {
      await this.initializeFTS();
    } catch (error) {
      // FTS initialization is optional - service can work without it
      logger.warn(
        'FTS initialization failed, continuing without FTS:',
        error as Record<string, any>
      );
    }
  }

  /**
   * Get or create a prepared statement with caching
   * @param sql SQL query string (used as cache key)
   * @returns Prepared statement
   */
  private prepare(sql: string): any {
    // Normalize SQL for consistent caching (remove extra whitespace)
    const normalizedSql = sql.replace(/\s+/g, ' ').trim();

    if (!this.stmtCache.has(normalizedSql)) {
      // Intentional: cached prepared-statement primitive, mirrors BaseRepository.prepare
      const stmt = this.db!.db.prepare(normalizedSql);
      this.stmtCache.set(normalizedSql, stmt);
    }
    return this.stmtCache.get(normalizedSql)!;
  }

  /**
   * Clear prepared statement cache
   */
  clearStatementCache(): void {
    this.stmtCache.clear();
  }

  /**
   * Execute a DDL statement (CREATE VIRTUAL TABLE / CREATE TRIGGER).
   * DDL: FTS5 virtual table & sync triggers — no IDatabaseAccess equivalent
   * (IDatabaseAccess intentionally omits `exec`; DDL is multi-statement schema
   * management that cannot be expressed through the parameterized all/get/run
   * surface). This wrapper localizes the raw `.db.exec` surface to a single,
   * unit-test-targetable site.
   */
  private execDDL(sql: string): void {
    // DDL: no IDatabaseAccess equivalent
    this.idb.db.exec(sql);
  }

  /**
   * Sanitize a query string for FTS5 MATCH syntax.
   * Wraps each token in double quotes to avoid FTS5 operator interpretation
   * (e.g. `-`, `OR`, `AND`, `NOT`, `*`, parentheses).
   */
  private sanitizeFtsQuery(query: string): string {
    const trimmed = query.trim();
    if (!trimmed) return '';

    // Split into tokens and quote each one so FTS5 treats them as literals.
    // Escape any embedded double-quotes within each token.
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    return tokens.map((token) => `"${token.replace(/"/g, '""')}"`).join(' ');
  }

  /**
   * LIKE-based fallback search when FTS is unavailable or fails.
   * Searches entity name and properties with case-insensitive LIKE.
   */
  private likeFallbackSearch(
    query: string,
    entityTypes?: EntityType[],
    limit?: number
  ): SearchResult[] {
    const pattern = `%${query}%`;

    let sql = `
      SELECT * FROM entities
      WHERE is_current = 1
        AND (name LIKE ? COLLATE NOCASE OR properties LIKE ? COLLATE NOCASE)
    `;

    const params: any[] = [pattern, pattern];

    if (entityTypes && entityTypes.length > 0) {
      sql += ` AND type IN (${entityTypes.map(() => '?').join(',')})`;
      params.push(...entityTypes);
    }

    sql += ` ORDER BY name COLLATE NOCASE LIMIT ?`;
    params.push(limit ?? 50);

    const stmt = this.prepare(sql);
    const rows = stmt.all(...params) as any[];

    return rows.map((row) => ({
      entity: this.rowToEntity(row),
      score: 0,
    }));
  }

  /**
   * Full-text search using SQLite FTS5 with LIKE fallback
   */
  async fullTextSearch(
    query: string,
    entityTypes?: EntityType[],
    limit?: number
  ): Promise<ServiceResult<SearchResult[]>> {
    return safeExecute(
      async () => {
        // Check if FTS table exists
        const ftsExists = await this.idb.get(
          `
        SELECT name FROM sqlite_master
        WHERE type='table' AND name='entities_fts'
      `
        );

        if (!ftsExists) {
          logger.warn('FTS table not available, falling back to LIKE search');
          return this.likeFallbackSearch(query, entityTypes, limit);
        }

        // Sanitize query for FTS5 MATCH syntax
        const ftsQuery = this.sanitizeFtsQuery(query);
        if (!ftsQuery) {
          return [];
        }

        try {
          let sql = `
          SELECT e.*, f.rank
          FROM entities_fts f
          JOIN entities e ON e.id = f.id
          WHERE entities_fts MATCH ?
            AND e.is_current = 1
        `;

          const params: any[] = [ftsQuery];

          if (entityTypes && entityTypes.length > 0) {
            sql += ` AND e.type IN (${entityTypes.map(() => '?').join(',')})`;
            params.push(...entityTypes);
          }

          sql += ` ORDER BY f.rank`;

          const effectiveLimit = limit ?? 100;
          sql += ` LIMIT ?`;
          params.push(effectiveLimit);

          const stmt = this.prepare(sql);
          const rows = stmt.all(...params) as any[];

          return rows.map((row) => ({
            entity: this.rowToEntity(row),
            score: row.rank,
          }));
        } catch (ftsError) {
          // FTS query failed (corrupt index, syntax issue) — fall back to LIKE
          logger.warn('FTS query failed, falling back to LIKE search:', {
            query,
            error:
              ftsError instanceof Error ? ftsError.message : String(ftsError),
          });
          return this.likeFallbackSearch(query, entityTypes, limit);
        }
      },
      {
        service: this.serviceName,
        operation: 'fullTextSearch',
      }
    );
  }

  /**
   * Initialize FTS5 full-text search capability
   */
  private async initializeFTS(): Promise<void> {
    try {
      // Verify database is ready
      if (!this.db || !this.db.isConnected()) {
        logger.warn('Database not connected, skipping FTS initialization');
        return;
      }

      // Create FTS5 virtual table for full-text search
      // Note: FTS5 requires entities table to have INTEGER PRIMARY KEY or rowid
      this.execDDL(`
        CREATE VIRTUAL TABLE IF NOT EXISTS entities_fts USING fts5(
          id UNINDEXED,
          name,
          properties,
          content='entities',
          content_rowid='rowid'
        )
      `);

      // Create triggers to keep FTS in sync
      this.execDDL(`
        CREATE TRIGGER IF NOT EXISTS entities_fts_insert AFTER INSERT ON entities
        WHEN new.is_current = 1
        BEGIN
          INSERT INTO entities_fts(rowid, id, name, properties)
          VALUES (new.rowid, new.id, new.name, new.properties);
        END
      `);

      this.execDDL(`
        CREATE TRIGGER IF NOT EXISTS entities_fts_delete AFTER DELETE ON entities BEGIN
          INSERT INTO entities_fts(entities_fts, rowid, id, name, properties)
          VALUES ('delete', old.rowid, old.id, old.name, old.properties);
        END
      `);

      // Update trigger: remove old entry, re-insert only if still current
      this.execDDL(`
        CREATE TRIGGER IF NOT EXISTS entities_fts_update AFTER UPDATE ON entities BEGIN
          INSERT INTO entities_fts(entities_fts, rowid, id, name, properties)
          VALUES ('delete', old.rowid, old.id, old.name, old.properties);
          INSERT INTO entities_fts(rowid, id, name, properties)
          SELECT new.rowid, new.id, new.name, new.properties
          WHERE new.is_current = 1;
        END
      `);

      // Rebuild FTS index to ensure consistency with the entities table.
      // This is cheap (runs once at startup) and fixes stale/corrupt indexes.
      try {
        await this.idb.run(
          `INSERT INTO entities_fts(entities_fts) VALUES('rebuild')`
        );
        logger.info('FTS5 index rebuilt successfully');
      } catch (rebuildError) {
        // Rebuild can fail if content table schema drifted — repopulate instead
        logger.warn('FTS rebuild failed, repopulating from scratch:', {
          error:
            rebuildError instanceof Error
              ? rebuildError.message
              : String(rebuildError),
        });
        try {
          await this.idb.run(`DELETE FROM entities_fts`);
          await this.idb.run(
            `
            INSERT INTO entities_fts(rowid, id, name, properties)
            SELECT rowid, id, name, properties FROM entities WHERE is_current = 1
          `
          );
          logger.info('FTS5 repopulated from entities table');
        } catch (populateError) {
          logger.warn(
            'FTS population failed: entities table may not have rowid column',
            {
              error:
                populateError instanceof Error
                  ? populateError.message
                  : String(populateError),
            }
          );
        }
      }

      logger.info('FTS5 full-text search initialized successfully');
    } catch (error) {
      // FTS is optional - if it fails, service continues without FTS
      logger.warn(
        'FTS initialization failed, falling back to regular search:',
        error as Record<string, any>
      );
    }
  }

  private rowToEntity(row: any): Entity {
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties: JSON.parse(row.properties || '{}'),
      embedding: row.embedding,
      confidence: row.confidence,
      source: row.source,
      valid_from: row.valid_from,
      valid_to: row.valid_to,
      is_current: row.is_current,
      created_at: row.created_at,
      updated_at: row.updated_at,
      deleted_at: row.deleted_at || null,
      created_by: row.created_by,
      updated_by: row.updated_by,
    };
  }
}
