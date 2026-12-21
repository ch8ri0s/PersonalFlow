// SPDX-License-Identifier: EUPL-1.2
/**
 * ADR-0047 merge carry-over (contract AC-060): merging contacts copies the
 * loser's custom attribute values the survivor lacks (primary wins), each
 * with one `field_update` observation `source: 'merge:<merge_history_id>'`.
 *
 * Real SQLite end to end: EntityMergeService on the KG harness, the three
 * typed-records satellites built by their real migrations, values written
 * through the production writer (AttributeValueService).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import { up as upDefinitions } from '../../../src/database/migrations/20261018100000-add-attribute-definitions';
import { up as upValues } from '../../../src/database/migrations/20261018110000-add-entity-attribute-values';
import { AttributeDefinitionRepository } from '../../../src/repositories/AttributeDefinitionRepository';
import { EntityAttributeValueRepository } from '../../../src/repositories/EntityAttributeValueRepository';
import { ObservationRepository } from '../../../src/repositories/ObservationRepository';
import { RecordQueryRepository } from '../../../src/repositories/RecordQueryRepository';
import { AttributeDefinitionService } from '../../../src/services/kg/records/AttributeDefinitionService';
import { AttributeValueService } from '../../../src/services/kg/records/AttributeValueService';

describe('Merge carries custom attribute values over (ADR-0047, AC-060)', () => {
  let env: KGTestEnvironment;
  let values: EntityAttributeValueRepository;
  let writer: AttributeValueService;
  let defs: AttributeDefinitionService;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
    upDefinitions(env.db as never);
    upValues(env.db as never);
    const definitions = new AttributeDefinitionRepository(env.dbService);
    values = new EntityAttributeValueRepository(env.dbService);
    defs = new AttributeDefinitionService({ db: env.dbService, definitions });
    writer = new AttributeValueService({
      db: env.dbService,
      definitions,
      values,
      observations: new ObservationRepository(env.dbService),
      records: new RecordQueryRepository(env.dbService),
    });
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  async function createContact(firstName: string): Promise<string> {
    const result = await env.entityService.createEntity({
      type: 'Contact',
      name: `${firstName} Carry`,
      data: { first_name: firstName, last_name: 'Carry' },
    });
    if (!result.success || !result.data) {
      throw new Error(`createEntity failed: ${String(result.error)}`);
    }
    return result.data.id;
  }

  const fieldUpdates = (entityId: string) =>
    (
      env.db
        .prepare(
          `SELECT data FROM observations
           WHERE entity_id = ? AND observation_type = 'field_update' ORDER BY rowid`
        )
        .all(entityId) as Array<{ data: string }>
    ).map((row) => JSON.parse(row.data));

  it('copies only the values the survivor lacks and records them as merge history', async () => {
    const tier = defs.create({
      entity_type: 'Contact',
      title: 'Tier',
      field_type: 'select',
      options: [{ title: 'A' }, { title: 'B' }],
    });
    const score = defs.create({
      entity_type: 'Contact',
      title: 'Score',
      field_type: 'number',
    });
    const [optA, optB] = tier.options.map((o) => o.id);

    const survivor = await createContact('Survivor');
    const loser = await createContact('Loser');
    writer.setValues({
      entity_id: survivor,
      values: { [tier.id]: optA },
      set_by: 'user',
    });
    writer.setValues({
      entity_id: loser,
      values: { [tier.id]: optB, [score.id]: 5 },
      set_by: 'user',
    });
    const survivorHistoryBefore = fieldUpdates(survivor).length;

    const result = await env.entityMergeService.mergeEntities({
      primary_entity_id: survivor,
      duplicate_entity_ids: [loser],
      merge_strategy: 'properties',
    });
    expect(result.success).toBe(true);
    const mergeId = result.data?.merge_history_id;
    expect(mergeId).toBeDefined();

    // Primary wins on the conflicting attribute.
    expect(values.get(survivor, tier.id)).toMatchObject({
      value_text: optA,
      set_by: 'user',
    });
    // The missing one is carried over, attributed to the merge.
    expect(values.get(survivor, score.id)).toMatchObject({
      value_number: 5,
      set_by: `merge:${mergeId}`,
    });
    // Exactly one new history row, for the copied value only.
    expect(fieldUpdates(survivor).slice(survivorHistoryBefore)).toEqual([
      {
        field: `attr:${score.id}`,
        list_id: null,
        old_value: null,
        new_value: 5,
        source: `merge:${mergeId}`,
      },
    ]);
    // The soft-deleted loser keeps its own rows (ADR-0047: soft delete keeps them).
    expect(values.listForEntity(loser)).toHaveLength(2);
  });

  it('undo removes the copied survivor values and leaves the loser rows', async () => {
    const score = defs.create({
      entity_type: 'Contact',
      title: 'Score',
      field_type: 'number',
    });
    const survivor = await createContact('Survivor');
    const loser = await createContact('Loser');
    writer.setValues({
      entity_id: loser,
      values: { [score.id]: 5 },
      set_by: 'user',
    });

    const merged = await env.entityMergeService.mergeEntities({
      primary_entity_id: survivor,
      duplicate_entity_ids: [loser],
      merge_strategy: 'properties',
    });
    expect(merged.success).toBe(true);
    const mergeId = merged.data?.merge_history_id;
    expect(mergeId).toBeDefined();
    expect(values.get(survivor, score.id)).toMatchObject({
      value_number: 5,
      set_by: `merge:${mergeId}`,
    });

    const undone = await env.entityMergeService.undoMerge(mergeId!, 'test-user');
    expect(undone.success).toBe(true);
    expect(values.get(survivor, score.id)).toBeNull();
    expect(values.get(loser, score.id)).toMatchObject({
      value_number: 5,
      set_by: 'user',
    });
    expect(fieldUpdates(survivor).at(-1)).toEqual({
      field: `attr:${score.id}`,
      list_id: null,
      old_value: 5,
      new_value: null,
      source: `undo:${mergeId}`,
    });
  });
});
