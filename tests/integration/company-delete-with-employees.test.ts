/**
 * Deleting a company that has employees (works_at relations) — real SQLite.
 *
 * The delete dialog copy is generic (no linked-contact warning), so what the
 * user can rely on is the backend contract pinned here: the company and ITS
 * relations are soft-deleted, the contacts survive and stop listing the company
 * as current employer, getCascadeImpact reports the relation count, and
 * restore brings the links back.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../helpers/facade-factory';
import { KG_SCHEMA } from '../setup/testSchema';

describe('company delete with linked employees', () => {
  let db: Database.Database;
  let entities: EntityService;
  let relations: RelationshipService;
  let companyId: string;
  let employeeIds: string[];
  let relationIds: string[];

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    entities = createEntityServiceFacade(db);
    relations = createRelationshipServiceFacade(db);
    await entities.initialize();
    await relations.initialize();

    const company = await entities.createEntity({
      type: 'Company',
      name: 'Acme',
      data: { name: 'Acme' },
    });
    companyId = company.data!.id;

    employeeIds = [];
    relationIds = [];
    for (const [first, last] of [
      ['Alice', 'Smith'],
      ['Bob', 'Jones'],
    ]) {
      const c = await entities.createEntity({
        type: 'Contact',
        data: { first_name: first, last_name: last },
      });
      employeeIds.push(c.data!.id);
      const rel = await relations.createRelation({
        from: c.data!.id,
        to: companyId,
        type: 'works_at',
        properties: { position: 'Engineer', is_current: true },
      });
      relationIds.push(rel.data!.id);
    }
  });

  afterEach(() => db.close());

  it('cascade impact counts the employee links before deleting', async () => {
    const impact = await entities.getCascadeImpact(companyId);
    expect(impact.success).toBe(true);
    expect(impact.data).toEqual({ relationCount: 2, observationCount: 0 });
  });

  it('soft-deletes the company and its works_at relations, keeps the contacts', async () => {
    const del = await entities.deleteEntity(companyId);
    expect(del.success).toBe(true);
    expect(del.data!.cascadeCounts.relations).toBe(2);

    expect((await entities.getEntity(companyId)).data).toBeNull();

    const rels = db
      .prepare(
        `SELECT is_current, deleted_at FROM relations WHERE id IN (${relationIds.map(() => '?').join(',')})`
      )
      .all(...relationIds) as {
      is_current: number;
      deleted_at: string | null;
    }[];
    expect(rels).toHaveLength(2);
    for (const r of rels) {
      expect(r.is_current).toBe(0);
      expect(r.deleted_at).not.toBeNull();
    }

    for (const id of employeeIds) {
      const contact = await entities.getEntity(id);
      expect(contact.data).not.toBeNull();
      expect(contact.data!.is_current).toBeTruthy();
    }
  });

  it('the contacts no longer have a current works_at link after the delete', async () => {
    await entities.deleteEntity(companyId);
    for (const id of employeeIds) {
      const row = db
        .prepare(
          `SELECT COUNT(*) AS n FROM relations
           WHERE from_entity_id = ? AND relation_type = 'works_at'
             AND is_current = 1 AND deleted_at IS NULL`
        )
        .get(id) as { n: number };
      expect(row.n).toBe(0);
    }
  });

  it('restoring the company brings the employee links back', async () => {
    const del = await entities.deleteEntity(companyId);
    const restored = await entities.restoreEntity(
      companyId,
      del.data!.deletedAt
    );
    expect(restored.success).toBe(true);

    expect((await entities.getEntity(companyId)).data).not.toBeNull();
    const row = db
      .prepare(
        `SELECT COUNT(*) AS n FROM relations
         WHERE to_entity_id = ? AND relation_type = 'works_at'
           AND is_current = 1 AND deleted_at IS NULL`
      )
      .get(companyId) as { n: number };
    expect(row.n).toBe(2);
  });

  it('deleting an already-deleted company fails without touching other data', async () => {
    await entities.deleteEntity(companyId);
    const again = await entities.deleteEntity(companyId);
    expect(again.success).toBe(false);
    expect((await entities.getEntity(employeeIds[0])).data).not.toBeNull();
  });
});
