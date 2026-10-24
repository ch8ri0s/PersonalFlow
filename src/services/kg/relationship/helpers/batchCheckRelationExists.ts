// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';

/** Chunk size keeping each query under SQLite's 999-parameter limit (3 per check). */
const CHUNK_SIZE = 300;

/**
 * Batch check if relationships exist (prevents N+1 queries).
 *
 * Uses the idx_relations_unique_active index for fast lookups.
 *
 * @param db - Database access
 * @param checks - Array of relationship triplets to check
 * @returns Set of existing relationship keys (format: "from:to:type")
 */
export async function batchCheckRelationExists(
  db: IDatabaseAccess,
  checks: Array<{ from: string; to: string; type: string }>
): Promise<Set<string>> {
  if (checks.length === 0) return new Set();

  type ExistingRow = {
    from_entity_id: string;
    to_entity_id: string;
    relation_type: string;
  };

  const chunkQueries: Array<Promise<ExistingRow[]>> = [];
  for (let i = 0; i < checks.length; i += CHUNK_SIZE) {
    const chunk = checks.slice(i, i + CHUNK_SIZE);

    // Build UNION ALL query for batch checking
    const queries = chunk
      .map(
        () => `
        SELECT from_entity_id, to_entity_id, relation_type
        FROM relations
        WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?
          AND is_current = 1 AND deleted_at IS NULL
      `
      )
      .join(' UNION ALL ');

    const params = chunk.flatMap((c) => [c.from, c.to, c.type]);
    chunkQueries.push(db.all<ExistingRow>(queries, params));
  }

  // Read-only and order-independent: the chunks can run together.
  const existingSet = new Set<string>();
  for (const rows of await Promise.all(chunkQueries)) {
    for (const row of rows) {
      existingSet.add(
        `${row.from_entity_id}:${row.to_entity_id}:${row.relation_type}`
      );
    }
  }

  return existingSet;
}
