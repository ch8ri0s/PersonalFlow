// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration (Story 95.3): "I know them" — a `knows` relation from the
 * single User entity to a contact — on real SQLite and real services.
 *
 * - Fresh / upgrade: the whole migration chain plus User init marks nobody.
 * - Merge: a marked duplicate leaves the survivor marked (no rollback), both
 *   marked leave one marker row, and a survivor's ended marker is reopened.
 * - Card / MCP: the Relationships card never lists the marker, and the
 *   agent read reports it as `known_personally` without exposing the User.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';
vi.unmock('better-sqlite3');
import { createMigratedDatabase } from '../helpers/migratedDatabase';
import { createTestDatabaseService } from '../helpers/test-database';
import {
  createDatabaseWrapper,
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../helpers/facade-factory';
import { UserService } from '../../src/services/kg/UserService';
import { MergeOperationsService } from '../../src/services/kg/workflows/merge/MergeOperationsService';
import { AgentReadService } from '../../src/services/kg/agentSurface/AgentReadService';
import { AgentScopeRepository } from '../../src/repositories/AgentScopeRepository';
import { GraphConnectionRepository } from '../../src/repositories/GraphConnectionRepository';
import { RelationStatsRepository } from '../../src/repositories/relation/RelationStatsRepository';
import { RelationRepository } from '../../src/repositories/RelationRepository';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';

const TODAY = '2026-12-28';

const USER_ORIGIN_KNOWS = `
  SELECT r.id, r.to_entity_id, r.is_current, r.deleted_at FROM relations r
  JOIN entities u ON u.id = r.from_entity_id AND u.type = 'User'
  WHERE r.relation_type = 'knows'`;

describe('"I know them" on a fresh or upgraded database (Story 95.3)', () => {
  it('has no User-origin knows row after all migrations and User init', async () => {
    const db = await createMigratedDatabase();
    try {
      const entityService = createEntityServiceFacade(db);
      await entityService.initialize();
      const settingsService = {
        setPreferences: vi.fn().mockResolvedValue({ success: true }),
      };
      const userService = new UserService(
        createDatabaseWrapper(db),
        entityService,
        settingsService
      );
      await userService.initialize();

      const users = db
        .prepare(`SELECT id FROM entities WHERE type = 'User'`)
        .all();
      expect(users).toHaveLength(1);
      expect(db.prepare(USER_ORIGIN_KNOWS).all()).toEqual([]);
    } finally {
      db.close();
    }
  }, 30000);
});

describe('"I know them" through merge and reads (real services, Story 95.3)', () => {
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let mergeOps: MergeOperationsService;
  let rawDb: ReturnType<typeof createTestDatabaseService>['db'];

  beforeEach(async () => {
    const dbService = createTestDatabaseService();
    rawDb = dbService.db;
    entityService = createEntityServiceFacade(dbService.db);
    relationshipService = createRelationshipServiceFacade(dbService.db);
    await relationshipService.initialize();
    mergeOps = new MergeOperationsService(relationshipService);
    await entity('User', 'Me'); // the marker's origin
  });

  async function entity(type: string, name: string): Promise<string> {
    const result = await entityService.createEntity({
      type,
      name,
      data: { name },
    });
    if (!result.data) throw new Error(`createEntity failed: ${result.error}`);
    return result.data.id;
  }

  async function mark(contactId: string, known = true): Promise<void> {
    const result = await relationshipService.setKnownPersonally(
      contactId,
      known,
      TODAY
    );
    if (!result.success) throw new Error(`mark failed: ${result.error}`);
  }

  function markerRows() {
    return rawDb
      .prepare(`${USER_ORIGIN_KNOWS} AND r.deleted_at IS NULL`)
      .all() as Array<{ id: string; to_entity_id: string; is_current: number }>;
  }

  async function known(contactId: string): Promise<boolean> {
    const result = await relationshipService.getKnownPersonally(contactId);
    return result.data?.known_personally === true;
  }

  it('Filter: "People I know" lists only the marked contact, total included', async () => {
    const marked = await entity('Contact', 'Ana Ruiz');
    const ended = await entity('Contact', 'Ben Ortiz');
    await entity('Contact', 'Cleo Diaz');
    await mark(marked);
    await mark(ended);
    await mark(ended, false);

    // Unfiltered first: a cache keyed without the filter would leak here.
    const all = await entityService.queryEntities({ type: 'Contact' });
    expect(all.data!.total).toBe(3);

    const known = await entityService.queryEntities({
      type: 'Contact',
      known_personally: true,
    });
    expect(known.data!.entities.map((e) => e.id)).toEqual([marked]);
    expect(known.data!.total).toBe(1);
  });

  it('Merge: a marked duplicate leaves the survivor marked', async () => {
    const survivor = await entity('Contact', 'Ana Ruiz');
    const duplicate = await entity('Contact', 'A. Ruiz');
    await mark(duplicate);

    await mergeOps.transferEntityRelations(duplicate, survivor);

    expect(await known(survivor)).toBe(true);
    expect(markerRows()).toEqual([
      expect.objectContaining({ to_entity_id: survivor, is_current: 1 }),
    ]);
  });

  it('Merge both: two marked contacts leave one marker row on the survivor', async () => {
    const survivor = await entity('Contact', 'Ana Ruiz');
    const duplicate = await entity('Contact', 'A. Ruiz');
    await mark(survivor);
    await mark(duplicate);

    await mergeOps.transferEntityRelations(duplicate, survivor);

    expect(markerRows()).toEqual([
      expect.objectContaining({ to_entity_id: survivor, is_current: 1 }),
    ]);
  });

  it('Merge: a survivor holding an ended marker is reopened, not left unmarked', async () => {
    const survivor = await entity('Contact', 'Ana Ruiz');
    const duplicate = await entity('Contact', 'A. Ruiz');
    await mark(survivor);
    const [ended] = markerRows();
    await mark(survivor, false);
    await mark(duplicate);

    await mergeOps.transferEntityRelations(duplicate, survivor);

    expect(await known(survivor)).toBe(true);
    expect(markerRows()).toEqual([
      expect.objectContaining({
        id: ended.id,
        to_entity_id: survivor,
        is_current: 1,
      }),
    ]);
  });

  it('Merge: an unmarked duplicate does not mark the survivor', async () => {
    const survivor = await entity('Contact', 'Ana Ruiz');
    const duplicate = await entity('Contact', 'A. Ruiz');

    await mergeOps.transferEntityRelations(duplicate, survivor);

    expect(await known(survivor)).toBe(false);
    expect(markerRows()).toEqual([]);
  });
});

describe('"I know them" on the card and the agent read (Story 95.3)', () => {
  it('Card / MCP: the card lists no User row; the agent read reports the flag', async () => {
    const db = await createMigratedDatabase();
    try {
      const wrapper = createDatabaseWrapper(db);
      const entityService = createEntityServiceFacade(db, wrapper);
      const relationshipService = createRelationshipServiceFacade(db, {
        dbWrapper: wrapper,
      });
      await entityService.initialize();
      await relationshipService.initialize();
      const entity = async (type: string, name: string) => {
        const result = await entityService.createEntity({
          type,
          name,
          data: { name },
        });
        if (!result.data) throw new Error(`createEntity: ${result.error}`);
        return result.data.id;
      };
      const mark = async (id: string, known: boolean) => {
        const result = await relationshipService.setKnownPersonally(
          id,
          known,
          TODAY
        );
        if (!result.success) throw new Error(`mark: ${result.error}`);
      };
      const userId = await entity('User', 'Me');
      const ana = await entity('Contact', 'Ana Ruiz');
      const ben = await entity('Contact', 'Ben Ortiz');
      await relationshipService.createRelation({
        from: ana,
        to: ben,
        type: 'colleague_of',
      });
      await mark(ana, true);

      const card = await relationshipService.listPersonRelationsForContact(ana);
      expect(card.data!.map((row) => row.other_contact_id)).toEqual([ben]);

      const reads = new AgentReadService({
        db: wrapper,
        scopeRepository: new AgentScopeRepository(wrapper),
        entityService,
        relationshipService,
      } as any);
      const scope = reads.buildScope();

      expect(await reads.isKnownPersonally(scope, ana)).toBe(true);
      expect(await reads.isKnownPersonally(scope, ben)).toBe(false);
      const relations = await reads.getEntityRelations(scope, ana, 'both');
      const ends = relations.data!.flatMap((r) => [
        r.from_entity_id,
        r.to_entity_id,
      ]);
      expect(ends).toContain(ben);
      expect(ends).not.toContain(userId);
      // The User entity itself is out of agent scope.
      expect(await reads.isKnownPersonally(scope, userId)).toBe(false);

      await mark(ana, false);
      expect(await reads.isKnownPersonally(scope, ana)).toBe(false);
    } finally {
      db.close();
    }
  }, 30000);
});

describe('generic traversals do not walk the marker (Story 95.3)', () => {
  it('two marked contacts keep their unmarked degree stats, rows and edges; the User never appears', async () => {
    const db = await createMigratedDatabase();
    try {
      const wrapper = createDatabaseWrapper(db);
      const entityService = createEntityServiceFacade(db, wrapper);
      const relationshipService = createRelationshipServiceFacade(db, {
        dbWrapper: wrapper,
      });
      await entityService.initialize();
      await relationshipService.initialize();
      const entity = async (
        type: string,
        name: string,
        data: Record<string, unknown> = { name }
      ) => {
        const result = await entityService.createEntity({ type, name, data });
        if (!result.data) throw new Error(`createEntity: ${result.error}`);
        return result.data.id;
      };
      const userId = await entity('User', 'Me');
      const userEmail = await entity('Email', 'me@example.org', {
        address: 'me@example.org',
        email: 'me@example.org',
      });
      await relationshipService.createRelation({
        from: userId,
        to: userEmail,
        type: 'has_email',
      });
      const ana = await entity('Contact', 'Ana Ruiz');
      const ben = await entity('Contact', 'Ben Ortiz');

      const degrees = new GraphConnectionRepository(wrapper);
      const stats = new RelationStatsRepository(wrapper);
      const edges = new RelationRepository(wrapper);
      const snapshot = () => ({
        degrees: degrees.getDegreeStats(ana),
        second: degrees.getSecondDegreeConnections(ana, 20, 0),
        third: degrees.getThirdDegreeConnections(ana, 20, 0),
        secondCount: stats.getSecondDegreeConnectionCount(ana),
        edges: edges.getGraphEdgesForEntities([ana, ben]),
      });
      const unmarked = snapshot();

      for (const id of [ana, ben]) {
        const result = await relationshipService.setKnownPersonally(
          id,
          true,
          TODAY
        );
        expect(result.success).toBe(true);
      }

      const marked = snapshot();
      expect(marked).toEqual(unmarked);
      expect(marked.degrees).toEqual({ degree1: 0, degree2: 0, degree3: 0 });
      const network = await relationshipService.getEntityNetwork(ana, 3);
      const nodeIds = (network.data?.nodes ?? []).map((n: any) => n.id);
      expect(nodeIds).not.toContain(userId);
      expect(nodeIds).not.toContain(ben);
    } finally {
      db.close();
    }
  }, 30000);
  it('getNetworkGraph(ana, 2) reaches neither the User nor another marked contact', async () => {
    const db = await createMigratedDatabase();
    try {
      const wrapper = createDatabaseWrapper(db);
      const entityService = createEntityServiceFacade(db, wrapper);
      const relationshipService = createRelationshipServiceFacade(db, {
        dbWrapper: wrapper,
      });
      await entityService.initialize();
      await relationshipService.initialize();
      const entity = async (type: string, name: string) => {
        const result = await entityService.createEntity({
          type,
          name,
          data: { name },
        });
        if (!result.data) throw new Error(`createEntity: ${result.error}`);
        return result.data.id;
      };
      const userId = await entity('User', 'Me');
      const ana = await entity('Contact', 'Ana Ruiz');
      const ben = await entity('Contact', 'Ben Ortiz');
      const cleo = await entity('Contact', 'Cleo Diaz');
      await relationshipService.createRelation({
        from: ana,
        to: cleo,
        type: 'knows',
      });
      for (const id of [ana, ben]) {
        const marked = await relationshipService.setKnownPersonally(
          id,
          true,
          TODAY
        );
        expect(marked.success).toBe(true);
      }

      const graph = await relationshipService.getNetworkGraph({
        entity_id: ana,
        depth: 2,
      });

      expect(graph.success, String(graph.error)).toBe(true);
      const nodeIds = graph.data!.nodes.map((n) => n.entity.id).sort();
      expect(nodeIds).toEqual([ana, cleo].sort());
      const edgeEnds = graph.data!.edges.flatMap((e) => [e.from, e.to]);
      expect(edgeEnds).toContain(cleo);
      expect(edgeEnds).not.toContain(userId);
      expect(edgeEnds).not.toContain(ben);
    } finally {
      db.close();
    }
  }, 30000);

  it('second-degree rows load on the real schema, with the entity type', async () => {
    const db = await createMigratedDatabase();
    try {
      const wrapper = createDatabaseWrapper(db);
      const entityService = createEntityServiceFacade(db, wrapper);
      const relationshipService = createRelationshipServiceFacade(db, {
        dbWrapper: wrapper,
      });
      await entityService.initialize();
      await relationshipService.initialize();
      const contact = async (name: string) => {
        const result = await entityService.createEntity({
          type: 'Contact',
          name,
          data: { name },
        });
        if (!result.data) throw new Error(`createEntity: ${result.error}`);
        return result.data.id;
      };
      const ana = await contact('Ana Ruiz');
      const cleo = await contact('Cleo Diaz');
      const ben = await contact('Ben Ortiz');
      await relationshipService.createRelation({
        from: ana,
        to: cleo,
        type: 'knows',
      });
      await relationshipService.createRelation({
        from: cleo,
        to: ben,
        type: 'knows',
      });

      // Regression: these rows selected `entities.entity_type`, a column the
      // real schema does not have, so the read threw "no such column".
      const second = new GraphConnectionRepository(
        wrapper
      ).getSecondDegreeConnections(ana, 20, 0);
      expect(second.total).toBe(1);
      expect(second.connections.map((c) => c.entity.id)).toEqual([ben]);
      expect(second.connections[0].viaEntities[0].id).toBe(cleo);
      expect(second.connections[0].entity.type).toBe('Contact');
      expect(typeof second.connections[0].entity.name).toBe('string');
    } finally {
      db.close();
    }
  }, 30000);
});
