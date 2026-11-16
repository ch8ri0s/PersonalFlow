// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 80.2 (AD-28) — EntityServiceFacade announces its own committed writes
 * through the injected GraphChangePort.
 *
 * Each write method is asserted against a recording port (entity_type,
 * operation, ids) and against a rollback: the same write inside a
 * `TransactionManager.withTransaction` that throws emits nothing. The port is
 * wrapped with `withAfterCommitDelivery`, exactly as the Electron composition
 * wraps it.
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
import {
  NOOP_GRAPH_CHANGE_PORT,
  createRecordingGraphChangePort,
  withAfterCommitDelivery,
  GRAPH_CHANGE_SILENT_ENTITY_TYPES,
  type RecordingGraphChangePort,
} from '../../../../src/services/kg/graphChange';
import type { EntityServiceFacade } from '../../../../src/services/kg/EntityServiceFacade';

const MISSING_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-e0f1a2b3c4d5';

class Rollback extends Error {}

describe('EntityServiceFacade graph-change emission (Story 80.2)', () => {
  let raw: Database.Database;
  let recording: RecordingGraphChangePort;
  let facade: EntityServiceFacade;
  let tm: TransactionManager;

  /** Run `fn` in a transaction that is always rolled back. */
  async function inRolledBackTransaction(fn: () => Promise<unknown>) {
    await expect(
      tm.withTransaction(async () => {
        await fn();
        throw new Rollback('roll back');
      })
    ).rejects.toBeInstanceOf(Rollback);
  }

  async function seedContact(first_name = 'Ada') {
    const created = await facade.createEntity('Contact', {
      first_name,
      last_name: 'Lovelace',
    });
    expect(created.success).toBe(true);
    recording.clear();
    return created.data!;
  }

  beforeEach(async () => {
    raw = new Database(':memory:');
    createKgCoreSchema(raw);
    const wrapper = createTransactionEnabledDatabaseWrapper(raw);
    recording = createRecordingGraphChangePort();
    facade = createEntityServiceFacade(raw, wrapper, {
      graphChangePort: withAfterCommitDelivery(recording),
    });
    await facade.initialize();
    tm = new TransactionManager(wrapper);
  });

  afterEach(() => {
    raw.close();
  });

  describe('createEntity', () => {
    it('emits created with the stored type and the new id', async () => {
      const result = await facade.createEntity('Company', { name: 'Acme' });

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual([
        {
          entity_type: 'Company',
          operation: 'created',
          entity_ids: [result.data!.id],
        },
      ]);
    });

    it('emits for the legacy options-bag signature too', async () => {
      const result = await facade.createEntity({
        type: 'Contact',
        data: { first_name: 'Grace', last_name: 'Hopper' },
      });

      expect(recording.changes).toEqual([
        {
          entity_type: 'Contact',
          operation: 'created',
          entity_ids: [result.data!.id],
        },
      ]);
    });

    it('emits only after COMMIT when called inside a transaction', async () => {
      let seenInside = -1;
      const id = await tm.withTransaction(async () => {
        const r = await facade.createEntity('Company', { name: 'Later' });
        seenInside = recording.changes.length;
        return r.data!.id;
      });

      expect(seenInside).toBe(0);
      expect(recording.changes).toEqual([
        { entity_type: 'Company', operation: 'created', entity_ids: [id] },
      ]);
    });

    it('emits nothing when the transaction rolls back', async () => {
      await inRolledBackTransaction(() =>
        facade.createEntity('Company', { name: 'Never' })
      );

      expect(recording.changes).toEqual([]);
    });

    it('emits nothing when the create fails', async () => {
      const crud = (facade as unknown as { entityCRUD: { create: unknown } })
        .entityCRUD as { create: (...args: unknown[]) => unknown };
      vi.spyOn(crud, 'create').mockResolvedValueOnce({
        success: false,
        error: 'invalid',
      });

      const result = await facade.createEntity('Contact', { first_name: 'X' });

      expect(result.success).toBe(false);
      expect(recording.changes).toEqual([]);
    });

    it('does not announce system/config entity types (pinned policy)', async () => {
      const result = await facade.createEntity('Setting', {
        key: 'theme',
        value: 'dark',
      });

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual([]);
      expect([...GRAPH_CHANGE_SILENT_ENTITY_TYPES].sort()).toEqual([
        'AuditLog',
        'Consent',
        'Integration',
        'Preference',
        'Session',
        'Setting',
        'SyncConfig',
        'SyncState',
      ]);
    });

    it('does not announce session writes (UserSessionService stores type Session)', async () => {
      const result = await facade.createEntity('Session', {
        token: 'tok',
        last_accessed_at: '2026-11-15T00:00:00.000Z',
      });

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual([]);
    });
  });

  describe('createEntityWithDuplicateCheck', () => {
    it('emits created for the entity it created', async () => {
      const result = await facade.createEntityWithDuplicateCheck(
        'Company',
        { name: 'Dup Free' },
        { skipDuplicateCheck: true }
      );

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual([
        {
          entity_type: 'Company',
          operation: 'created',
          entity_ids: [result.data!.entity!.id],
        },
      ]);
    });

    it('emits nothing when the transaction rolls back', async () => {
      await inRolledBackTransaction(() =>
        facade.createEntityWithDuplicateCheck(
          'Company',
          { name: 'Dup Never' },
          { skipDuplicateCheck: true }
        )
      );

      expect(recording.changes).toEqual([]);
    });
  });

  describe('updateEntity', () => {
    it('emits updated with the entity type and id', async () => {
      const contact = await seedContact();

      const result = await facade.updateEntity(contact.id, {
        job_title: 'Analyst',
      });

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual([
        {
          entity_type: 'Contact',
          operation: 'updated',
          entity_ids: [contact.id],
        },
      ]);
    });

    it('emits nothing when the transaction rolls back', async () => {
      const contact = await seedContact();

      await inRolledBackTransaction(() =>
        facade.updateEntity({
          id: contact.id,
          data: { properties: { job_title: 'Rolled back' } },
        })
      );

      expect(recording.changes).toEqual([]);
    });

    it('emits nothing when the entity does not exist', async () => {
      const result = await facade.updateEntity(MISSING_ID, { a: 1 });

      expect(result.success).toBe(false);
      expect(recording.changes).toEqual([]);
    });
  });

  describe('markVerified', () => {
    it('emits updated with the real entity type', async () => {
      const company = (await facade.createEntity('Company', { name: 'V' }))
        .data!;
      recording.clear();

      const result = await facade.markVerified(company.id);

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual([
        {
          entity_type: 'Company',
          operation: 'updated',
          entity_ids: [company.id],
        },
      ]);
    });

    it('emits nothing when the transaction rolls back', async () => {
      const contact = await seedContact();

      await inRolledBackTransaction(() => facade.markVerified(contact.id));

      expect(recording.changes).toEqual([]);
    });

    it('emits nothing for an unknown id', async () => {
      const result = await facade.markVerified(MISSING_ID);

      expect(result.success).toBe(false);
      expect(recording.changes).toEqual([]);
    });
  });

  describe('deleteEntity', () => {
    it('emits deleted with the type read before the soft-delete', async () => {
      const company = (await facade.createEntity('Company', { name: 'Gone' }))
        .data!;
      recording.clear();

      const result = await facade.deleteEntity(company.id);

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual([
        {
          entity_type: 'Company',
          operation: 'deleted',
          entity_ids: [company.id],
        },
      ]);
    });

    it('emits nothing when the transaction rolls back', async () => {
      const contact = await seedContact();

      await inRolledBackTransaction(() => facade.deleteEntity(contact.id));

      expect(recording.changes).toEqual([]);
    });

    it('emits nothing when the delete fails', async () => {
      const result = await facade.deleteEntity(MISSING_ID);

      expect(result.success).toBe(false);
      expect(recording.changes).toEqual([]);
    });
  });

  describe('restoreEntity', () => {
    it('emits created so the restored row reappears in list views', async () => {
      const contact = await seedContact();
      const deleted = await facade.deleteEntity(contact.id);
      recording.clear();

      const result = await facade.restoreEntity(
        contact.id,
        deleted.data!.deletedAt
      );

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual([
        {
          entity_type: 'Contact',
          operation: 'created',
          entity_ids: [contact.id],
        },
      ]);
    });

    it('emits nothing when the transaction rolls back', async () => {
      const contact = await seedContact();
      const deleted = await facade.deleteEntity(contact.id);
      recording.clear();

      await inRolledBackTransaction(() =>
        facade.restoreEntity(contact.id, deleted.data!.deletedAt)
      );

      expect(recording.changes).toEqual([]);
    });

    it('emits nothing when the restore fails', async () => {
      const result = await facade.restoreEntity(
        MISSING_ID,
        new Date().toISOString()
      );

      expect(result.success).toBe(false);
      expect(recording.changes).toEqual([]);
    });
  });

  describe('restoreSoftDeletedEntityById', () => {
    it('emits created', async () => {
      const contact = await seedContact();
      await facade.deleteEntity(contact.id);
      recording.clear();

      const result = await facade.restoreSoftDeletedEntityById(contact.id);

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual([
        {
          entity_type: 'Contact',
          operation: 'created',
          entity_ids: [contact.id],
        },
      ]);
    });

    it('emits nothing when the transaction rolls back', async () => {
      const contact = await seedContact();
      await facade.deleteEntity(contact.id);
      recording.clear();

      await inRolledBackTransaction(() =>
        facade.restoreSoftDeletedEntityById(contact.id)
      );

      expect(recording.changes).toEqual([]);
    });

    it('keeps the restore successful when the post-restore lookup throws', async () => {
      const contact = await seedContact();
      await facade.deleteEntity(contact.id);
      recording.clear();
      vi.spyOn(facade, 'getEntity').mockRejectedValueOnce(new Error('boom'));

      const result = await facade.restoreSoftDeletedEntityById(contact.id);

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual([]);
    });
  });

  it('defaults to the no-op port when none is injected', async () => {
    const plain = createEntityServiceFacade(
      raw,
      createTransactionEnabledDatabaseWrapper(raw)
    );
    await plain.initialize();

    const result = await plain.createEntity('Company', { name: 'Quiet' });

    expect(result.success).toBe(true);
    expect(
      (plain as unknown as Record<string, unknown>)['graphChangePort']
    ).toBe(NOOP_GRAPH_CHANGE_PORT);
  });
});
