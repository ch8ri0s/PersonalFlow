// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration: merge transfer of person relations whose fact the survivor
 * already holds in the reverse direction (Story 95.1, one row per fact).
 *
 * Survivor A has `A knows C`; duplicate B has `C knows B`. Re-pointing B's
 * edge gives `C knows A` — the symmetric reverse of A's — which the
 * validator refuses, so a same-direction-only "already exists" check made
 * the whole merge throw and roll back. Same for the inverse pair
 * (`A reports_to M` vs `M manages B`). The transfer must treat the current
 * reverse / inverse row as existing: fill its properties, drop the source
 * edge, keep exactly one current row per fact.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';
vi.unmock('better-sqlite3');
import { createTestDatabaseService } from '../helpers/test-database';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../helpers/facade-factory';
import { MergeOperationsService } from '../../src/services/kg/workflows/merge/MergeOperationsService';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';

describe('merge: person relations held in reverse (real services, Story 95.1)', () => {
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let mergeOps: MergeOperationsService;
  let rawDb: ReturnType<typeof createTestDatabaseService>['db'];

  beforeEach(async () => {
    const dbService = createTestDatabaseService();
    rawDb = dbService.db;
    entityService = createEntityServiceFacade(dbService.db);
    relationshipService = createRelationshipServiceFacade(dbService.db);
    // Register the validator rules, as production startup does.
    await relationshipService.initialize();
    mergeOps = new MergeOperationsService(relationshipService);
  });

  async function contact(name: string): Promise<string> {
    const result = await entityService.createEntity({
      type: 'Contact',
      name,
      data: { name },
    });
    if (!result.data) throw new Error(`createEntity failed: ${result.error}`);
    return result.data.id;
  }

  async function relate(
    from: string,
    to: string,
    type: string,
    properties: Record<string, unknown> = {}
  ): Promise<void> {
    const result = await relationshipService.createRelation({
      from,
      to,
      type,
      properties,
    });
    if (!result.data) throw new Error(`createRelation failed: ${result.error}`);
  }

  function currentRows(types: string[]) {
    return rawDb
      .prepare(
        `SELECT from_entity_id, to_entity_id, relation_type, properties
         FROM relations
         WHERE is_current = 1 AND deleted_at IS NULL
           AND relation_type IN (${types.map(() => '?').join(', ')})`
      )
      .all(...types) as Array<{
      from_entity_id: string;
      to_entity_id: string;
      relation_type: string;
      properties: string | null;
    }>;
  }

  it('keeps one knows row when the duplicate holds the symmetric reverse', async () => {
    const a = await contact('Ana Ruiz');
    const b = await contact('A. Ruiz');
    const c = await contact('Cleo Diaz');
    await relate(a, c, 'knows');
    await relate(c, b, 'knows', { context: 'Web Summit' });

    const transferred = await mergeOps.transferEntityRelations(b, a);

    expect(transferred).toBe(0);
    const rows = currentRows(['knows']);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      from_entity_id: a,
      to_entity_id: c,
      relation_type: 'knows',
    });
    // The duplicate's context filled the surviving row.
    expect(JSON.parse(rows[0].properties ?? '{}')).toMatchObject({
      context: 'Web Summit',
    });
  });

  it('keeps one reports_to row when the duplicate holds the inverse manages', async () => {
    const a = await contact('Ana Ruiz');
    const b = await contact('A. Ruiz');
    const m = await contact('Marc Dubois');
    await relate(a, m, 'reports_to');
    await relate(m, b, 'manages');

    const transferred = await mergeOps.transferEntityRelations(b, a);

    expect(transferred).toBe(0);
    const rows = currentRows(['reports_to', 'manages']);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      from_entity_id: a,
      to_entity_id: m,
      relation_type: 'reports_to',
    });
  });
  it('does not roll back when the survivor holds the fact as an ended row (95.2)', async () => {
    const a = await contact('Ana Ruiz');
    const b = await contact('A. Ruiz');
    const c = await contact('Cleo Diaz');
    await relate(c, a, 'knows');
    const ended = rawDb
      .prepare(
        `SELECT id FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = 'knows'`
      )
      .get(c, a) as { id: string };
    const endResult = await relationshipService.endRelation(
      ended.id,
      '2026-12-01'
    );
    expect(endResult.success).toBe(true);
    await relate(b, c, 'knows');

    const transferred = await mergeOps.transferEntityRelations(b, a);

    expect(transferred).toBe(0);
    const undeleted = rawDb
      .prepare(
        `SELECT from_entity_id, to_entity_id, is_current FROM relations
         WHERE relation_type = 'knows' AND deleted_at IS NULL`
      )
      .all() as Array<{
      from_entity_id: string;
      to_entity_id: string;
      is_current: number;
    }>;
    // One row per fact: the survivor's ended row stays; the duplicate's edge is gone.
    expect(undeleted).toEqual([
      { from_entity_id: c, to_entity_id: a, is_current: 0 },
    ]);
  });
});
