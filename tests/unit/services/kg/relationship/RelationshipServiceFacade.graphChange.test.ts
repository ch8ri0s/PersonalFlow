// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 80.2 (AD-28) — RelationshipServiceFacade announces committed relation
 * writes as `updated` on both endpoint entities, grouped by endpoint type.
 * The renderer caches key on entity types (contact, company, tag), so a
 * relation write must refresh its endpoints, not a `relation` key.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

import Database from 'better-sqlite3';
import {
  createRelationshipServiceFacade,
  createTransactionEnabledDatabaseWrapper,
} from '../../../../helpers/facade-factory';
import { createKgCoreSchema } from '../../../../helpers/kg-core-schema';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import { RelationshipServiceFacade } from '../../../../../src/services/kg/RelationshipServiceFacade';
import {
  createRecordingGraphChangePort,
  withAfterCommitDelivery,
  type RecordingGraphChangePort,
} from '../../../../../src/services/kg/graphChange';
import { logger } from '../../../../../src/utils/logger';

class Rollback extends Error {}

describe('RelationshipServiceFacade graph-change emission (Story 80.2)', () => {
  let raw: Database.Database;
  let recording: RecordingGraphChangePort;
  let facade: RelationshipServiceFacade;
  let tm: TransactionManager;

  function insertEntity(id: string, type: string, isCurrent = 1): void {
    raw
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES (?, ?, ?, '{}', ?)`
      )
      .run(id, type, id, isCurrent);
  }

  async function inRolledBackTransaction(fn: () => Promise<unknown>) {
    await expect(
      tm.withTransaction(async () => {
        await fn();
        throw new Rollback('roll back');
      })
    ).rejects.toBeInstanceOf(Rollback);
  }

  async function seedTagRelation() {
    const created = await facade.createRelation({
      from: 'contact-1',
      to: 'tag-1',
      type: 'tagged_with',
    });
    expect(created.success).toBe(true);
    recording.clear();
    return created.data!;
  }

  const endpointsUpdated = [
    { entity_type: 'Contact', operation: 'updated', entity_ids: ['contact-1'] },
    { entity_type: 'Tag', operation: 'updated', entity_ids: ['tag-1'] },
  ];

  beforeEach(async () => {
    raw = new Database(':memory:');
    createKgCoreSchema(raw);
    insertEntity('contact-1', 'Contact');
    insertEntity('contact-2', 'Contact');
    insertEntity('company-1', 'Company');
    insertEntity('tag-1', 'Tag');
    const wrapper = createTransactionEnabledDatabaseWrapper(raw);
    recording = createRecordingGraphChangePort();
    facade = createRelationshipServiceFacade(raw, {
      dbWrapper: wrapper,
      graphChangePort: withAfterCommitDelivery(recording),
    });
    await facade.initialize();
    facade.setValidationEnabled(false);
    tm = new TransactionManager(wrapper);
  });

  afterEach(() => {
    raw.close();
  });

  describe('createRelation', () => {
    it('emits updated for both endpoints, one change per endpoint type', async () => {
      await facade.createRelation({
        from: 'contact-1',
        to: 'tag-1',
        type: 'tagged_with',
      });

      expect(recording.changes).toEqual(endpointsUpdated);
    });

    it('merges endpoints of the same type into one change', async () => {
      await facade.createRelation({
        from: 'contact-1',
        to: 'contact-2',
        type: 'knows',
      });

      expect(recording.changes).toEqual([
        {
          entity_type: 'Contact',
          operation: 'updated',
          entity_ids: ['contact-1', 'contact-2'],
        },
      ]);
    });

    it('emits nothing when the transaction rolls back', async () => {
      await inRolledBackTransaction(() =>
        facade.createRelation({
          from: 'contact-1',
          to: 'company-1',
          type: 'works_at',
        })
      );

      expect(recording.changes).toEqual([]);
    });

    it('emits nothing when the create fails', async () => {
      const result = await facade.createRelation({
        from: 'contact-1',
        to: 'missing',
        type: 'works_at',
      });

      expect(result.success).toBe(false);
      expect(recording.changes).toEqual([]);
    });
  });

  describe('updateRelation', () => {
    it('emits updated for both endpoints', async () => {
      const relation = await seedTagRelation();

      const result = await facade.updateRelation(relation.id, {
        properties: { note: 'x' },
      });

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual(endpointsUpdated);
    });

    it('emits nothing when the transaction rolls back', async () => {
      const relation = await seedTagRelation();

      await inRolledBackTransaction(() =>
        facade.updateRelation(relation.id, { properties: { note: 'y' } })
      );

      expect(recording.changes).toEqual([]);
    });
  });

  describe('endRelation', () => {
    it('emits updated for both endpoints', async () => {
      const relation = await seedTagRelation();

      const result = await facade.endRelation(relation.id, '2026-01-01');

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual(endpointsUpdated);
    });

    it('emits nothing when the transaction rolls back', async () => {
      const relation = await seedTagRelation();

      await inRolledBackTransaction(() =>
        facade.endRelation(relation.id, '2026-01-01')
      );

      expect(recording.changes).toEqual([]);
    });
  });

  describe('deleteRelation', () => {
    it('emits updated for both endpoints of the soft-deleted relation', async () => {
      const relation = await seedTagRelation();

      const result = await facade.deleteRelation(relation.id);

      expect(result.success).toBe(true);
      expect(recording.changes).toEqual(endpointsUpdated);
    });

    it('emits nothing when the transaction rolls back', async () => {
      const relation = await seedTagRelation();

      await inRolledBackTransaction(() => facade.deleteRelation(relation.id));

      expect(recording.changes).toEqual([]);
    });

    it('emits nothing when the relation does not exist', async () => {
      const result = await facade.deleteRelation('no-such-relation');

      expect(result.success).toBe(false);
      expect(recording.changes).toEqual([]);
    });

    it('skips an endpoint that is already soft-deleted', async () => {
      const relation = await seedTagRelation();
      raw
        .prepare(`UPDATE entities SET is_current = 0 WHERE id = ?`)
        .run('tag-1');

      await facade.deleteRelation(relation.id);

      expect(recording.changes).toEqual([endpointsUpdated[0]]);
    });
  });

  it('keeps the write successful when endpoint resolution throws', async () => {
    const crud = (facade as unknown as { crudService: object }).crudService as {
      getEntityTypes: (ids: string[]) => Map<string, string>;
    };
    vi.spyOn(crud, 'getEntityTypes').mockImplementationOnce(() => {
      throw new Error('db gone');
    });

    const result = await facade.createRelation({
      from: 'contact-1',
      to: 'tag-1',
      type: 'tagged_with',
    });

    expect(result.success).toBe(true);
    expect(recording.changes).toEqual([]);
    expect(logger.warn).toHaveBeenCalledWith(
      'Relation change announcement skipped',
      { error: 'db gone' }
    );
  });

  it('defaults to the no-op port when none is injected', async () => {
    const plain = new RelationshipServiceFacade(
      createTransactionEnabledDatabaseWrapper(raw)
    );
    await plain.initialize();
    plain.setValidationEnabled(false);

    const result = await plain.createRelation({
      from: 'contact-1',
      to: 'company-1',
      type: 'works_at',
    });

    expect(result.success).toBe(true);
    expect(recording.changes).toEqual([]);
  });
});
