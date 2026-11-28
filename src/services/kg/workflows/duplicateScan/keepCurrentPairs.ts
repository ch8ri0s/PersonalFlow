// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-325 — keep only the duplicate pairs whose two contacts are still
 * current. The scan scores the contacts it read at the start, so a contact
 * soft-deleted while it ran must not reach a caller (stored or not).
 *
 * One batched `is_current` read, chunked under SQLite's bound-parameter
 * limit. Extracted from `DuplicateScanService` (max-lines).
 */

export interface ContactPair {
  contact1_id: string;
  contact2_id: string;
}

type IdQuery = (sql: string, params: string[]) => Array<{ id: string }>;

const CHUNK = 500;

/** The subset of `ids` that are current entities. */
export function selectCurrentEntityIds(
  ids: string[],
  query: IdQuery
): Set<string> {
  const unique = [...new Set(ids)];
  const current = new Set<string>();
  for (let i = 0; i < unique.length; i += CHUNK) {
    const chunk = unique.slice(i, i + CHUNK);
    const placeholders = chunk.map(() => '?').join(', ');
    const rows = query(
      `SELECT id FROM entities WHERE is_current = 1 AND id IN (${placeholders})`,
      chunk
    );
    for (const row of rows) current.add(row.id);
  }
  return current;
}

export function keepCurrentPairs<T extends ContactPair>(
  pairs: T[],
  query: IdQuery
): T[] {
  if (pairs.length === 0) return pairs;
  const current = selectCurrentEntityIds(
    pairs.flatMap((p) => [p.contact1_id, p.contact2_id]),
    query
  );
  return pairs.filter(
    (p) => current.has(p.contact1_id) && current.has(p.contact2_id)
  );
}
