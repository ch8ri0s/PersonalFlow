/* eslint-disable max-lines-per-function -- FTS initialization requires extensive SQL setup */
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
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

  constructor(db: DatabaseService) {
    super('FullTextSearchService', db);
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
      const stmt = this.db.db.prepare(normalizedSql);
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
   * Full-text search using SQLite FTS5
   */
  async fullTextSearch(
    query: string,
    entityTypes?: EntityType[]
  ): Promise<ServiceResult<SearchResult[]>> {
    return safeExecute(
      async () => {
        // Check if FTS table exists and is populated
        const ftsExists = this.db.db
          .prepare(
            `
        SELECT name FROM sqlite_master
        WHERE type='table' AND name='entities_fts'
      `
          )
          .get();

        if (!ftsExists) {
          // Fall back to regular search if FTS not available
          logger.warn('FTS table not available, returning empty results');
          return [];
        }

        let sql = `
        SELECT e.*, f.rank
        FROM entities_fts f
        JOIN entities e ON e.id = f.rowid
        WHERE entities_fts MATCH ?
          AND e.is_current = 1
      `;

        const params: any[] = [query];

        if (entityTypes && entityTypes.length > 0) {
          sql += ` AND e.type IN (${entityTypes.map(() => '?').join(',')})`;
          params.push(...entityTypes);
        }

        sql += ` ORDER BY f.rank`;

        const stmt = this.prepare(sql);
        const rows = stmt.all(...params) as any[];

        return rows.map((row) => ({
          entity: this.rowToEntity(row),
          score: row.rank,
        }));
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
      this.db.db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS entities_fts USING fts5(
          id UNINDEXED,
          name,
          properties,
          content='entities',
          content_rowid='rowid'
        )
      `);

      // Create triggers to keep FTS in sync
      this.db.db.exec(`
        CREATE TRIGGER IF NOT EXISTS entities_fts_insert AFTER INSERT ON entities BEGIN
          INSERT INTO entities_fts(rowid, id, name, properties)
          VALUES (new.rowid, new.id, new.name, new.properties);
        END
      `);

      this.db.db.exec(`
        CREATE TRIGGER IF NOT EXISTS entities_fts_delete AFTER DELETE ON entities BEGIN
          INSERT INTO entities_fts(entities_fts, rowid, id, name, properties)
          VALUES ('delete', old.rowid, old.id, old.name, old.properties);
        END
      `);

      this.db.db.exec(`
        CREATE TRIGGER IF NOT EXISTS entities_fts_update AFTER UPDATE ON entities BEGIN
          INSERT INTO entities_fts(entities_fts, rowid, id, name, properties)
          VALUES ('delete', old.rowid, old.id, old.name, old.properties);
          INSERT INTO entities_fts(rowid, id, name, properties)
          VALUES (new.rowid, new.id, new.name, new.properties);
        END
      `);

      // Populate FTS table if empty
      // Use a safer query that handles missing rowid gracefully
      const ftsCountResult = this.db.db
        .prepare(`SELECT COUNT(*) as count FROM entities_fts`)
        .get();

      if (ftsCountResult && ftsCountResult.count === 0) {
        // Only populate if entities table has rowid column
        try {
          this.db.db.exec(`
            INSERT INTO entities_fts(rowid, id, name, properties)
            SELECT rowid, id, name, properties FROM entities WHERE is_current = 1
          `);
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
        } catch (_populateError) {
          // If rowid doesn't exist, FTS won't work - that's okay
          logger.warn(
            'FTS population skipped: entities table may not have rowid column'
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
      encrypted_properties: row.encrypted_properties,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: Boolean(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
      updated_by: row.updated_by,
    };
  }
}