// SPDX-License-Identifier: EUPL-1.2
import type { RelationRepository } from '../../../../repositories/RelationRepository';
import type { Relation } from '../../RelationshipService.types';

/**
 * Helper class for batch relationship operations.
 * Delegates to RelationRepository for all database access.
 */
export class BatchOperationsHelper {
  /**
   * Fetch a chunk of relationships (internal helper).
   * Delegates to RelationRepository.fetchRelationChunk.
   */
  async fetchRelationChunk(
    relationRepo: RelationRepository,
    entityIds: string[],
    relationTypes: string[] | undefined,
    _rowToRelation: (row: any) => Relation
  ): Promise<Record<string, Relation[]>> {
    return relationRepo.fetchRelationChunk(
      entityIds,
      relationTypes
    ) as unknown as Record<string, Relation[]>;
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
