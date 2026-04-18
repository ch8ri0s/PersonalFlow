// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityBatchFetcher - Handles batch fetching of entities to prevent N+1 queries.
 * Delegates to EntityRepository for all database access.
 */

import type { EntityRepository } from '../../../../repositories/EntityRepository';
import type { DatabaseService } from '../../../../types/services';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';

/**
 * Batch fetches entities by IDs (prevents N+1 queries).
 * Delegates to EntityRepository.batchGetByIds.
 *
 * @param dbOrRepo - DatabaseService, IDatabaseAccess, or EntityRepository
 * @param ids - Array of entity IDs to fetch
 * @param rowToEntity - Function to convert database row to entity (legacy, ignored when repo is used)
 * @returns Array of entities (only is_current=1 rows)
 */
export async function batchGetEntities(
  dbOrRepo: DatabaseService | IDatabaseAccess | EntityRepository,
  ids: string[],
  rowToEntity: (row: any) => any
): Promise<any[]> {
  if (ids.length === 0) {
    return [];
  }

  // Check if we got an EntityRepository (has batchGetByIds)
  if ('batchGetByIds' in dbOrRepo) {
    return (dbOrRepo as EntityRepository).batchGetByIds(ids);
  }

  // Legacy path: raw DatabaseService — kept for backward compat during migration
  const db = dbOrRepo as DatabaseService;
  const dbInstance = db.db;
  if (!dbInstance) {
    throw new Error('Database not initialized');
  }

  const uniqueIds = Array.from(new Set(ids));
  const chunkSize = 500;
  const allEntities: any[] = [];

  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');

    const stmt = dbInstance.prepare(`
      SELECT * FROM entities
      WHERE id IN (${placeholders})
    `);

    const rows = stmt.all(...chunk) as any[];

    // Application-level filtering for is_current (bug workaround)
    const activeRows = rows.filter((row) => row.is_current === 1);
    allEntities.push(...activeRows.map((row) => rowToEntity(row)));
  }

  return allEntities;
}
