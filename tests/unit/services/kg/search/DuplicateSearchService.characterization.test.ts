// SPDX-License-Identifier: EUPL-1.2
/**
 * Characterization tests — DuplicateSearchService public surface.
 *
 * Written to lock the observable behaviour of findDuplicates,
 * findDuplicateContacts and findVectorDuplicates BEFORE the god-file split
 * (extract scoring/similarity/row-mapping into ./duplicateSearch/*), so the
 * refactor can be proven behaviour-preserving.
 *
 * These exercise the orchestration + scoring/dedup/sort logic by stubbing the
 * thin DB-access seams (findByEmail/findByPhone/searchByName/getEntitiesByIds
 * and relationRepository.queryRelations); the SQL itself is covered by
 * EntityQueryHelper.test.ts and the cosine-threshold suite.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { TransformersService } from '../../../../../src/services/kg/TransformersService';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';
import { DuplicateSearchService } from '../../../../../src/services/kg/search/DuplicateSearchService';
import { createMockVectorRepository } from '../../../../helpers/mock-vector-repository';

function makeMockDb(): IDatabaseAccess {
  const rawDb = {
    prepare: vi.fn().mockReturnValue({
      all: () => [],
      get: () => undefined,
      run: () => ({ changes: 0, lastInsertRowid: 0 }),
    }),
  };
  return {
    db: rawDb as any,
    prepare: vi.fn().mockReturnValue({ all: () => [], get: () => undefined }),
    all: vi.fn().mockResolvedValue([]),
    get: vi.fn().mockResolvedValue(undefined),
    run: vi.fn().mockResolvedValue({ changes: 0, lastInsertRowid: 0 }),
    withTransaction: vi.fn().mockImplementation((fn: () => any) => fn()),
    beginTransaction: vi.fn(),
    commit: vi.fn(),
    commitTransaction: vi.fn(),
    rollback: vi.fn(),
    rollbackTransaction: vi.fn(),
    isConnected: vi.fn().mockReturnValue(true),
    initialize: vi.fn().mockResolvedValue(undefined),
  } as unknown as IDatabaseAccess;
}

function makeContact(id: string, props: Record<string, any> = {}): Entity {
  return {
    id,
    type: 'Contact',
    name: `${props.first_name ?? ''} ${props.last_name ?? ''}`.trim() || id,
    properties: props,
    is_current: 1,
  } as unknown as Entity;
}

// Stubs the thin DB-access seams of the service so tests drive deterministic
// candidates without real SQL.
function stubSeams(
  service: DuplicateSearchService,
  opts: {
    emailEntities?: Entity[];
    phoneEntities?: Entity[];
    nameMatches?: Entity[];
    relationsByEntityId?: Record<string, { from_entity_id: string }[]>;
    entitiesById?: Record<string, Entity>;
  }
): void {
  const svc = service as any;
  svc.findByEmail = vi.fn().mockResolvedValue(opts.emailEntities ?? []);
  svc.findByPhone = vi.fn().mockResolvedValue(opts.phoneEntities ?? []);
  svc.searchByName = vi.fn().mockResolvedValue(opts.nameMatches ?? []);
  svc.relationRepository = {
    queryRelations: vi.fn().mockImplementation((q: any) => {
      return opts.relationsByEntityId?.[q.to_entity_id] ?? [];
    }),
  };
  svc.getEntitiesByIds = vi.fn().mockImplementation((ids: string[]) => {
    const map = new Map<string, Entity>();
    for (const id of ids) {
      const e = opts.entitiesById?.[id];
      if (e) map.set(id, e);
    }
    return Promise.resolve(map);
  });
}

describe('DuplicateSearchService — characterization (public surface)', () => {
  let db: IDatabaseAccess;

  beforeEach(() => {
    db = makeMockDb();
  });

  describe('findDuplicateContacts', () => {
    it('matches by exact email with similarity 1.0 and highlights ["email"]', async () => {
      const service = new DuplicateSearchService(db);
      const contact = makeContact('c1', { first_name: 'Alice' });
      stubSeams(service, {
        emailEntities: [{ id: 'email-1' } as Entity],
        relationsByEntityId: { 'email-1': [{ from_entity_id: 'c1' }] },
        entitiesById: { c1: contact },
      });

      const results = await service.findDuplicateContacts(
        { emails: [{ address: 'alice@example.com' }] },
        0.5,
        10
      );

      expect(results).toHaveLength(1);
      expect(results[0].entity.id).toBe('c1');
      expect(results[0].similarity).toBe(1.0);
      expect(results[0].highlights).toEqual(['email']);
    });

    it('supports singular email field too', async () => {
      const service = new DuplicateSearchService(db);
      const contact = makeContact('c1');
      stubSeams(service, {
        emailEntities: [{ id: 'email-1' } as Entity],
        relationsByEntityId: { 'email-1': [{ from_entity_id: 'c1' }] },
        entitiesById: { c1: contact },
      });

      const results = await service.findDuplicateContacts(
        { email: 'alice@example.com' },
        0.5,
        10
      );
      expect(results.map((r) => r.entity.id)).toEqual(['c1']);
    });

    it('matches by exact phone with highlights ["phone"]', async () => {
      const service = new DuplicateSearchService(db);
      const contact = makeContact('c2');
      stubSeams(service, {
        phoneEntities: [{ id: 'phone-1' } as Entity],
        relationsByEntityId: { 'phone-1': [{ from_entity_id: 'c2' }] },
        entitiesById: { c2: contact },
      });

      const results = await service.findDuplicateContacts(
        { phones: [{ number: '+1 415 555 2671' }] },
        0.5,
        10
      );
      expect(results).toHaveLength(1);
      expect(results[0].highlights).toEqual(['phone']);
      expect(results[0].similarity).toBe(1.0);
    });

    it('does not double-add a contact matched by both email and phone', async () => {
      const service = new DuplicateSearchService(db);
      const contact = makeContact('c3');
      stubSeams(service, {
        emailEntities: [{ id: 'email-1' } as Entity],
        phoneEntities: [{ id: 'phone-1' } as Entity],
        relationsByEntityId: {
          'email-1': [{ from_entity_id: 'c3' }],
          'phone-1': [{ from_entity_id: 'c3' }],
        },
        entitiesById: { c3: contact },
      });

      const results = await service.findDuplicateContacts(
        { email: 'x@y.com', phone: '+1 415 555 2671' },
        0.5,
        10
      );
      expect(results).toHaveLength(1);
      expect(results[0].highlights).toEqual(['email']);
    });

    it('matches by name similarity above threshold and tags ["name"]', async () => {
      const service = new DuplicateSearchService(db);
      const match = makeContact('c4', {
        first_name: 'Alice',
        last_name: 'Zhang',
      });
      stubSeams(service, { nameMatches: [match] });

      const results = await service.findDuplicateContacts(
        { first_name: 'Alice', last_name: 'Zhang' },
        0.9,
        10
      );
      expect(results).toHaveLength(1);
      expect(results[0].entity.id).toBe('c4');
      expect(results[0].highlights).toEqual(['name']);
      expect(results[0].similarity).toBeGreaterThanOrEqual(0.9);
    });

    it('drops name candidates below threshold', async () => {
      const service = new DuplicateSearchService(db);
      const match = makeContact('c5', {
        first_name: 'Bob',
        last_name: 'Kumar',
      });
      stubSeams(service, { nameMatches: [match] });

      const results = await service.findDuplicateContacts(
        { first_name: 'Alice', last_name: 'Zhang' },
        0.9,
        10
      );
      expect(results).toHaveLength(0);
    });

    it('sorts by similarity descending and respects maxResults', async () => {
      const service = new DuplicateSearchService(db);
      const exact = makeContact('email-match');
      const nameMatch = makeContact('name-match', {
        first_name: 'Alice',
        last_name: 'Zhang',
      });
      stubSeams(service, {
        emailEntities: [{ id: 'email-1' } as Entity],
        relationsByEntityId: { 'email-1': [{ from_entity_id: 'email-match' }] },
        entitiesById: { 'email-match': exact },
        nameMatches: [nameMatch],
      });

      const results = await service.findDuplicateContacts(
        {
          email: 'a@b.com',
          first_name: 'Alice',
          last_name: 'Zhang',
        },
        0.5,
        1
      );
      // email match (1.0) sorts first; maxResults=1 truncates the name match
      expect(results).toHaveLength(1);
      expect(results[0].entity.id).toBe('email-match');
    });

    it('returns empty array when nothing matches', async () => {
      const service = new DuplicateSearchService(db);
      stubSeams(service, {});
      const results = await service.findDuplicateContacts(
        { first_name: 'Nobody', last_name: 'Here' },
        0.5,
        10
      );
      expect(results).toEqual([]);
    });
  });

  describe('findDuplicates (routing)', () => {
    it('routes Contact entities through fuzzy contact detection', async () => {
      const service = new DuplicateSearchService(db);
      const contact = makeContact('c1');
      stubSeams(service, {
        emailEntities: [{ id: 'email-1' } as Entity],
        relationsByEntityId: { 'email-1': [{ from_entity_id: 'c1' }] },
        entitiesById: { c1: contact },
      });

      const result = await service.findDuplicates({
        entity_type: 'Contact',
        properties: { email: 'alice@example.com' },
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data![0].entity.id).toBe('c1');
    });

    it('returns empty data for non-Contact entity types (no vector service)', async () => {
      const service = new DuplicateSearchService(db);
      const result = await service.findDuplicates({
        entity_type: 'Company',
        properties: { name: 'Acme' },
      });
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('prefers vector duplicates when transformers + vector repo present', async () => {
      const transformers = {
        generateEmbedding: vi.fn().mockResolvedValue({
          success: true,
          data: { embedding: new Float32Array(384).fill(0.1) },
        }),
      } as unknown as TransformersService;
      const repo = createMockVectorRepository({
        searchSimilar: vi
          .fn()
          .mockResolvedValue([{ id: 'v1', similarity: 0.99 }]),
      });
      const service = new DuplicateSearchService(db, transformers, repo);
      const vectorEntity = makeContact('v1', { first_name: 'Alice' });
      (service as any).getEntitiesByIds = vi
        .fn()
        .mockResolvedValue(new Map([['v1', vectorEntity]]));

      const result = await service.findDuplicates({
        entity_type: 'Contact',
        properties: { first_name: 'Alice' },
        similarity_threshold: 0.954,
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data![0].entity.id).toBe('v1');
      expect(result.data![0].score).toBeCloseTo(99, 5);
    });
  });
});
