// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-365 — EntityServiceFacade fires its in-process entity events
 * (`created` / `updated` / `deleted`, through `onEntityEvent`) after the
 * surrounding transaction commits, like its graph changes (AD-28).
 *
 * Real SQLite, real `TransactionManager`:
 * - inside a transaction that rolls back, no subscriber is called;
 * - inside one that commits, each subscriber is called once, after COMMIT;
 * - a nested scope that discards drops only its own events;
 * - outside any transaction the events fire as before.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

import Database from 'better-sqlite3';
import {
  createEntityServiceFacade,
  createTransactionEnabledDatabaseWrapper,
} from '../../../helpers/facade-factory';
import { createKgCoreSchema } from '../../../helpers/kg-core-schema';
import { TransactionManager } from '../../../../src/services/kg/TransactionManager';
import { openGraphChangeScope } from '../../../../src/services/kg/graphChange';
import type { EntityServiceFacade } from '../../../../src/services/kg/EntityServiceFacade';
import type { EntityEventPayload } from '../../../../src/services/kg/EntityService.types';

class Rollback extends Error {}

describe('EntityServiceFacade entity events fire after commit (DW-365)', () => {
  let raw: Database.Database;
  let facade: EntityServiceFacade;
  let tm: TransactionManager;
  let created: ReturnType<typeof vi.fn<(p: EntityEventPayload) => void>>;
  let updated: ReturnType<typeof vi.fn<(p: EntityEventPayload) => void>>;
  let deleted: ReturnType<typeof vi.fn<(p: EntityEventPayload) => void>>;

  const ids = (spy: typeof created) =>
    spy.mock.calls.map(([payload]) => payload.entity.id);

  beforeEach(async () => {
    raw = new Database(':memory:');
    createKgCoreSchema(raw);
    const wrapper = createTransactionEnabledDatabaseWrapper(raw);
    facade = createEntityServiceFacade(raw, wrapper);
    await facade.initialize();
    tm = new TransactionManager(wrapper);
    created = vi.fn();
    updated = vi.fn();
    deleted = vi.fn();
    facade.onEntityEvent('created', created);
    facade.onEntityEvent('updated', updated);
    facade.onEntityEvent('deleted', deleted);
  });

  afterEach(() => {
    raw.close();
  });

  async function seedCompany(name: string): Promise<string> {
    const result = await facade.createEntity('Company', { name });
    expect(result.success).toBe(true);
    created.mockClear();
    return result.data!.id;
  }

  it('outside a transaction, created / updated / deleted fire as before', async () => {
    const result = await facade.createEntity('Company', { name: 'Acme' });
    const id = result.data!.id;
    expect(ids(created)).toEqual([id]);

    await facade.updateEntity(id, { name: 'Acme 2' });
    expect(ids(updated)).toEqual([id]);

    await facade.deleteEntity(id);
    expect(ids(deleted)).toEqual([id]);
  });

  it('inside a transaction that rolls back, the created subscriber is never called', async () => {
    await expect(
      tm.withTransaction(async () => {
        await facade.createEntity('Company', { name: 'Never' });
        throw new Rollback('roll back');
      })
    ).rejects.toBeInstanceOf(Rollback);

    expect(created).not.toHaveBeenCalled();
    expect(raw.prepare(`SELECT COUNT(*) AS n FROM entities`).get()).toEqual({
      n: 0,
    });
  });

  it('inside a transaction that commits, created fires once, after COMMIT', async () => {
    let calledInside = true;
    let rowVisibleToSubscriber = false;
    created.mockImplementation((payload) => {
      rowVisibleToSubscriber =
        raw.inTransaction === false &&
        raw
          .prepare(`SELECT 1 FROM entities WHERE id = ?`)
          .get(payload.entity.id) !== undefined;
    });

    const id = await tm.withTransaction(async () => {
      const result = await facade.createEntity('Company', { name: 'Later' });
      calledInside = created.mock.calls.length > 0;
      return result.data!.id;
    });

    expect(calledInside).toBe(false);
    expect(ids(created)).toEqual([id]);
    expect(rowVisibleToSubscriber).toBe(true);
  });

  it('updated and deleted inside a rolled-back transaction are never delivered', async () => {
    const id = await seedCompany('Acme');

    await expect(
      tm.withTransaction(async () => {
        await facade.updateEntity(id, { name: 'Renamed' });
        await facade.deleteEntity(id);
        throw new Rollback('roll back');
      })
    ).rejects.toBeInstanceOf(Rollback);

    expect(updated).not.toHaveBeenCalled();
    expect(deleted).not.toHaveBeenCalled();
  });

  it('a nested scope that discards drops only its own events', async () => {
    const outer = openGraphChangeScope();
    let keptId = '';
    let droppedId = '';

    await outer.run(async () => {
      keptId = (await facade.createEntity('Company', { name: 'Kept' })).data!
        .id;
      const nested = openGraphChangeScope();
      droppedId = (
        await nested.run(() =>
          facade.createEntity('Company', { name: 'Dropped' })
        )
      ).data!.id;
      nested.discard();
    });
    expect(created).not.toHaveBeenCalled();
    outer.commit();

    expect(ids(created)).toEqual([keptId]);
    expect(ids(created)).not.toContain(droppedId);
  });

  it('a throwing subscriber never fails the committed write', async () => {
    created.mockImplementation(() => {
      throw new Error('subscriber exploded');
    });

    const id = await tm.withTransaction(async () => {
      const result = await facade.createEntity('Company', { name: 'Kept' });
      return result.data!.id;
    });

    expect(created).toHaveBeenCalledTimes(1);
    expect(
      raw.prepare(`SELECT is_current FROM entities WHERE id = ?`).get(id)
    ).toEqual({ is_current: 1 });
  });
});
