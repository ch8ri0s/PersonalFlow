import { DatabaseService as BaseDatabaseService } from '../../BaseService';
import type { ServiceResult, DatabaseService } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity } from '../EntityService.types';

export interface FTSIndexStats {
  total_indexed: number;
  last_indexed_at: Date | null;
  index_size_kb: number;
}

export class SearchIndexService extends BaseDatabaseService {
  constructor(db: DatabaseService) {
    super('SearchIndexService', db);
  }

  protected async initializeService(): Promise<void> {
    await this.initializeFTS();
  }

  private async initializeFTS(): Promise<void> {
    // Create FTS5 virtual table for full-text search
    const createFTS = `
      CREATE VIRTUAL TABLE IF NOT EXISTS entities_fts USING fts5(
        id UNINDEXED,
        type,
        name,
        content,
        content='entities',
        content_rowid='rowid',
        tokenize='porter unicode61'
      );
    `;

    // Execute DDL using db.exec
    if (!(this.db as any)?.db?.exec) {
      throw new Error('Database exec not available');
    }
    (this.db as any).db.exec(createFTS);

    // Create triggers to keep FTS index in sync
    this.createFTSTriggers();

    // Check if FTS index needs initial population
    const needsPopulation = await this.checkFTSPopulation();
    if (needsPopulation) {
      await this.rebuildFTSIndex();
    }
  }

  private createFTSTriggers(): void {
    // Trigger for INSERT
    const insertTrigger = `
      CREATE TRIGGER IF NOT EXISTS entities_fts_insert
      AFTER INSERT ON entities
      WHEN NEW.is_current = 1
      BEGIN
        INSERT INTO entities_fts(id, type, name, content)
        VALUES (
          NEW.id,
          NEW.type,
          NEW.name,
          NEW.name || ' ' || json_extract(NEW.properties, '$')
        );
      END;
    `;

    // Trigger for UPDATE
    const updateTrigger = `
      CREATE TRIGGER IF NOT EXISTS entities_fts_update
      AFTER UPDATE ON entities
      WHEN NEW.is_current = 1
      BEGIN
        UPDATE entities_fts
        SET
          type = NEW.type,
          name = NEW.name,
          content = NEW.name || ' ' || json_extract(NEW.properties, '$')
        WHERE id = NEW.id;
      END;
    `;

    // Trigger for DELETE (soft delete)
    const deleteTrigger = `
      CREATE TRIGGER IF NOT EXISTS entities_fts_delete
      AFTER UPDATE ON entities
      WHEN NEW.is_current = 0 AND OLD.is_current = 1
      BEGIN
        DELETE FROM entities_fts WHERE id = NEW.id;
      END;
    `;

    // Execute DDL using db.exec
    if (!(this.db as any)?.db?.exec) {
      throw new Error('Database exec not available');
    }
    (this.db as any).db.exec(insertTrigger);
    (this.db as any).db.exec(updateTrigger);
    (this.db as any).db.exec(deleteTrigger);
  }

  private async checkFTSPopulation(): Promise<boolean> {
    const result = this.executeQuerySingle<{ count: number }>(
      'SELECT COUNT(*) as count FROM entities_fts'
    );
    return result?.count === 0;
  }

  async rebuildFTSIndex(): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        // Clear existing FTS data
        if (!(this.db as any)?.db?.exec) {
          throw new Error('Database exec not available');
        }
        (this.db as any).db.exec('DELETE FROM entities_fts');

        // Repopulate from entities table
        const sql = `
          INSERT INTO entities_fts(id, type, name, content)
          SELECT
            id,
            type,
            name,
            name || ' ' || json_extract(properties, '$')
          FROM entities
          WHERE is_current = 1
        `;

        (this.db as any).db.exec(sql);

        // Optimize the FTS index
        (this.db as any).db.exec(
          "INSERT INTO entities_fts(entities_fts) VALUES('optimize')"
        );
      },
      { service: this.serviceName, operation: 'rebuildFTSIndex' }
    );
  }

  async indexEntity(entity: Entity): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const content = `${entity.name} ${JSON.stringify(entity.properties)}`;

        this.executeStatement(
          `
          INSERT OR REPLACE INTO entities_fts(id, type, name, content)
          VALUES (?, ?, ?, ?)
        `,
          [entity.id, entity.type, entity.name, content]
        );
      },
      { service: this.serviceName, operation: 'indexEntity' }
    );
  }

  async removeFromIndex(entityId: string): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        this.executeStatement('DELETE FROM entities_fts WHERE id = ?', [
          entityId,
        ]);
      },
      { service: this.serviceName, operation: 'removeFromIndex' }
    );
  }

  async batchIndexEntities(entities: Entity[]): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        // Use database transaction
        if (!(this.db as any)?.db?.transaction) {
          throw new Error('Database transaction support not available');
        }

        const transaction = (this.db as any).db.transaction(
          (items: Entity[]) => {
            for (const entity of items) {
              const content = `${entity.name} ${JSON.stringify(entity.properties)}`;
              this.executeStatement(
                `
                INSERT OR REPLACE INTO entities_fts(id, type, name, content)
                VALUES (?, ?, ?, ?)
              `,
                [entity.id, entity.type, entity.name, content]
              );
            }
          }
        );

        transaction(entities);
      },
      { service: this.serviceName, operation: 'batchIndexEntities' }
    );
  }

  async optimizeIndex(): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        if (!(this.db as any)?.db?.exec) {
          throw new Error('Database exec not available');
        }
        (this.db as any).db.exec(
          "INSERT INTO entities_fts(entities_fts) VALUES('optimize')"
        );
      },
      { service: this.serviceName, operation: 'optimizeIndex' }
    );
  }

  async getIndexStats(): Promise<ServiceResult<FTSIndexStats>> {
    return safeExecute(
      async () => {
        const countResult = this.executeQuerySingle<{ count: number }>(
          'SELECT COUNT(*) as count FROM entities_fts'
        );

        // Get index size using SQLite page stats
        const sizeResult = this.executeQuerySingle<{ size_kb: number }>(`
          SELECT
            (page_count * page_size / 1024.0) as size_kb
          FROM pragma_page_count('entities_fts'), pragma_page_size()
        `);

        return {
          total_indexed: countResult?.count || 0,
          last_indexed_at: null, // Would need separate tracking table
          index_size_kb: Math.round(sizeResult?.size_kb || 0),
        };
      },
      { service: this.serviceName, operation: 'getIndexStats' }
    );
  }

  async searchFTS(
    searchTerm: string,
    entityType?: string,
    limit: number = 100
  ): Promise<
    ServiceResult<
      Array<{ id: string; type: string; name: string; rank: number }>
    >
  > {
    return safeExecute(
      async () => {
        const sql = `
          SELECT
            id,
            type,
            name,
            rank
          FROM entities_fts
          WHERE content MATCH ?
            ${entityType ? 'AND type = ?' : ''}
          ORDER BY rank
          LIMIT ?
        `;

        const params = entityType
          ? [searchTerm, entityType, limit]
          : [searchTerm, limit];
        const results = this.executeQuery<any>(sql, params);

        return results.map((row) => ({
          id: row.id,
          type: row.type,
          name: row.name,
          rank: row.rank,
        }));
      },
      { service: this.serviceName, operation: 'searchFTS' }
    );
  }

  async suggestCompletions(
    prefix: string,
    entityType?: string,
    limit: number = 10
  ): Promise<ServiceResult<string[]>> {
    return safeExecute(
      async () => {
        const sql = `
          SELECT DISTINCT name
          FROM entities_fts
          WHERE name MATCH ?
            ${entityType ? 'AND type = ?' : ''}
          ORDER BY rank
          LIMIT ?
        `;

        const searchTerm = `${prefix}*`;
        const params = entityType
          ? [searchTerm, entityType, limit]
          : [searchTerm, limit];
        const results = this.executeQuery<any>(sql, params);

        return results.map((row) => row.name);
      },
      { service: this.serviceName, operation: 'suggestCompletions' }
    );
  }

  async createVectorIndex(): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        // Create index on embedding column for faster vector searches
        const sql = `
          CREATE INDEX IF NOT EXISTS idx_entities_embedding
          ON entities(embedding)
          WHERE embedding IS NOT NULL AND is_current = 1
        `;

        if (!(this.db as any)?.db?.exec) {
          throw new Error('Database exec not available');
        }
        (this.db as any).db.exec(sql);
      },
      { service: this.serviceName, operation: 'createVectorIndex' }
    );
  }

  async getVectorIndexStats(): Promise<
    ServiceResult<{
      entities_with_embeddings: number;
      total_entities: number;
      coverage_percentage: number;
    }>
  > {
    return safeExecute(
      async () => {
        const result = this.executeQuerySingle<{
          total: number;
          with_embeddings: number;
        }>(`
          SELECT
            COUNT(*) as total,
            SUM(CASE WHEN embedding IS NOT NULL THEN 1 ELSE 0 END) as with_embeddings
          FROM entities
          WHERE is_current = 1
        `);

        const coveragePercentage =
          result && result.total > 0
            ? (result.with_embeddings / result.total) * 100
            : 0;

        return {
          entities_with_embeddings: result?.with_embeddings || 0,
          total_entities: result?.total || 0,
          coverage_percentage: Math.round(coveragePercentage * 100) / 100,
        };
      },
      { service: this.serviceName, operation: 'getVectorIndexStats' }
    );
  }
}
