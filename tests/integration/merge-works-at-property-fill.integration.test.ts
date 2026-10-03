/**
 * Integration: duplicate `works_at` property survivorship on merge.
 *
 * The unit tests for `transferEntityRelations` drive a hand-written mock whose
 * `getEntityRelations` ignores the `direction` argument and whose
 * `relationExists` is stubbed per-test. That proves the service calls its
 * collaborator as expected, but not that the real query path agrees: the
 * production lookup is `getEntityRelationsByDirection(from, 'outgoing')`
 * (`from_entity_id = ? AND is_current = 1`) filtered in JS on `to_entity_id`
 * and `relation_type`, while the exists-check is a separate SQL predicate.
 * These tests pin the fill against the real RelationshipServiceFacade so a
 * divergence between those two paths fails here rather than silently dropping
 * the loser's employment properties.
 *
 * @module tests/integration/merge-works-at-property-fill.integration
 */

import { vi, describe, it, expect, beforeEach } from 'vitest';
vi.unmock('better-sqlite3');
import { createTestDatabaseService } from '../helpers/test-database';
import { createEntityServiceFacade } from '../helpers/facade-factory';
import { createRelationshipServiceFacade } from '../helpers/facade-factory';
import { MergeOperationsService } from '../../src/services/kg/workflows/merge/MergeOperationsService';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';
import type { EntityType } from '../../src/services/kg/EntityService.types';

describe('merge: duplicate works_at property fill (real services)', () => {
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let mergeOps: MergeOperationsService;

  beforeEach(() => {
    const dbService = createTestDatabaseService();
    entityService = createEntityServiceFacade(dbService.db);
    relationshipService = createRelationshipServiceFacade(dbService.db);
    mergeOps = new MergeOperationsService(relationshipService);
  });

  async function createEntity(type: EntityType, name: string): Promise<string> {
    const result = await entityService.createEntity({
      type,
      name,
      data: { name },
    });
    if (!result.data) throw new Error(`createEntity failed: ${result.error}`);
    return result.data.id;
  }

  async function worksAt(
    contactId: string,
    companyId: string,
    properties: Record<string, unknown>
  ): Promise<string> {
    const result = await relationshipService.createRelation({
      from: contactId,
      to: companyId,
      type: 'works_at',
      properties,
    });
    if (!result.data) throw new Error(`createRelation failed: ${result.error}`);
    return result.data.id;
  }

  async function worksAtPropsOf(
    contactId: string
  ): Promise<Array<Record<string, unknown>>> {
    const result = await relationshipService.getEntityRelations(
      contactId,
      'outgoing'
    );
    return (result.data ?? [])
      .filter((r) => r.relation_type === 'works_at')
      .map((r) => (r.properties ?? {}) as Record<string, unknown>);
  }

  it('copies title/is_current/dates from the loser onto the surviving edge', async () => {
    const survivor = await createEntity('Contact', 'Ada Lovelace');
    const loser = await createEntity('Contact', 'A. Lovelace');
    const company = await createEntity('Company', 'Acme');

    await worksAt(survivor, company, {});
    const loserRelationId = await worksAt(loser, company, {
      title: 'Senior Engineer',
      is_current: true,
      start_date: '2020-01-01',
    });

    const transferred = await mergeOps.transferEntityRelations(
      loser,
      survivor
    );

    // The edge already existed, so nothing was "transferred" — it was filled.
    expect(transferred).toBe(0);

    const survivingProps = await worksAtPropsOf(survivor);
    expect(survivingProps).toHaveLength(1);
    expect(survivingProps[0]).toMatchObject({
      title: 'Senior Engineer',
      is_current: true,
      start_date: '2020-01-01',
    });

    // The duplicate edge is gone.
    const loserRelation =
      await relationshipService.getRelation(loserRelationId);
    expect(loserRelation.data).toBeFalsy();
    expect(await worksAtPropsOf(loser)).toHaveLength(0);
  });

  it('does not overwrite a title the survivor already has', async () => {
    const survivor = await createEntity('Contact', 'Ada Lovelace');
    const loser = await createEntity('Contact', 'A. Lovelace');
    const company = await createEntity('Company', 'Acme');

    await worksAt(survivor, company, { title: 'Engineer' });
    await worksAt(loser, company, {
      title: 'Senior Engineer',
      is_current: true,
    });

    await mergeOps.transferEntityRelations(loser, survivor);

    const survivingProps = await worksAtPropsOf(survivor);
    expect(survivingProps).toHaveLength(1);
    expect(survivingProps[0].title).toBe('Engineer');
    expect(survivingProps[0].is_current).toBe(true);
  });

  it('still transfers a works_at edge to a company the survivor lacks', async () => {
    const survivor = await createEntity('Contact', 'Ada Lovelace');
    const loser = await createEntity('Contact', 'A. Lovelace');
    const acme = await createEntity('Company', 'Acme');
    const globex = await createEntity('Company', 'Globex');

    await worksAt(survivor, acme, { title: 'Engineer' });
    await worksAt(loser, globex, { title: 'Architect', is_current: true });

    const transferred = await mergeOps.transferEntityRelations(
      loser,
      survivor
    );

    expect(transferred).toBe(1);
    const survivingProps = await worksAtPropsOf(survivor);
    expect(survivingProps).toHaveLength(2);
    expect(survivingProps.map((p) => p.title).sort()).toEqual([
      'Architect',
      'Engineer',
    ]);
  });
});
