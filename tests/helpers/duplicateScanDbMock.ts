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

export function buildDuplicateScanDb(contactRows: RawContactRow[]) {
  const runMock = vi.fn().mockReturnValue({ changes: 1 });
  const prepare = vi.fn((sql: string) => {
    if (sql.includes('SELECT * FROM entities')) {
      return { all: () => contactRows, get: vi.fn(), run: vi.fn() };
    }
    return { all: () => [], get: vi.fn(() => null), run: runMock };
  });
  return { db: { prepare }, runMock };
}
