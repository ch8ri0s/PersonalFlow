// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1 — the Sensitive flag survives merges and undo-merge (AD-22).
 *
 * Real SQLite end to end: EntityMergeService on the KG harness, with the
 * `entity_sensitivity` satellite built by its real migration. Covers every
 * merge choke point — `mergeEntities` (UI merge), `mergeWithFieldSelections`
 * (N-way), and the dedup auto-merge (`HistoricalDedupSweep`, which goes
 * through `mergeEntities`) — plus undo, which never lowers privacy (amended
 * 2026-11-16: it re-marks pre-merge `true` flags and never unmarks), and a
 * failed merge rolling the carry-over back.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import { up as upEntitySensitivity } from '../../../src/database/migrations/20261116000000-add-entity-sensitivity';
import { EntitySensitivityRepository } from '../../../src/repositories/EntitySensitivityRepository';
import {
  ContactSnapshotRepository,
  SENSITIVE_KEY,
} from '../../../src/repositories/ContactSnapshotRepository';
import { createRecordingGraphChangePort } from '../../../src/services/kg/graphChange/GraphChangePort';
import { HistoricalDedupSweep } from '../../../src/services/kg/workflows/deduplication/HistoricalDedupSweep';

describe('Merge carries the Sensitive flag; undo restores it (Story 72.1)', () => {
  let env: KGTestEnvironment;
  let sensitivity: EntitySensitivityRepository;
  let snapshots: ContactSnapshotRepository;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
    upEntitySensitivity(env.db as never);
    sensitivity = new EntitySensitivityRepository(env.dbService);
    snapshots = new ContactSnapshotRepository(env.dbService);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardownKGTestEnvironment(env);
  });

  async function createContact(firstName: string): Promise<string> {
    const result = await env.entityService.createEntity({
      type: 'Contact',
      name: `${firstName} Private`,
      data: { first_name: firstName, last_name: 'Private' },
    });
    if (!result.success || !result.data) {
      throw new Error(`createEntity failed: ${String(result.error)}`);
    }
    return result.data.id;
  }

  const mark = (id: string) => sensitivity.mark(id, '2026-11-16T00:00:00.000Z');
  const isSensitive = (id: string) => sensitivity.isSensitive(id);

  async function mergeEntities(survivor: string, losers: string[]) {
    const result = await env.entityMergeService.mergeEntities({
      primary_entity_id: survivor,
      duplicate_entity_ids: losers,
      merge_strategy: 'properties',
    });
    expect(result.success).toBe(true);
    return result.data!.merge_history_id!;
  }

  async function undo(mergeHistoryId: string) {
    const result = await env.entityMergeService.undoMerge(
      mergeHistoryId,
      'test-user'
    );
    expect(result.success).toBe(true);
  }

  it('mergeEntities: a sensitive loser makes the winner sensitive; undo keeps both sensitive', async () => {
    const survivor = await createContact('Survivor');
    const loser = await createContact('Loser');
    mark(loser);

    const mergeHistoryId = await mergeEntities(survivor, [loser]);

    expect(isSensitive(survivor)).toBe(true);
    expect(isSensitive(loser)).toBe(true);

    // Each snapshot records its own PRE-merge flag under the reserved key.
    const bySnapshot = new Map(
      (await snapshots.findByMergeHistory(mergeHistoryId)).map((s) => [
        s.entity_id,
        s,
      ])
    );
    expect(bySnapshot.get(survivor)?.sensitive).toBe(false);
    expect(bySnapshot.get(loser)?.sensitive).toBe(true);
    expect(
      bySnapshot.get(loser)?.snapshot_relationships ?? {}
    ).not.toHaveProperty(SENSITIVE_KEY);

    await undo(mergeHistoryId);

    // Undo never lowers privacy: a winner sensitive only via the carry-over
    // stays sensitive.
    expect(isSensitive(survivor)).toBe(true);
    expect(isSensitive(loser)).toBe(true);
  });

  it('undo never unmarks a winner the user marked sensitive after the merge', async () => {
    const survivor = await createContact('Survivor');
    const loser = await createContact('Loser');

    const mergeHistoryId = await mergeEntities(survivor, [loser]);
    expect(isSensitive(survivor)).toBe(false);
    mark(survivor); // user toggles privacy on after the merge

    await undo(mergeHistoryId);

    expect(isSensitive(survivor)).toBe(true);
    expect(isSensitive(loser)).toBe(false);
  });

  it("undo re-marks a loser's own pre-merge true flag even if its row went missing", async () => {
    const survivor = await createContact('Survivor');
    const loser = await createContact('Loser');
    mark(loser);

    const mergeHistoryId = await mergeEntities(survivor, [loser]);
    sensitivity.unmark(loser); // the loser's row is gone while merged

    await undo(mergeHistoryId);

    expect(isSensitive(loser)).toBe(true);
  });

  it('mergeEntities: no sensitive input leaves the winner unflagged', async () => {
    const survivor = await createContact('Survivor');
    const loser = await createContact('Loser');

    await mergeEntities(survivor, [loser]);

    expect(isSensitive(survivor)).toBe(false);
  });

  it('mergeWithFieldSelections N-way: winner sensitive; undo re-marks true flags and never unmarks', async () => {
    const survivor = await createContact('Survivor');
    const loser1 = await createContact('LoserOne');
    const loser2 = await createContact('LoserTwo');
    mark(loser2);

    const result = await env.entityMergeService.mergeWithFieldSelections({
      duplicate_group_id: 'group-sensitive',
      representative_entity_id: survivor,
      duplicate_entity_ids: [loser1, loser2],
      field_selections: {
        first_name: 'Survivor',
        last_name: 'Private',
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: [],
        selected_meeting_ids: [],
      },
    });
    expect(result.success).toBe(true);
    expect(isSensitive(survivor)).toBe(true);

    await undo(result.data!.merge_history_id!);

    expect(isSensitive(survivor)).toBe(true);
    expect(isSensitive(loser1)).toBe(false);
    expect(isSensitive(loser2)).toBe(true);
  });

  it('undo keeps a winner that was sensitive before the merge sensitive', async () => {
    const survivor = await createContact('Survivor');
    const loser = await createContact('Loser');
    mark(survivor);

    const mergeHistoryId = await mergeEntities(survivor, [loser]);
    expect(isSensitive(survivor)).toBe(true);

    await undo(mergeHistoryId);

    expect(isSensitive(survivor)).toBe(true);
    expect(isSensitive(loser)).toBe(false);
  });

  it('undo of a snapshot older than Story 72.1 leaves flags untouched', async () => {
    const survivor = await createContact('Survivor');
    const loser = await createContact('Loser');
    mark(loser);
    const mergeHistoryId = await mergeEntities(survivor, [loser]);

    // Simulate a pre-72.1 snapshot: strip the reserved key from every row.
    env.db
      .prepare(
        `UPDATE contact_snapshots
         SET snapshot_relationships = json_remove(snapshot_relationships, '$.${SENSITIVE_KEY}')
         WHERE merge_history_id = ?`
      )
      .run(mergeHistoryId);

    await undo(mergeHistoryId);

    expect(isSensitive(survivor)).toBe(true);
    expect(isSensitive(loser)).toBe(true);
  });

  it('dedup auto-merge (HistoricalDedupSweep) carries the flag to the winner', async () => {
    const a = await createContact('Alpha');
    const b = await createContact('Beta');
    const [first, second] = [a, b].sort();
    mark(second);

    const sweep = new HistoricalDedupSweep({
      db: env.dbService,
      matcher: {
        scorePair: () => ({
          band: 'auto',
          sameSource: false,
          keepSeparate: false,
        }),
      } as never,
      blockingKeyService: {
        upsertForEntity: () => undefined,
        recomputeForEntity: () => true,
        recomputeForEntities: (ids: string[]) => ({
          rekeyed: ids,
          removed: [],
        }),
        getCandidates: (id: string) => (id === first ? [second] : []),
        // DW-300: the full sweep reads stored state; none here beyond the
        // properties it falls back to.
        loadStoredFields: () => null,
        loadStoredFieldsBatch: () => new Map(),
      } as never,
      duplicateGroupRepo: {} as never,
      entityMergeService: env.entityMergeService,
    });

    const result = await sweep.run();

    expect(result.autoMerged).toBe(1);
    expect(isSensitive(first)).toBe(true);
  });

  it('a merge that fails after the carry-over rolls the flag back', async () => {
    const survivor = await createContact('Survivor');
    const loser = await createContact('Loser');
    mark(loser);
    vi.spyOn(env.entityService, 'deleteEntity').mockResolvedValueOnce({
      success: false,
      error: 'injected delete failure',
    } as never);

    const result = await env.entityMergeService.mergeEntities({
      primary_entity_id: survivor,
      duplicate_entity_ids: [loser],
      merge_strategy: 'properties',
    });

    expect(result.success).toBe(false);
    expect(isSensitive(survivor)).toBe(false);
    expect(isSensitive(loser)).toBe(true);
  });
});

/**
 * Epic 80 composition: merge and undo already announce the survivor through
 * the GraphChangePort, after commit. A flag the merge carries (or the undo
 * re-marks) rides on those emits: the list lock refetches on the survivor's
 * `Contact/updated`, with no extra sensitivity emit from the merge path.
 */
describe('Merge/undo sensitivity changes reach the renderer (Story 72.1 x Epic 80)', () => {
  let env: KGTestEnvironment;
  let port: ReturnType<typeof createRecordingGraphChangePort>;
  let sensitivity: EntitySensitivityRepository;

  beforeEach(async () => {
    port = createRecordingGraphChangePort();
    env = await setupKGTestEnvironment({ graphChangePort: port });
    upEntitySensitivity(env.db as never);
    sensitivity = new EntitySensitivityRepository(env.dbService);
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  async function createContact(firstName: string): Promise<string> {
    const result = await env.entityService.createEntity({
      type: 'Contact',
      name: `${firstName} Private`,
      data: { first_name: firstName, last_name: 'Private' },
    });
    if (!result.success || !result.data) throw new Error('create failed');
    return result.data.id;
  }

  const touched = (id: string) =>
    port.changes.some(
      (c) =>
        c.entity_type.toLowerCase() === 'contact' &&
        c.operation === 'updated' &&
        c.entity_ids.includes(id)
    );

  it('a merge that carries the flag announces the survivor; so does the undo', async () => {
    const survivor = await createContact('Survivor');
    const loser = await createContact('Loser');
    sensitivity.mark(loser, '2026-11-16T00:00:00.000Z');
    port.clear();

    const merged = await env.entityMergeService.mergeEntities({
      primary_entity_id: survivor,
      duplicate_entity_ids: [loser],
      merge_strategy: 'properties',
    });
    expect(merged.success).toBe(true);
    expect(sensitivity.isSensitive(survivor)).toBe(true);
    expect(touched(survivor)).toBe(true);

    port.clear();
    const undone = await env.entityMergeService.undoMerge(
      merged.data!.merge_history_id!,
      'test-user'
    );
    expect(undone.success).toBe(true);
    expect(touched(survivor)).toBe(true);
    expect(sensitivity.isSensitive(loser)).toBe(true);
  });
});
