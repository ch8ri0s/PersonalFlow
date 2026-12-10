// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import {
  HIDDEN_SOURCES_JSON,
  recordedSourceSql,
} from '../../../../src/repositories/helpers/recordedSources';
import { HIDDEN_SOURCES } from '../../../../src/shared/hiddenSources';

describe('recordedSources (Story 89.5)', () => {
  it('binds the live HIDDEN_SOURCES list', () => {
    expect(JSON.parse(HIDDEN_SOURCES_JSON)).toEqual([...HIDDEN_SOURCES]);
  });

  it('keeps recorded sources and drops hidden ones, ignoring case and padding', () => {
    const db = new Database(':memory:');
    try {
      db.exec(`CREATE TABLE t (source TEXT NOT NULL)`);
      const insert = db.prepare('INSERT INTO t (source) VALUES (?)');
      for (const source of ['agent', 'gmail', ' Calendar ', 'manual']) {
        insert.run(source);
      }
      const rows = db
        .prepare(
          `SELECT source FROM t WHERE ${recordedSourceSql()} ORDER BY source`
        )
        .all(HIDDEN_SOURCES_JSON) as Array<{ source: string }>;
      expect(rows.map((r) => r.source)).toEqual(['agent', 'manual']);
    } finally {
      db.close();
    }
  });

  it('qualifies the column when asked', () => {
    expect(recordedSourceSql('ci.source')).toContain('lower(trim(ci.source))');
  });
});
