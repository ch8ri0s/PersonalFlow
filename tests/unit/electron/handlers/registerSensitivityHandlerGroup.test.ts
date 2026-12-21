// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1 — `registerSensitivityHandlerGroup` wires the service onto the
 * composition root's db, AuditLogService and GraphChangePort.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { registerSensitivityHandlerGroup } from '../../../../src/electron/handlers/registerHandlerGroups';
import { bindServiceRequirement } from '../../../../src/electron/handlers/serviceRequirement';
import { createRecordingGraphChangePort } from '../../../../src/services/kg/graphChange/GraphChangePort';
import { up } from '../../../../src/database/migrations/20261116000000-add-entity-sensitivity';
import { createTransactionEnabledDatabaseWrapper } from '../../../helpers/facade-factory';
import { KG_SCHEMA } from '../../../setup/testSchema';

type Handler = (params: unknown) => Promise<any>;

function mockFactory() {
  const handlers = new Map<string, Handler>();
  const factory = {
    register: (config: any) =>
      handlers.set(config.channel, bindServiceRequirement(config) as Handler),
    getMetrics: () => ({ totalHandlers: handlers.size }),
  };
  return { factory, handlers };
}

describe('registerSensitivityHandlerGroup', () => {
  let raw: Database.Database | null = null;
  afterEach(() => {
    raw?.close();
    raw = null;
  });

  it('kg:sensitivity:set audits through the host audit service and emits on the injected port', async () => {
    raw = new Database(':memory:');
    raw.pragma('foreign_keys = ON');
    raw.exec(KG_SCHEMA);
    up(raw as never);
    raw
      .prepare(
        `INSERT INTO entities (id, type, name, properties) VALUES ('c1', 'Contact', 'c1', '{}')`
      )
      .run();
    const db = createTransactionEnabledDatabaseWrapper(raw);
    const logEvent = vi.fn().mockResolvedValue({ success: true, data: {} });
    const port = createRecordingGraphChangePort();
    const { factory, handlers } = mockFactory();

    registerSensitivityHandlerGroup(
      factory as never,
      {
        db,
        auditLogService: { logEvent },
        graphChangePort: port,
      } as never
    );

    const result = await handlers.get('kg:sensitivity:set')!({
      entity_id: 'c1',
      sensitive: true,
    });

    expect(result).toMatchObject({
      success: true,
      data: { entity_id: 'c1', sensitive: true, changed: true },
    });
    expect(logEvent).toHaveBeenCalledTimes(1);
    expect(logEvent.mock.calls[0][0]).toBe('consent_change');
    expect(port.changes).toEqual([
      { entity_type: 'Contact', operation: 'updated', entity_ids: ['c1'] },
    ]);
    expect(raw.inTransaction).toBe(false);
  });

  it('without a db the channels register and answer SERVICE_UNAVAILABLE', async () => {
    const { factory, handlers } = mockFactory();

    registerSensitivityHandlerGroup(
      factory as never,
      {
        db: null,
        auditLogService: null,
      } as never
    );

    expect([...handlers.keys()].sort()).toEqual([
      'kg:sensitivity:get',
      'kg:sensitivity:getMany',
      'kg:sensitivity:set',
    ]);
    const result = await handlers.get('kg:sensitivity:set')!({
      entity_id: 'c1',
      sensitive: true,
    });
    expect(result.code).toBe('SERVICE_UNAVAILABLE');
  });
});
