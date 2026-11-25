// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-334 — the blocklist service against the schema the migrations really
 * produce.
 *
 * `SuggestionBlocklistService` once inserted `(id, email, reason,
 * dismissed_by, suggestion_id)` with a UUID id, into a table that migration
 * 20260214100000 had rebuilt with an INTEGER AUTOINCREMENT id and no
 * `suggestion_id`. Every insert failed and the error was swallowed, so a
 * dismissed email was never blocklisted. Tests did not see it because they
 * built the older table shape by hand.
 *
 * This file runs the full migration chain with the production runner and
 * pins: every service method works on that database, and the shared test
 * schema (`tests/helpers/blocklist-schema.ts`) has the same columns.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('fs');
vi.unmock('node:fs');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';

import { createMigrator } from '../../../src/database/migrationConfig';
import { SuggestionBlocklistService } from '../../../src/services/kg/workflows/suggestionApproval/SuggestionBlocklistService';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';
import { logger } from '../../../src/utils/logger';
import { DISMISSED_EMAIL_BLOCKLIST_DDL } from '../../helpers/blocklist-schema';
import { createDatabaseWrapper } from '../../helpers/facade-factory';

interface ColumnInfo {
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
  pk: number;
}

function columns(handle: BetterSqlite3.Database): ColumnInfo[] {
  const rows = handle
    .prepare("PRAGMA table_xinfo('dismissed_email_blocklist')")
    .all() as ColumnInfo[];
  return rows.map(({ name, type, notnull, dflt_value, pk }) => ({
    name,
    type,
    notnull,
    dflt_value,
    pk,
  }));
}

describe('dismissed_email_blocklist on a fully migrated database (DW-334)', () => {
  let db: BetterSqlite3.Database;
  let service: SuggestionBlocklistService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    await createMigrator(db).up();
    service = new SuggestionBlocklistService(
      createDatabaseWrapper(db) as IDatabaseAccess
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    db.close();
  });

  it('blocklists a dismissed email without logging a failure', async () => {
    const errorSpy = vi.spyOn(logger, 'error');
    const warnSpy = vi.spyOn(logger, 'warn');

    await service.addToBlocklist(' Ada@Example.com ', 'user_dismissed', 'u1');

    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    expect(
      db
        .prepare(
          'SELECT email, reason, dismissed_by FROM dismissed_email_blocklist'
        )
        .all()
    ).toEqual([
      {
        email: 'ada@example.com',
        reason: 'user_dismissed',
        dismissed_by: 'u1',
      },
    ]);
  });

  it('reads, lists and removes on the migrated schema', async () => {
    await service.addToBlocklist('ada@example.com');
    await service.addToBlocklist('bob@example.com');
    await service.addToBlocklist('ADA@example.com'); // duplicate, ignored

    expect(await service.isEmailBlocked('Ada@Example.com')).toBe(true);
    expect(await service.isEmailBlocked('nobody@example.com')).toBe(false);
    expect(await service.getBlockedEmails()).toEqual([
      'bob@example.com',
      'ada@example.com',
    ]);
    expect(await service.removeFromBlocklist('ada@example.com')).toBe(true);
    expect(await service.getBlockedEmails()).toEqual(['bob@example.com']);
  });

  it('matches the shared hand-built test schema, column for column', () => {
    const handBuilt = new Database(':memory:');
    handBuilt.exec(DISMISSED_EMAIL_BLOCKLIST_DDL);

    expect(columns(handBuilt)).toEqual(columns(db));

    handBuilt.close();
  });
});
