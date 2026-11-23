// SPDX-License-Identifier: EUPL-1.2
import { visibleEntityTypeSql } from '../../../types/kg/hiddenKinds';
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity, EntityType } from '../EntityService.types';
import { logger } from '../../../utils/logger';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { RowTransformers } from './helpers/RowTransformers';
import {
  agentCompanyBlindMatchSql,
  agentQueryTokens,
  agentScopedEntitySql,
  type AgentReadScope,
  type SqlFragment,
} from '../../../types/kg/agentReadScope';

/**
 * Story 72.5: the agent-scope conditions on an FTS or LIKE hit — the entity
 * is in scope, and a contact whose company is hidden must match every query
 * token on its name or its company-blind properties (D2).
 */
function agentScopedFtsConditions(
  alias: string,
  query: string,
  scope: AgentReadScope
): SqlFragment {
  const blind = agentCompanyBlindMatchSql(
    alias,
    scope,
    agentQueryTokens(query)
  );
  return {
    sql: `${agentScopedEntitySql(alias)} AND ${blind.sql}`,
    params: blind.params,
  };
}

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
  private readonly stmtCache: Map<string, any> = new Map();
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
    const normalizedSql = sql.replaceAll(/\s+/g, ' ').trim();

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
   * (e.g. `-`, `OR`, `AND`, `NOT`, `*`, parentheses), then marks it as a
   * prefix (`"sch"*`) so a search box matches while the word is still being
   * typed: "sch" finds "Schaer". The `*` sits outside the quotes, so a `*`
   * the user typed stays a literal.
   */
  private sanitizeFtsQuery(query: string): string {
    const trimmed = query.trim();
    if (!trimmed) return '';

    // Split into tokens and quote each one so FTS5 treats them as literals.
    // Escape any embedded double-quotes within each token.
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    return tokens.map((token) => `"${token.replaceAll('"', '""')}"*`).join(' ');
  }

  /**
   * LIKE-based fallback search when FTS is unavailable or fails.
   * Searches entity name and properties with case-insensitive LIKE.
   */
  private likeFallbackSearch(
    query: string,
    entityTypes?: EntityType[],
    limit?: number,
    agent_scope?: AgentReadScope
  ): SearchResult[] {
    const pattern = `%${query}%`;

    let sql = `
      SELECT * FROM entities
      WHERE is_current = 1
        AND (name LIKE ? COLLATE NOCASE OR properties LIKE ? COLLATE NOCASE)
        AND ${visibleEntityTypeSql()}
    `;

    const params: any[] = [pattern, pattern];

    if (agent_scope) {
      // Story 72.5: scoped, with the D2 company-blind token re-check.
      const scoped = agentScopedFtsConditions('e', query, agent_scope);
      sql = `
      SELECT e.* FROM entities e
      WHERE e.is_current = 1
        AND (e.name LIKE ? COLLATE NOCASE OR e.properties LIKE ? COLLATE NOCASE)
        AND ${visibleEntityTypeSql('e.type')}
        AND ${scoped.sql}
    `;
      params.push(...scoped.params);
    }

    if (entityTypes && entityTypes.length > 0) {
      sql += ` AND type IN (${entityTypes.map(() => '?').join(',')})`;
      params.push(...entityTypes);
    }

    sql += ` ORDER BY name COLLATE NOCASE LIMIT ?`;
    params.push(limit ?? 50);

    const stmt = this.prepare(sql);
    const rows = stmt.all(...params) as any[];

    return rows.map((row) => ({
      entity: RowTransformers.rowToEntity(row),
      score: 0,
    }));
  }

  /**
   * Full-text search using SQLite FTS5 with LIKE fallback
   */
  async fullTextSearch(
    query: string,
    entityTypes?: EntityType[],
    limit?: number,
    agent_scope?: AgentReadScope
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
          return this.likeFallbackSearch(
            query,
            entityTypes,
            limit,
            agent_scope
          );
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
            AND ${visibleEntityTypeSql('e.type')}
        `;

          const params: any[] = [ftsQuery];

          if (agent_scope) {
            const scoped = agentScopedFtsConditions('e', query, agent_scope);
            sql += ` AND ${scoped.sql}`;
            params.push(...scoped.params);
          }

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
            entity: RowTransformers.rowToEntity(row),
            score: row.rank,
          }));
        } catch (ftsError) {
          // FTS query failed (corrupt index, syntax issue) — fall back to LIKE
          logger.warn('FTS query failed, falling back to LIKE search:', {
            query,
            error:
              ftsError instanceof Error ? ftsError.message : String(ftsError),
          });
          return this.likeFallbackSearch(
            query,
            entityTypes,
            limit,
            agent_scope
          );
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
      if (!this.db?.isConnected()) {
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

      // Create triggers to keep FTS in sync.
      //
      // Invariant: entities_fts mirrors the entities table exactly — EVERY
      // row is indexed, including soft-deleted (is_current = 0) ones. This is
      // the canonical FTS5 external-content trigger pair, and it is the only
      // invariant compatible with the startup 'rebuild' below, which always
      // indexes the whole content table. Soft-deleted entities never surface
      // in results because fullTextSearch (and the LIKE fallback) filter on
      // `is_current = 1` at query time.
      //
      // History: the previous triggers guarded the insert legs with
      // `is_current = 1` but fired the FTS 'delete' command unconditionally.
      // Soft delete therefore removed the index row, and the restore (undo)
      // UPDATE then issued an external-content 'delete' for a row absent from
      // the index — which corrupts the FTS doclists and rolled the restore
      // transaction back with SQLITE_CORRUPT_VTAB (contact-delete Undo bug).
      // Symmetric, unconditional triggers make that drift impossible.
      //
      // Drop-then-create (instead of IF NOT EXISTS) so databases that still
      // carry the old asymmetric triggers self-heal on startup; the rebuild
      // below then repairs any drift they already caused.
      this.execDDL(`DROP TRIGGER IF EXISTS entities_fts_insert`);
      this.execDDL(`DROP TRIGGER IF EXISTS entities_fts_delete`);
      this.execDDL(`DROP TRIGGER IF EXISTS entities_fts_update`);

      this.execDDL(`
        CREATE TRIGGER entities_fts_insert AFTER INSERT ON entities BEGIN
          INSERT INTO entities_fts(rowid, id, name, properties)
          VALUES (new.rowid, new.id, new.name, new.properties);
        END
      `);

      this.execDDL(`
        CREATE TRIGGER entities_fts_delete AFTER DELETE ON entities BEGIN
          INSERT INTO entities_fts(entities_fts, rowid, id, name, properties)
          VALUES ('delete', old.rowid, old.id, old.name, old.properties);
        END
      `);

      this.execDDL(`
        CREATE TRIGGER entities_fts_update AFTER UPDATE ON entities BEGIN
          INSERT INTO entities_fts(entities_fts, rowid, id, name, properties)
          VALUES ('delete', old.rowid, old.id, old.name, old.properties);
          INSERT INTO entities_fts(rowid, id, name, properties)
          VALUES (new.rowid, new.id, new.name, new.properties);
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
          // 'delete-all' is the supported external-content command to empty
          // the index without reading the (possibly drifted) content table.
          // Repopulate with ALL rows — the index must mirror the entities
          // table exactly (same invariant the triggers maintain).
          await this.idb.run(
            `INSERT INTO entities_fts(entities_fts) VALUES('delete-all')`
          );
          await this.idb.run(
            `
            INSERT INTO entities_fts(rowid, id, name, properties)
            SELECT rowid, id, name, properties FROM entities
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
}
