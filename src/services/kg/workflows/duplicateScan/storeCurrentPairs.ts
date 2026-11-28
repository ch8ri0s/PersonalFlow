// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-325 — the upsert that stores a duplicate suggestion only if both its
 * contacts are still current at the moment of the write. The check and the
 * upsert are one statement, so no delete can slip in between; the SELECT's
 * WHERE also disambiguates the upsert's ON CONFLICT clause. Extracted from
 * `DuplicateScanService` (max-lines).
 */

interface StorableSuggestion {
  id: string;
  contact1_id: string;
  contact2_id: string;
  confidence: number;
  match_reasons: unknown;
  status: string;
  created_at: string;
  updated_at: string;
}

export const STORE_CURRENT_PAIR_SQL = `
  INSERT INTO duplicate_suggestions
    (id, contact1_id, contact2_id, confidence, match_reasons, status, created_at, updated_at)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?
  WHERE EXISTS (SELECT 1 FROM entities WHERE id = ? AND is_current = 1)
    AND EXISTS (SELECT 1 FROM entities WHERE id = ? AND is_current = 1)
  ON CONFLICT(contact1_id, contact2_id) DO UPDATE SET
    confidence = excluded.confidence,
    match_reasons = excluded.match_reasons,
    updated_at = excluded.updated_at
`;

/** The bound parameters of {@link STORE_CURRENT_PAIR_SQL} for one row. */
export function storeCurrentPairParams(
  suggestion: StorableSuggestion
): unknown[] {
  return [
    suggestion.id,
    suggestion.contact1_id,
    suggestion.contact2_id,
    suggestion.confidence,
    JSON.stringify(suggestion.match_reasons),
    suggestion.status,
    suggestion.created_at,
    suggestion.updated_at,
    suggestion.contact1_id,
    suggestion.contact2_id,
  ];
}
