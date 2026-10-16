// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-55 / DW-59 — merge re-homes `contact_interactions`, undo moves them back.
 *
 * Real SQLite end to end: EntityMergeService on the KG harness, with the
 * interaction table and the denormalized `entities.last_interaction_*`
 * columns built by their real migrations (not a hand-written mirror), and
 * interactions seeded through the production choke point
 * (`ContactInteractionRepository.recordInteraction`).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import { up as upContactInteractions } from '../../../src/database/migrations/20260713010000-add-contact-interactions';
import { up as upEntitiesLastInteraction } from '../../../src/database/migrations/20260713050000-add-entities-last-interaction';
import { ContactInteractionRepository } from '../../../src/repositories/ContactInteractionRepository';
import {
  ContactSnapshotRepository,
  MOVED_INTERACTION_IDS_KEY,
} from '../../../src/repositories/ContactSnapshotRepository';

interface Seed {
  source: 'gmail' | 'calendar';
  at: string;
  ref: string;
}

describe('Merge re-homes contact_interactions (DW-55/DW-59)', () => {
  let env: KGTestEnvironment;
  let interactions: ContactInteractionRepository;
  let snapshots: ContactSnapshotRepository;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
    // The harness ships an FK-less mirror; swap in the real migration DDL.
    env.db.exec('DROP TABLE contact_interactions');
    await upContactInteractions(env.db as never);
    await upEntitiesLastInteraction(env.db as never);
    interactions = new ContactInteractionRepository(env.dbService);
    snapshots = new ContactSnapshotRepository(env.dbService);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardownKGTestEnvironment(env);
  });

  async function createContact(firstName: string): Promise<string> {
    const result = await env.entityService.createEntity({
      type: 'Contact',
      name: `${firstName} Merge`,
      data: { first_name: firstName, last_name: 'Merge' },
    });
    if (!result.success || !result.data) {
      throw new Error(`createEntity failed: ${String(result.error)}`);
    }
    return result.data.id;
  }

  /** Record one interaction and return its row id. */
  function record(contactId: string, seed: Seed): string {
    interactions.recordInteraction({
      contact_id: contactId,
      source: seed.source,
      interaction_type: seed.source === 'gmail' ? 'email' : 'meeting',
      occurred_at: seed.at,
      source_ref: seed.ref,
    });
    return (
      env.db
        .prepare(
          `SELECT id FROM contact_interactions
           WHERE contact_id = ? AND source = ? AND source_ref = ?`
        )
        .get(contactId, seed.source, seed.ref) as { id: string }
    ).id;
  }

  const idsOf = (contactId: string): string[] =>
    (
      env.db
        .prepare(
          'SELECT id FROM contact_interactions WHERE contact_id = ? ORDER BY id'
        )
        .all(contactId) as Array<{ id: string }>
    ).map((row) => row.id);

  const lastInteraction = (id: string) =>
    env.db
      .prepare(
        `SELECT last_interaction_at, last_interaction_type, is_current
         FROM entities WHERE id = ?`
      )
      .get(id) as {
      last_interaction_at: string | null;
      last_interaction_type: string | null;
      is_current: number;
    };

  const sorted = (ids: readonly string[]) => [...ids].sort();

  async function loserSnapshot(mergeHistoryId: string, loserId: string) {
    const all = await snapshots.findByMergeHistory(mergeHistoryId);
    return all.find((snapshot) => snapshot.entity_id === loserId);
  }

  /** survivor: one old email. loser: an older email + the newest meeting. */
  async function seedPair() {
    const survivor = await createContact('Survivor');
    const loser = await createContact('Loser');
    const survivorOwn = record(survivor, {
      source: 'gmail',
      at: '2026-01-10T09:00:00.000Z',
      ref: 'msg-survivor',
    });
    const loserEmail = record(loser, {
      source: 'gmail',
      at: '2026-02-01T09:00:00.000Z',
      ref: 'msg-loser',
    });
    const loserMeeting = record(loser, {
      source: 'calendar',
      at: '2026-03-05T14:00:00.000Z',
      ref: 'evt-loser',
    });
    return { survivor, loser, survivorOwn, loserEmail, loserMeeting };
  }

  async function merge(survivor: string, losers: string[]) {
    const result = await env.entityMergeService.mergeEntities({
      primary_entity_id: survivor,
      duplicate_entity_ids: losers,
      merge_strategy: 'properties',
    });
    expect(result.success).toBe(true);
    expect(result.data?.merge_history_id).toBeDefined();
    return result.data!;
  }

  it('(a) moves the loser interactions to the survivor and recomputes its last_interaction_*', async () => {
    const pair = await seedPair();
    expect(lastInteraction(pair.survivor).last_interaction_at).toBe(
      '2026-01-10T09:00:00.000Z'
    );

    const merged = await merge(pair.survivor, [pair.loser]);

    expect(idsOf(pair.loser)).toEqual([]);
    expect(idsOf(pair.survivor)).toEqual(
      sorted([pair.survivorOwn, pair.loserEmail, pair.loserMeeting])
    );
    expect(lastInteraction(pair.survivor)).toMatchObject({
      last_interaction_at: '2026-03-05T14:00:00.000Z',
      last_interaction_type: 'meeting',
    });
    // Recomputed before the survivor's property update, so the merged entity
    // handed back to the caller already carries it.
    expect(
      (merged.merged_entity as unknown as Record<string, unknown>)
        .last_interaction_at
    ).toBe('2026-03-05T14:00:00.000Z');
    expect(interactions.getLatestInteraction(pair.survivor)).toMatchObject({
      occurred_at: '2026-03-05T14:00:00.000Z',
      interaction_type: 'meeting',
    });

    const snapshot = await loserSnapshot(merged.merge_history_id!, pair.loser);
    expect(sorted(snapshot?.moved_interaction_ids ?? [])).toEqual(
      sorted([pair.loserEmail, pair.loserMeeting])
    );
    expect(snapshot?.snapshot_relationships ?? {}).not.toHaveProperty(
      MOVED_INTERACTION_IDS_KEY
    );
  });

  it('(b) leaves a colliding (same source + source_ref) interaction on the loser without breaking the merge', async () => {
    const survivor = await createContact('Survivor');
    const loser = await createContact('Loser');
    const shared: Seed = {
      source: 'calendar',
      at: '2026-04-01T10:00:00.000Z',
      ref: 'evt-both-attended',
    };
    const survivorShared = record(survivor, shared);
    const loserShared = record(loser, shared);
    const loserOnly = record(loser, {
      source: 'gmail',
      at: '2026-02-01T09:00:00.000Z',
      ref: 'msg-loser',
    });

    const merged = await merge(survivor, [loser]);

    expect(idsOf(survivor)).toEqual(sorted([survivorShared, loserOnly]));
    expect(idsOf(loser)).toEqual([loserShared]);
    expect(
      (await loserSnapshot(merged.merge_history_id!, loser))
        ?.moved_interaction_ids
    ).toEqual([loserOnly]);
    expect(lastInteraction(survivor)).toMatchObject({
      last_interaction_at: '2026-04-01T10:00:00.000Z',
      last_interaction_type: 'meeting',
    });
  });

  it('(c) undo moves exactly the moved rows back and recomputes both contacts', async () => {
    const pair = await seedPair();
    const merged = await merge(pair.survivor, [pair.loser]);
    // Recorded on the survivor after the merge: not the loser's, must stay.
    const postMerge = record(pair.survivor, {
      source: 'gmail',
      at: '2026-02-15T08:00:00.000Z',
      ref: 'msg-after-merge',
    });
    // A stale resolver hit the dead loser id while merged: the row lands but
    // recordInteraction's is_current guard skips the bump. Only the undo
    // recompute of the restored contact can surface it.
    const whileMerged = record(pair.loser, {
      source: 'gmail',
      at: '2026-03-20T08:00:00.000Z',
      ref: 'msg-to-dead-loser',
    });
    expect(lastInteraction(pair.loser).last_interaction_at).toBe(
      '2026-03-05T14:00:00.000Z'
    );

    const undo = await env.entityMergeService.undoMerge(
      merged.merge_history_id!,
      'test-user'
    );

    expect(undo.success).toBe(true);
    expect(idsOf(pair.loser)).toEqual(
      sorted([pair.loserEmail, pair.loserMeeting, whileMerged])
    );
    expect(idsOf(pair.survivor)).toEqual(sorted([pair.survivorOwn, postMerge]));
    // Survivor went BACK from the loser's meeting to its own newest row.
    expect(lastInteraction(pair.survivor)).toMatchObject({
      last_interaction_at: '2026-02-15T08:00:00.000Z',
      last_interaction_type: 'email',
    });
    expect(lastInteraction(pair.loser)).toEqual({
      last_interaction_at: '2026-03-20T08:00:00.000Z',
      last_interaction_type: 'email',
      is_current: 1,
    });
  });

  it('(d) undo of a snapshot without moved_interaction_ids (pre-DW-55) still works and leaves interactions alone', async () => {
    const pair = await seedPair();
    const merged = await merge(pair.survivor, [pair.loser]);
    // Simulate a snapshot written before this change.
    env.db
      .prepare(
        `UPDATE contact_snapshots
         SET snapshot_relationships = json_remove(snapshot_relationships, '$.${MOVED_INTERACTION_IDS_KEY}')
         WHERE merge_history_id = ? AND entity_id = ?`
      )
      .run(merged.merge_history_id, pair.loser);
    expect(
      (await loserSnapshot(merged.merge_history_id!, pair.loser))
        ?.moved_interaction_ids
    ).toBeUndefined();

    const undo = await env.entityMergeService.undoMerge(
      merged.merge_history_id!,
      'test-user'
    );

    expect(undo.success).toBe(true);
    expect(lastInteraction(pair.loser).is_current).toBe(1);
    expect(idsOf(pair.loser)).toEqual([]);
    expect(idsOf(pair.survivor)).toEqual(
      sorted([pair.survivorOwn, pair.loserEmail, pair.loserMeeting])
    );
    expect(lastInteraction(pair.survivor)).toMatchObject({
      last_interaction_at: '2026-03-05T14:00:00.000Z',
      last_interaction_type: 'meeting',
    });
  });

  it('(e) a merge that fails after the move rolls the move back', async () => {
    const pair = await seedPair();
    vi.spyOn(env.entityService, 'deleteEntity').mockResolvedValueOnce({
      success: false,
      error: 'injected delete failure',
    } as never);

    const result = await env.entityMergeService.mergeEntities({
      primary_entity_id: pair.survivor,
      duplicate_entity_ids: [pair.loser],
      merge_strategy: 'properties',
    });

    expect(result.success).toBe(false);
    expect(idsOf(pair.loser)).toEqual(
      sorted([pair.loserEmail, pair.loserMeeting])
    );
    expect(idsOf(pair.survivor)).toEqual([pair.survivorOwn]);
    expect(lastInteraction(pair.survivor)).toMatchObject({
      last_interaction_at: '2026-01-10T09:00:00.000Z',
      last_interaction_type: 'email',
    });
    expect(lastInteraction(pair.loser).is_current).toBe(1);
    expect(
      env.db.prepare('SELECT COUNT(*) AS n FROM contact_snapshots').get()
    ).toEqual({ n: 0 });
  });

  it('(f) N-way mergeWithFieldSelections: losers sharing a ref, undo restores each to its own loser', async () => {
    const survivor = await createContact('Survivor');
    const loser1 = await createContact('LoserOne');
    const loser2 = await createContact('LoserTwo');
    const team: Seed = {
      source: 'calendar',
      at: '2026-05-20T10:00:00.000Z',
      ref: 'evt-team-sync',
    };
    const loser1Team = record(loser1, team);
    const loser2Team = record(loser2, team);
    const loser2Mail = record(loser2, {
      source: 'gmail',
      at: '2026-05-01T10:00:00.000Z',
      ref: 'msg-l2',
    });

    const result = await env.entityMergeService.mergeWithFieldSelections({
      duplicate_group_id: 'group-ci',
      representative_entity_id: survivor,
      duplicate_entity_ids: [loser1, loser2],
      field_selections: {
        first_name: 'Survivor',
        last_name: 'Merge',
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: [],
        selected_meeting_ids: [],
      },
    });
    expect(result.success).toBe(true);
    const mergeHistoryId = result.data!.merge_history_id!;

    // loser1's team-sync moved first; loser2's copy then collides and stays.
    expect(idsOf(survivor)).toEqual(sorted([loser1Team, loser2Mail]));
    expect(idsOf(loser2)).toEqual([loser2Team]);
    expect(lastInteraction(survivor)).toMatchObject({
      last_interaction_at: '2026-05-20T10:00:00.000Z',
      last_interaction_type: 'meeting',
    });

    const undo = await env.entityMergeService.undoMerge(
      mergeHistoryId,
      'test-user'
    );

    expect(undo.success).toBe(true);
    expect(idsOf(survivor)).toEqual([]);
    expect(idsOf(loser1)).toEqual([loser1Team]);
    expect(idsOf(loser2)).toEqual(sorted([loser2Team, loser2Mail]));
    expect(lastInteraction(survivor)).toMatchObject({
      last_interaction_at: null,
      last_interaction_type: null,
    });
    expect(lastInteraction(loser1)).toMatchObject({
      last_interaction_at: '2026-05-20T10:00:00.000Z',
      is_current: 1,
    });
    expect(lastInteraction(loser2)).toMatchObject({
      last_interaction_at: '2026-05-20T10:00:00.000Z',
      last_interaction_type: 'meeting',
      is_current: 1,
    });
  });
});
