// SPDX-License-Identifier: EUPL-1.2
/**
 * In-memory SQLite fixture for the Story 54.2 host contact-sync tests.
 * `entities` is a minimal FK-target stub (the real table lives in the
 * monolithic KG core migration); every sync table runs its REAL migration so
 * schema drift fails here instead of silently diverging from production.
 */
import Database from 'better-sqlite3';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';
import type { ContactCreationWorkflowOptions } from '../../../../../../src/services/kg/workflows/contactWorkflow/ContactWorkflowFacade.types';
import type { ContactSyncContactCreator } from '../../../../../../src/services/kg/integrations/contactSync/contactSyncEntityResolver';
import { up as upContactSourceRecords } from '../../../../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';
import { up as upSyncStatus } from '../../../../../../src/database/migrations/20260712000000-sync-status';
import { up as upSyncConflicts } from '../../../../../../src/database/migrations/20260713000000-sync-conflicts';
import { up as upSyncStatusQuarantine } from '../../../../../../src/database/migrations/20260719000000-add-sync-status-quarantine';
import { up as upSyncCursors } from '../../../../../../src/database/migrations/20260920010000-add-sync-cursors';

export interface ContactSyncTestDb {
  rawDb: Database.Database;
  db: IDatabaseAccess;
}

export async function createContactSyncTestDb(): Promise<ContactSyncTestDb> {
  const rawDb = new Database(':memory:');
  rawDb.pragma('foreign_keys = ON');
  rawDb.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      is_current INTEGER NOT NULL DEFAULT 1,
      properties TEXT
    );
  `);
  await upContactSourceRecords(rawDb);
  await upSourceOnContactSourceRecords(rawDb);
  await upSyncStatus(rawDb);
  await upSyncConflicts(rawDb);
  await upSyncStatusQuarantine(rawDb);
  upSyncCursors(rawDb);
  const db = {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: async (sql: string, params?: unknown[]) =>
      rawDb.prepare(sql).all(...(params ?? [])) as any[],
    get: async (sql: string, params?: unknown[]) =>
      rawDb.prepare(sql).get(...(params ?? [])),
    run: async (sql: string, params?: unknown[]) =>
      rawDb.prepare(sql).run(...(params ?? [])) as any,
    exec: (sql: string) => rawDb.exec(sql),
    withTransaction: (cb: () => unknown) => rawDb.transaction(cb as any)(),
    beginTransaction: () => rawDb.prepare('BEGIN').run(),
    commit: () => rawDb.prepare('COMMIT').run(),
    commitTransaction: () => rawDb.prepare('COMMIT').run(),
    rollback: () => rawDb.prepare('ROLLBACK').run(),
    rollbackTransaction: () => rawDb.prepare('ROLLBACK').run(),
    isConnected: () => true,
    initialize: async () => {},
  } as unknown as IDatabaseAccess;
  return { rawDb, db };
}

/**
 * A contact creator (the contact workflow's port) that records every request
 * and stores each created contact as a real `entities` row. A request whose
 * `contact_data.first_name` is in `refuse` is refused, as the workflow's
 * validator would.
 */
export function makeRecordingContactCreator(
  rawDb: Database.Database,
  options: { refuse?: string[] } = {}
) {
  const requests: ContactCreationWorkflowOptions[] = [];
  const created: Array<{ id: string; data: Record<string, unknown> }> = [];
  let counter = 0;
  const contactCreator: ContactSyncContactCreator = {
    async createContact(request) {
      requests.push(request);
      const data = request.contact_data;
      if (options.refuse?.includes(String(data.first_name))) {
        return { success: false, error: 'First name is required' };
      }
      counter += 1;
      const id = `entity-${counter}`;
      rawDb
        .prepare(
          "INSERT INTO entities (id, type, is_current, properties) VALUES (?, 'Contact', 1, ?)"
        )
        .run(id, JSON.stringify(data));
      created.push({ id, data });
      return {
        success: true,
        data: {
          contact: { id, type: 'Contact', properties: data } as never,
          was_merged: false,
          created_relations: [],
          duplicates_found: [],
          warnings: [],
        },
      };
    },
  };
  return { requests, created, contactCreator };
}
