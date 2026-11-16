// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 80.2 (AD-28) — a write made in main without going through IPC
 * reaches the renderer as `kg:change`, with no handler involved.
 *
 * Builds the core KG services exactly as the composition root does
 * (`initializeCoreKgServices` + the Electron `createAppGraphChangePort`),
 * calls the facades directly, and observes `webContents.send('kg:change')`
 * on the main window.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

const send = vi.fn();
vi.mock('../../../../src/electron/windowManager', () => ({
  getMainWindow: () => ({ isDestroyed: () => false, webContents: { send } }),
}));
vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

import Database from 'better-sqlite3';
import { createTransactionEnabledDatabaseWrapper } from '../../../helpers/facade-factory';
import { createKgCoreSchema } from '../../../helpers/kg-core-schema';
import { initializeCoreKgServices } from '../../../../src/electron/initialization/core-services';
import { createAppGraphChangePort } from '../../../../src/electron/graphChange/ElectronGraphChangePort';
import { TransactionManager } from '../../../../src/services/kg/TransactionManager';
import { EntityRepository } from '../../../../src/repositories/EntityRepository';

const endOfTick = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('initializeCoreKgServices + Electron GraphChangePort (Story 80.2)', () => {
  let raw: Database.Database;
  let wrapper: ReturnType<typeof createTransactionEnabledDatabaseWrapper>;
  let tm: TransactionManager;

  async function build(withPort: boolean) {
    return initializeCoreKgServices(
      wrapper,
      tm,
      new EntityRepository(wrapper),
      withPort ? { graphChangePort: createAppGraphChangePort() } : undefined
    );
  }

  beforeEach(() => {
    send.mockClear();
    raw = new Database(':memory:');
    createKgCoreSchema(raw);
    wrapper = createTransactionEnabledDatabaseWrapper(raw);
    tm = new TransactionManager(wrapper);
  });

  afterEach(() => {
    raw.close();
  });

  it('broadcasts kg:change for a facade create made without any handler', async () => {
    const { kgEntityService } = await build(true);

    const created = await kgEntityService.createEntity('Contact', {
      first_name: 'Main',
      last_name: 'Process',
    });
    await endOfTick();

    expect(created.success).toBe(true);
    const id = created.data!.id;
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('kg:change', {
      entityType: 'contact',
      operation: 'created',
      entityId: id,
      entityIds: [id],
    });
  });

  it('broadcasts the endpoints of a relation write, lowercase, one per type', async () => {
    const { kgEntityService, kgRelationshipService } = await build(true);
    const contact = (
      await kgEntityService.createEntity('Contact', {
        first_name: 'Ada',
        last_name: 'L',
      })
    ).data!;
    const company = (
      await kgEntityService.createEntity('Company', { name: 'Acme' })
    ).data!;
    await endOfTick();
    send.mockClear();

    const relation = await kgRelationshipService.createRelation({
      from: contact.id,
      to: company.id,
      type: 'works_at',
    });
    await endOfTick();

    expect(relation.success).toBe(true);
    expect(send.mock.calls).toEqual([
      [
        'kg:change',
        {
          entityType: 'contact',
          operation: 'updated',
          entityId: contact.id,
          entityIds: [contact.id],
        },
      ],
      [
        'kg:change',
        {
          entityType: 'company',
          operation: 'updated',
          entityId: company.id,
          entityIds: [company.id],
        },
      ],
    ]);
  });

  it('broadcasts nothing for a write that rolled back', async () => {
    const { kgEntityService } = await build(true);

    await expect(
      tm.withTransaction(async () => {
        await kgEntityService.createEntity('Company', { name: 'Ghost' });
        throw new Error('roll back');
      })
    ).rejects.toThrow('roll back');
    await endOfTick();

    expect(send).not.toHaveBeenCalled();
  });

  it('broadcasts nothing when the composition passes no port', async () => {
    const { kgEntityService } = await build(false);

    const created = await kgEntityService.createEntity('Company', {
      name: 'Headless',
    });
    await endOfTick();

    expect(created.success).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });
});
