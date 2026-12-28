// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration (Story 95.3): "I know them" through the real merge entry
 * point — `EntityMergeService.mergeEntities`, with its transaction, merge
 * history, snapshots and the duplicate's soft delete — not only the
 * relation-transfer step.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './kg/helpers/kg-test-setup';

const TODAY = '2026-12-28';

describe('"I know them" through mergeEntities (real services, Story 95.3)', () => {
  let env: KGTestEnvironment;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  async function entity(type: string, name: string): Promise<string> {
    const result = await env.entityService.createEntity({
      type,
      name,
      data: { name },
    });
    if (!result.data) throw new Error(`createEntity failed: ${result.error}`);
    return result.data.id;
  }

  it('a marked duplicate leaves the survivor marked and is itself deleted', async () => {
    const userId = await entity('User', 'Me');
    const survivor = await entity('Contact', 'Ana Ruiz');
    const duplicate = await entity('Contact', 'A. Ruiz');
    const marked = await env.relationshipService.setKnownPersonally(
      duplicate,
      true,
      TODAY
    );
    expect(marked.success).toBe(true);

    const merged = await env.entityMergeService.mergeEntities({
      primary_entity_id: survivor,
      duplicate_entity_ids: [duplicate],
      merge_strategy: 'properties',
    });

    expect(merged.success, String(merged.error)).toBe(true);
    const state = await env.relationshipService.getKnownPersonally(survivor);
    expect(state.data?.known_personally).toBe(true);
    const gone = env.db
      .prepare('SELECT is_current FROM entities WHERE id = ?')
      .get(duplicate) as { is_current: number } | undefined;
    expect(gone?.is_current ?? 0).toBe(0);
    const markers = env.db
      .prepare(
        `SELECT to_entity_id FROM relations
         WHERE from_entity_id = ? AND relation_type = 'knows'
           AND is_current = 1 AND deleted_at IS NULL`
      )
      .all(userId) as Array<{ to_entity_id: string }>;
    expect(markers).toEqual([{ to_entity_id: survivor }]);
  });

  it('a survivor whose mark had ended is marked again by a marked duplicate', async () => {
    await entity('User', 'Me');
    const survivor = await entity('Contact', 'Ana Ruiz');
    const duplicate = await entity('Contact', 'A. Ruiz');
    for (const [id, known] of [
      [survivor, true],
      [survivor, false],
      [duplicate, true],
    ] as const) {
      const result = await env.relationshipService.setKnownPersonally(
        id,
        known,
        TODAY
      );
      expect(result.success).toBe(true);
    }

    const merged = await env.entityMergeService.mergeEntities({
      primary_entity_id: survivor,
      duplicate_entity_ids: [duplicate],
      merge_strategy: 'properties',
    });

    expect(merged.success, String(merged.error)).toBe(true);
    const state = await env.relationshipService.getKnownPersonally(survivor);
    expect(state.data?.known_personally).toBe(true);
  });
});
