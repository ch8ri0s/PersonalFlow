// SPDX-License-Identifier: EUPL-1.2
/**
 * Minimal better-sqlite3 stand-in for DuplicateScanService unit tests.
 *
 * `runFullScan` only needs `SELECT * FROM entities` to return the contact
 * pool; every other statement (duplicate_suggestions INSERT, lookups) gets an
 * inert handle whose `run` is captured so tests can assert on persistence.
 */
import { vi } from 'vitest';

export interface RawContactRow {
  id: string;
  type: string;
  properties: string;
  is_current: number;
  created_at: string;
  updated_at: string;
}

export function contactRow(
  id: string,
  props: Record<string, unknown>
): RawContactRow {
  return {
    id,
    type: 'Contact',
    properties: JSON.stringify(props),
    is_current: 1,
    created_at: '2024-01-01',
    updated_at: '2024-01-01',
  };
}

/**
 * `deletedDuringScan` simulates contacts soft-deleted after the scan read its
 * pool: they are returned by the pool read but not by the DW-325
 * `is_current` check that filters the scan's pairs.
 */
/**
 * The DW-325 batched currency check: a SELECT on `entities` filtered on
 * `is_current = 1` and an `id IN (…)` list. Matched on those parts, not one
 * exact literal, so a reworded query still reaches this branch.
 */
function isCurrentIdsQuery(sql: string): boolean {
  return (
    /\bFROM\s+entities\b/i.test(sql) &&
    /\bis_current\s*=\s*1\b/i.test(sql) &&
    /\bid\s+IN\s*\(/i.test(sql)
  );
}

export function buildDuplicateScanDb(
  contactRows: RawContactRow[],
  deletedDuringScan: string[] = []
) {
  const runMock = vi.fn().mockReturnValue({ changes: 1 });
  const prepare = vi.fn((sql: string) => {
    if (sql.includes('SELECT * FROM entities')) {
      return { all: () => contactRows, get: vi.fn(), run: vi.fn() };
    }
    if (isCurrentIdsQuery(sql)) {
      return {
        all: (...ids: string[]) =>
          contactRows
            .filter(
              (r) =>
                ids.includes(r.id) &&
                r.is_current === 1 &&
                !deletedDuringScan.includes(r.id)
            )
            .map((r) => ({ id: r.id })),
        get: vi.fn(),
        run: vi.fn(),
      };
    }
    return { all: () => [], get: vi.fn(() => null), run: runMock };
  });
  return { db: { prepare }, runMock };
}
