// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1 — EntitySensitivityService against real SQLite (the I/O matrix).
 *
 * The flag write and its `consent_change` audit share ONE transaction: the
 * facade (which writes the AuditLog entity) and the service share one
 * depth-tracking wrapper, as on the production MainDatabaseService, so a
 * failed audit really rolls the flag back. Every outcome asserts the
 * connection left no transaction open.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';

import { EntitySensitivityService } from '../../../../../src/services/kg/privacy/EntitySensitivityService';
import { AuditLogService } from '../../../../../src/services/kg/privacy/AuditLogService';
import { EntitySensitivityRepository } from '../../../../../src/repositories/EntitySensitivityRepository';
import { createRecordingGraphChangePort } from '../../../../../src/services/kg/graphChange/GraphChangePort';
import { up } from '../../../../../src/database/migrations/20261116000000-add-entity-sensitivity';
import {
  createEntityServiceFacade,
  createTransactionEnabledDatabaseWrapper,
} from '../../../../helpers/facade-factory';
import { KG_SCHEMA } from '../../../../setup/testSchema';

describe('EntitySensitivityService', () => {
  let db: Database.Database;
  let auditLogService: AuditLogService;
  let port: ReturnType<typeof createRecordingGraphChangePort>;
  let service: EntitySensitivityService;
  let ids: { contact: string; company: string; note: string; deleted: string };

  const insertEntity = (id: string, type: string, isCurrent = 1) =>
    db
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, ?, ?, '{}', ?)`
      )
      .run(id, type, id, isCurrent);

  const flagRows = () =>
    db.prepare(`SELECT entity_id FROM entity_sensitivity`).all();

  const auditRows = () =>
    (
      db
        .prepare(
          `SELECT properties FROM entities WHERE type = 'AuditLog' ORDER BY rowid`
        )
        .all() as Array<{ properties: string }>
    ).map((r) => JSON.parse(r.properties));

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    up(db as never);

    const dbService = createTransactionEnabledDatabaseWrapper(db);
    const entityService = createEntityServiceFacade(db, dbService);
    await entityService.initialize();
    auditLogService = new AuditLogService(dbService, entityService as never);
    port = createRecordingGraphChangePort();
    service = new EntitySensitivityService({
      db: dbService,
      repository: new EntitySensitivityRepository(dbService),
      auditLogService,
      graphChangePort: port,
    });

    ids = { contact: 'c1', company: 'co1', note: 'n1', deleted: 'gone' };
    insertEntity(ids.contact, 'Contact');
    insertEntity(ids.company, 'Company');
    insertEntity(ids.note, 'Note');
    insertEntity(ids.deleted, 'Contact', 0);
  });

  afterEach(() => {
    expect(db.inTransaction).toBe(false);
    vi.restoreAllMocks();
    db.close();
  });

  it('marks an unflagged Contact: row, one PII-free audit, one emit', async () => {
    const result = await service.setSensitive({
      entity_id: ids.contact,
      sensitive: true,
    });

    expect(result).toEqual({
      success: true,
      data: { entity_id: ids.contact, sensitive: true, changed: true },
    });
    expect(flagRows()).toEqual([{ entity_id: ids.contact }]);

    const audits = auditRows();
    expect(audits).toHaveLength(1);
    expect(audits[0].event_type).toBe('consent_change');
    expect(audits[0].integration).toBe('entity_sensitivity');
    expect(JSON.parse(audits[0].metadata_json)).toEqual({
      entity_id: ids.contact,
      sensitive: true,
    });
    // Generic description: no name or other entity data.
    expect(audits[0].description).not.toContain(ids.contact);

    expect(port.changes).toEqual([
      {
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: [ids.contact],
      },
    ]);
  });

  it('unmarks a flagged Company: row deleted, audit, emit', async () => {
    await service.setSensitive({ entity_id: ids.company, sensitive: true });
    port.clear();

    const result = await service.setSensitive({
      entity_id: ids.company,
      sensitive: false,
    });

    expect(result.data).toEqual({
      entity_id: ids.company,
      sensitive: false,
      changed: true,
    });
    expect(flagRows()).toEqual([]);
    const audits = auditRows();
    expect(audits).toHaveLength(2);
    expect(JSON.parse(audits[1].metadata_json)).toEqual({
      entity_id: ids.company,
      sensitive: false,
    });
    expect(port.changes).toEqual([
      {
        entity_type: 'Company',
        operation: 'updated',
        entity_ids: [ids.company],
      },
    ]);
  });

  it('setting the current value is a no-op: no audit, no emit', async () => {
    const unflagged = await service.setSensitive({
      entity_id: ids.contact,
      sensitive: false,
    });
    expect(unflagged).toEqual({
      success: true,
      data: { entity_id: ids.contact, sensitive: false, changed: false },
    });

    await service.setSensitive({ entity_id: ids.contact, sensitive: true });
    port.clear();
    const again = await service.setSensitive({
      entity_id: ids.contact,
      sensitive: true,
    });
    expect(again.data?.changed).toBe(false);
    expect(auditRows()).toHaveLength(1);
    expect(port.changes).toEqual([]);
  });

  it.each([
    ['a Note', 'n1', 'VALIDATION_ERROR'],
    ['an unknown id', 'missing', 'NOT_FOUND'],
    ['a soft-deleted Contact', 'gone', 'NOT_FOUND'],
  ])('rejects %s without writing', async (_label, entityId, code) => {
    const result = await service.setSensitive({
      entity_id: entityId,
      sensitive: true,
    });
    expect(result.success).toBe(false);
    expect(result.code).toBe(code);
    expect(typeof result.error).toBe('string');
    expect(flagRows()).toEqual([]);
    expect(auditRows()).toEqual([]);
    expect(port.changes).toEqual([]);
  });

  it('a failed audit rolls the flag back and returns the error', async () => {
    vi.spyOn(auditLogService, 'logEvent').mockResolvedValueOnce({
      success: false,
      error: 'audit store unavailable',
    });

    const result = await service.setSensitive({
      entity_id: ids.contact,
      sensitive: true,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('audit store unavailable');
    expect(flagRows()).toEqual([]);
    expect(port.changes).toEqual([]);
  });

  it('fails closed when no audit service is wired', async () => {
    const unaudited = new EntitySensitivityService({
      db: (service as unknown as { deps: { db: never } }).deps.db,
      repository: (service as unknown as { deps: { repository: never } }).deps
        .repository,
      auditLogService: null,
      graphChangePort: port,
    });
    const result = await unaudited.setSensitive({
      entity_id: ids.contact,
      sensitive: true,
    });
    expect(result.success).toBe(false);
    expect(flagRows()).toEqual([]);
  });

  it('serialises concurrent toggles so each commits on its own', async () => {
    const results = await Promise.all([
      service.setSensitive({ entity_id: ids.contact, sensitive: true }),
      service.setSensitive({ entity_id: ids.company, sensitive: true }),
    ]);
    expect(results.every((r) => r.success)).toBe(true);
    expect(flagRows()).toHaveLength(2);
    expect(auditRows()).toHaveLength(2);
  });

  it('a concurrent toggle whose audit fails rolls back alone', async () => {
    const realLogEvent = auditLogService.logEvent.bind(auditLogService);
    vi.spyOn(auditLogService, 'logEvent')
      .mockImplementationOnce(realLogEvent)
      // Slow failure: without the mutex the first toggle would commit while
      // this one's transaction is still open on the shared depth counter.
      .mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return { success: false, error: 'second audit down' };
      });

    const [first, second] = await Promise.all([
      service.setSensitive({ entity_id: ids.contact, sensitive: true }),
      service.setSensitive({ entity_id: ids.company, sensitive: true }),
    ]);

    expect(first.success).toBe(true);
    expect(second.success).toBe(false);
    expect(flagRows()).toEqual([{ entity_id: ids.contact }]);
    const audits = auditRows();
    expect(audits).toHaveLength(1);
    expect(JSON.parse(audits[0].metadata_json).entity_id).toBe(ids.contact);
    expect(db.inTransaction).toBe(false);
  });

  it('reads one flag and the sensitive subset of a batch', async () => {
    await service.setSensitive({ entity_id: ids.company, sensitive: true });

    expect(await service.getSensitivity(ids.company)).toEqual({
      success: true,
      data: { entity_id: ids.company, sensitive: true },
    });
    expect((await service.getSensitivity(ids.contact)).data?.sensitive).toBe(
      false
    );
    expect(
      await service.getSensitiveIds([ids.contact, ids.company, 'missing'])
    ).toEqual({ success: true, data: [ids.company] });
  });
});
