// SPDX-License-Identifier: EUPL-1.2
import type { Relation } from '../../RelationshipService.types';

/**
 * Helper class for batch relationship operations
 * Extracted from RelationshipCRUDService to reduce file size
 */
export class BatchOperationsHelper {
  /**
   * Fetch a chunk of relationships (internal helper)
   */
  async fetchRelationChunk(
    db: any,
    entityIds: string[],
    relationTypes: string[] | undefined,
    rowToRelation: (row: any) => Relation
  ): Promise<Record<string, Relation[]>> {
    // WORKAROUND: better-sqlite3 bug - SELECT queries ignore is_current in WHERE clause
    // Solution: Query without is_current filter, then filter in application code
    const placeholders = entityIds.map(() => '?').join(',');
    let query = `
      SELECT * FROM relations
      WHERE from_entity_id IN (${placeholders})
    `;

    const params: any[] = [...entityIds];

    // Add relation type filter if provided
    if (relationTypes && relationTypes.length > 0) {
      const typePlaceholders = relationTypes.map(() => '?').join(',');
      query += ` AND relation_type IN (${typePlaceholders})`;
      params.push(...relationTypes);
    }

    query += ' ORDER BY from_entity_id, created_at DESC';

    const stmt = db.prepare(query);
    const rows = stmt.all(...params) as any[];

    // Application-level filtering for is_current
    const filteredRows = rows.filter((row) => row.is_current === 1);

    // Group results by entity ID
    const grouped: Record<string, Relation[]> = {};

    for (const entityId of entityIds) {
      grouped[entityId] = [];
    }

    for (const row of filteredRows) {
      const relation = rowToRelation(row);
      if (!grouped[relation.from_entity_id]) {
        grouped[relation.from_entity_id] = [];
      }
      grouped[relation.from_entity_id].push(relation);
    }

    return grouped;
  }

  /**
   * Process batch relationships with chunking
   */
  async processBatchRelationships(
    entityIds: string[],
    relationTypes: string[] | undefined,
    fetchChunk: (
      entityIds: string[],
      relationTypes?: string[]
    ) => Promise<Record<string, Relation[]>>
  ): Promise<Record<string, Relation[]>> {
    // Handle empty input
    if (!entityIds || entityIds.length === 0) {
      return {};
    }

    // Chunk large requests to prevent SQLite query planning issues
    // SQLite optimizes best with < 500 parameters
    const CHUNK_SIZE = 500;
    const results: Record<string, Relation[]> = {};

    // Initialize results for all entity IDs
    for (const entityId of entityIds) {
      results[entityId] = [];
    }

    // Process in chunks
    for (let i = 0; i < entityIds.length; i += CHUNK_SIZE) {
      const chunk = entityIds.slice(i, i + CHUNK_SIZE);
      const chunkResults = await fetchChunk(chunk, relationTypes);

      // Merge chunk results
      for (const [entityId, relations] of Object.entries(chunkResults)) {
        results[entityId] = relations;
      }
    }

    return results;
  }
}
