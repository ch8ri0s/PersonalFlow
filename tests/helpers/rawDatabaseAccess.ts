// SPDX-License-Identifier: EUPL-1.2
/**
 * The slice of `IDatabaseAccess` a repository that reads through
 * `db.prepare(...)` and groups writes with `db.withTransaction(...)` needs,
 * over a raw better-sqlite3 handle.
 *
 * Several merge harnesses used to hand `FieldProvenanceRepository` the raw
 * handle cast to `IDatabaseAccess`. That worked while the repository only
 * called `prepare`; DW-363's `replaceForEntity` also calls `withTransaction`,
 * which the raw handle lacks. better-sqlite3's `transaction()` opens a
 * SAVEPOINT when a transaction is already open (a merge runs inside one), as
 * `MainDatabaseService.withTransaction` does.
 */
import type Database from 'better-sqlite3';
import type { IDatabaseAccess } from '../../src/types/IDatabaseAccess';

export function rawDatabaseAccess(raw: Database.Database): IDatabaseAccess {
  return {
    db: raw,
    prepare: (sql: string) => raw.prepare(sql),
    exec: (sql: string) => raw.exec(sql),
    withTransaction: <T>(callback: () => T): T => raw.transaction(callback)(),
  } as unknown as IDatabaseAccess;
}
