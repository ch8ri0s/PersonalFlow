// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.3 — "I know them": a `knows` relation from the single User entity
 * to a contact, switched on and off through the relationship facade.
 *
 * - On creates the marker; on again after off reopens the same row.
 * - Off ends it as of the given date (`is_current = 0`).
 * - On while on / off while off write nothing and announce nothing.
 * - Every write announces both endpoints.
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

interface MarkerRow {
  id: string;
  is_current: number;
  valid_to: string | null;
  deleted_at: string | null;
}

describe('RelationshipServiceFacade known personally (Story 95.3)', () => {
  let raw: Database.Database;
  let recording: RecordingGraphChangePort;
  let facade: RelationshipServiceFacade;

  function insertEntity(id: string, type: string, name: string): void {
    raw
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES (?, ?, ?, '{}', 1)`
      )
      .run(id, type, name);
  }

  function markerRows(contactId = 'a'): MarkerRow[] {
    return raw
      .prepare(
        `SELECT id, is_current, valid_to, deleted_at FROM relations
         WHERE from_entity_id = 'me' AND to_entity_id = ?
           AND relation_type = 'knows'`
      )
      .all(contactId) as MarkerRow[];
  }

  const announced = [
    { entity_type: 'User', operation: 'updated', entity_ids: ['me'] },
    { entity_type: 'Contact', operation: 'updated', entity_ids: ['a'] },
  ];

  beforeEach(async () => {
    raw = new Database(':memory:');
    createKgCoreSchema(raw);
    insertEntity('me', 'User', 'Me');
    insertEntity('a', 'Contact', 'Ana Ruiz');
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

  async function known(contactId = 'a'): Promise<boolean> {
    const result = await facade.getKnownPersonally(contactId);
    expect(result.success).toBe(true);
    return result.data!.known_personally;
  }

  it('reads an unmarked contact as not known', async () => {
    expect(await known()).toBe(false);
  });

  it('On: creates one current User → contact knows row and announces both ends', async () => {
    const result = await facade.setKnownPersonally('a', true, '2026-12-28');

    expect(result).toEqual({
      success: true,
      data: { contact_id: 'a', known_personally: true },
    });
    const rows = markerRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ is_current: 1, valid_to: null });
    expect(await known()).toBe(true);
    expect(recording.changes).toEqual(announced);
  });

  it('Off: ends the marker with the given date', async () => {
    await facade.setKnownPersonally('a', true, '2026-12-28');
    recording.changes.length = 0;

    const result = await facade.setKnownPersonally('a', false, '2026-12-28');

    expect(result.data).toEqual({ contact_id: 'a', known_personally: false });
    expect(markerRows()).toEqual([
      expect.objectContaining({ is_current: 0, valid_to: '2026-12-28' }),
    ]);
    expect(await known()).toBe(false);
    expect(recording.changes).toEqual(announced);
  });

  it('On again: reopens the same ended row, still one undeleted row', async () => {
    await facade.setKnownPersonally('a', true, '2026-12-28');
    const [first] = markerRows();
    await facade.setKnownPersonally('a', false, '2026-12-28');
    recording.changes.length = 0;

    const result = await facade.setKnownPersonally('a', true, '2026-12-29');

    expect(result.success).toBe(true);
    expect(markerRows()).toEqual([
      { id: first.id, is_current: 1, valid_to: null, deleted_at: null },
    ]);
    expect(await known()).toBe(true);
    expect(recording.changes).toEqual(announced);
  });

  it('Idempotent: on while on and off while off succeed without a write', async () => {
    await facade.setKnownPersonally('a', true, '2026-12-28');
    recording.changes.length = 0;
    const before = markerRows();

    const onAgain = await facade.setKnownPersonally('a', true, '2026-12-29');
    expect(onAgain.data).toEqual({ contact_id: 'a', known_personally: true });
    expect(markerRows()).toEqual(before);

    await facade.setKnownPersonally('a', false, '2026-12-28');
    recording.changes.length = 0;
    const ended = markerRows();
    const offAgain = await facade.setKnownPersonally('a', false, '2026-12-30');
    expect(offAgain.data).toEqual({ contact_id: 'a', known_personally: false });
    expect(markerRows()).toEqual(ended);

    expect(recording.changes).toEqual([]);
  });

  it('off on a never-marked contact is a no-op', async () => {
    const result = await facade.setKnownPersonally('a', false, '2026-12-28');
    expect(result.data).toEqual({ contact_id: 'a', known_personally: false });
    expect(markerRows()).toEqual([]);
    expect(recording.changes).toEqual([]);
  });

  it('refuses to mark a non-contact and writes nothing', async () => {
    const result = await facade.setKnownPersonally('acme', true, '2026-12-28');
    expect(result.success).toBe(false);
    expect(markerRows('acme')).toEqual([]);
    expect(recording.changes).toEqual([]);
  });

  it('fails cleanly when no User entity exists', async () => {
    raw.prepare(`DELETE FROM entities WHERE id = 'me'`).run();
    const result = await facade.setKnownPersonally('a', true, '2026-12-28');
    expect(result).toMatchObject({ success: false });
    expect(recording.changes).toEqual([]);
  });

  it('a contact-to-contact knows row does not count as known', async () => {
    insertEntity('b', 'Contact', 'Ben Ortiz');
    await facade.createRelation({ from: 'b', to: 'a', type: 'knows' });
    expect(await known()).toBe(false);
  });
});
