// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.2 — the contact profile's Relationships card reads and writes.
 *
 * - `listPersonRelationsForContact` lists Contact↔Contact person relations in
 *   both directions, current and ended (soft-deleted excluded), worded by the
 *   side this contact is on, with the other contact's name. The User→contact
 *   `knows` row and non-person types are not listed; a row whose properties
 *   name a hidden source is listed like any other (FR-L10).
 * - An ended relation can be deleted, and the delete announces both
 *   endpoints.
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
import type { RelationshipServiceFacade } from '../../../../../src/services/kg/RelationshipServiceFacade';
import {
  createRecordingGraphChangePort,
  withAfterCommitDelivery,
  type RecordingGraphChangePort,
} from '../../../../../src/services/kg/graphChange';

describe('RelationshipServiceFacade person relations (Story 95.2)', () => {
  let raw: Database.Database;
  let recording: RecordingGraphChangePort;
  let facade: RelationshipServiceFacade;

  function insertEntity(
    id: string,
    type: string,
    name: string | null,
    properties: Record<string, unknown> = {}
  ): void {
    raw
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES (?, ?, ?, ?, 1)`
      )
      .run(id, type, name, JSON.stringify(properties));
  }

  function insertRelation(r: {
    id: string;
    from: string;
    to: string;
    type: string;
    is_current?: number;
    valid_to?: string | null;
    deleted_at?: string | null;
    created_at?: string;
    properties?: Record<string, unknown>;
  }): void {
    raw
      .prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type,
           properties, is_current, valid_to, deleted_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        r.id,
        r.from,
        r.to,
        r.type,
        JSON.stringify(r.properties ?? {}),
        r.is_current ?? 1,
        r.valid_to ?? null,
        r.deleted_at ?? null,
        r.created_at ?? '2026-01-01T00:00:00.000Z',
        r.created_at ?? '2026-01-01T00:00:00.000Z'
      );
  }

  beforeEach(async () => {
    raw = new Database(':memory:');
    createKgCoreSchema(raw);
    insertEntity('a', 'Contact', 'Ana Ruiz');
    insertEntity('b', 'Contact', 'Ben Ortiz');
    insertEntity('c', 'Contact', null, {
      first_name: 'Cleo',
      last_name: 'Diaz',
    });
    insertEntity('me', 'User', 'Me');
    insertEntity('acme', 'Company', 'Acme');
    recording = createRecordingGraphChangePort();
    facade = createRelationshipServiceFacade(raw, {
      dbWrapper: createTransactionEnabledDatabaseWrapper(raw),
      graphChangePort: withAfterCommitDelivery(recording),
    });
    await facade.initialize();
  });

  afterEach(() => {
    raw.close();
  });

  async function listFor(contactId: string) {
    const result = await facade.listPersonRelationsForContact(contactId);
    expect(result.success).toBe(true);
    return result.data!;
  }

  describe('listPersonRelationsForContact', () => {
    beforeEach(() => {
      // A→B reports_to (current); C→A knows (ended).
      insertRelation({
        id: 'r-ab',
        from: 'a',
        to: 'b',
        type: 'reports_to',
        created_at: '2026-03-01T09:00:00.000Z',
      });
      insertRelation({
        id: 'r-ca',
        from: 'c',
        to: 'a',
        type: 'knows',
        is_current: 0,
        valid_to: '2026-06-30',
        created_at: '2026-02-01T09:00:00.000Z',
      });
    });

    it('lists both directions from A, with the side and the other contact', async () => {
      expect(await listFor('a')).toEqual([
        {
          relation_id: 'r-ab',
          relation_type: 'reports_to',
          side: 'from',
          other_contact_id: 'b',
          other_contact_name: 'Ben Ortiz',
          is_current: true,
          created_at: '2026-03-01T09:00:00.000Z',
          valid_to: null,
        },
        {
          relation_id: 'r-ca',
          relation_type: 'knows',
          side: 'to',
          other_contact_id: 'c',
          other_contact_name: 'Cleo Diaz',
          is_current: false,
          created_at: '2026-02-01T09:00:00.000Z',
          valid_to: '2026-06-30',
        },
      ]);
    });

    it('lists the same row from the other side on B', async () => {
      const rows = await listFor('b');
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        relation_id: 'r-ab',
        side: 'to',
        other_contact_id: 'a',
        other_contact_name: 'Ana Ruiz',
      });
    });

    it('omits the User knows row, non-person types and soft-deleted rows', async () => {
      insertRelation({ id: 'r-me', from: 'me', to: 'a', type: 'knows' });
      insertRelation({ id: 'r-job', from: 'a', to: 'acme', type: 'works_at' });
      insertRelation({
        id: 'r-gone',
        from: 'a',
        to: 'c',
        type: 'colleague_of',
        is_current: 0,
        deleted_at: '2026-07-01T00:00:00.000Z',
      });

      const ids = (await listFor('a')).map((row) => row.relation_id);
      expect(ids).toEqual(['r-ab', 'r-ca']);
    });

    it('omits a relation whose other contact is soft-deleted', async () => {
      raw
        .prepare(
          `UPDATE entities SET is_current = 0, deleted_at = '2026-07-01' WHERE id = 'b'`
        )
        .run();
      const ids = (await listFor('a')).map((row) => row.relation_id);
      expect(ids).toEqual(['r-ca']);
    });

    it('lists nothing for a contact that is no longer current', async () => {
      raw.prepare(`UPDATE entities SET is_current = 0 WHERE id = 'a'`).run();
      expect(await listFor('a')).toEqual([]);
    });

    it('lists a relation whose properties name a hidden source (FR-L10)', async () => {
      insertRelation({
        id: 'r-gmail',
        from: 'a',
        to: 'c',
        type: 'colleague_of',
        properties: { source: 'gmail' },
        created_at: '2026-04-01T09:00:00.000Z',
      });

      const rows = await listFor('a');
      expect(rows.map((row) => row.relation_id)).toContain('r-gmail');

      const ended = await facade.endRelation('r-gmail', '2026-12-27');
      expect(ended.success).toBe(true);
      const deleted = await facade.deleteRelation('r-gmail');
      expect(deleted.success).toBe(true);
      expect((await listFor('a')).map((row) => row.relation_id)).not.toContain(
        'r-gmail'
      );
    });
  });

  describe('deleteRelation on an ended row', () => {
    it('soft-deletes it, keeps its end date, and announces both endpoints', async () => {
      insertRelation({
        id: 'r-ended',
        from: 'c',
        to: 'a',
        type: 'knows',
        is_current: 0,
        valid_to: '2026-06-30',
      });

      const result = await facade.deleteRelation('r-ended');

      expect(result.success).toBe(true);
      const row = raw
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get('r-ended') as { deleted_at: string | null; valid_to: string };
      expect(row.deleted_at).not.toBeNull();
      expect(row.valid_to).toBe('2026-06-30');
      expect(recording.changes).toEqual([
        {
          entity_type: 'Contact',
          operation: 'updated',
          entity_ids: ['c', 'a'],
        },
      ]);
    });

    it('refuses an already soft-deleted row and announces nothing', async () => {
      insertRelation({
        id: 'r-tomb',
        from: 'c',
        to: 'a',
        type: 'knows',
        is_current: 0,
        deleted_at: '2026-07-01T00:00:00.000Z',
      });

      const result = await facade.deleteRelation('r-tomb');

      expect(result.success).toBe(false);
      expect(recording.changes).toEqual([]);
    });
  });
});
