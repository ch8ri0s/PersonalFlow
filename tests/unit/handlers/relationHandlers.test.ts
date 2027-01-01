/**
 * Relation IPC Handlers Unit Tests
 * Tests for relationship IPC handlers with factory pattern and Zod validation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  registerRelationHandlers,
  todayLocalIsoDate,
} from '../../../src/electron/handlers/migrated/relationHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import { schemas } from '../../../src/electron/validation/schemas';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';
import { bindServiceRequirement } from '../../../src/electron/handlers/serviceRequirement';

describe('Relation IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    ({ factory, registeredHandlers } = makeMockFactory());

    // Create mock services
    mockServices = {
      kgRelationshipService: {
        createRelation: vi.fn(),
        deleteRelation: vi.fn(),
        endRelation: vi.fn(),
        listPersonRelationsForContact: vi.fn(),
        getKnownPersonally: vi.fn(),
        setKnownPersonally: vi.fn(),
        traverseRelations: vi.fn(),
        getEntityNetwork: vi.fn(),
        getBatchRelationships: vi.fn(),
        queryRelations: vi.fn(),
        getGraphEdges: vi.fn(),
        getOnboardingGraph: vi.fn(),
      },
    } as any;

    // Register handlers
    registerRelationHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'kg:relation:create',
        'kg:relation:end',
        'kg:relation:delete',
        'kg:relation:listForContact',
        'kg:relation:getKnownPersonally',
        'kg:relation:setKnownPersonally',
        'kg:relation:traverse',
        'kg:relation:network',
        'kg:relation:getBatch',
        'kg:relation:query',
        'kg:relation:getGraphEdges',
        'kg:relation:employerAsOf',
        'kg:relation:contactsAtCompany',
        'kg:relation:getOnboardingGraph',
      ]);
    });

    it('binds the Story 56.2 channels to their OWN Zod schemas (identity, not just presence)', () => {
      // A copy-pasted registration that reuses another channel's schema (e.g.
      // relation.query) would still "have a schema" but silently accept the
      // wrong payload shape. Pin schema IDENTITY to the exported schema module.
      expect(registeredHandlers.get('kg:relation:employerAsOf')!.schema).toBe(
        schemas.relation.employerAsOf
      );
      expect(
        registeredHandlers.get('kg:relation:contactsAtCompany')!.schema
      ).toBe(schemas.relation.contactsAtCompany);
    });
  });

  describe('kg:relation:create Handler', () => {
    it('should create relation with valid data', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'rel-123',
          from_entity_id: 'entity-1',
          to_entity_id: 'entity-2',
          type: 'has_email',
          properties: { is_primary: true },
          confidence: 1.0,
        },
      };

      mockServices.kgRelationshipService!.createRelation = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:create');
      const result = await handler.handler({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: 'has_email',
        properties: { is_primary: true },
      });

      expect(result).toEqual(mockResult);
      // Handler calls service with options object
      expect(
        mockServices.kgRelationshipService!.createRelation
      ).toHaveBeenCalledWith({
        from: 'entity-1',
        to: 'entity-2',
        type: 'has_email',
        properties: { is_primary: true },
      });
    });

    it('should throw error when service not available', async () => {
      const handlerWithoutService =
        registeredHandlers.get('kg:relation:create');
      const servicesWithoutRelation = {} as Services;

      factory = {
        register: vi.fn((config) => {
          registeredHandlers.set(config.channel, {
            ...config,
            handler: bindServiceRequirement(config),
          });
        }),
      } as any;

      registerRelationHandlers(factory, servicesWithoutRelation);

      const handler = registeredHandlers.get('kg:relation:create');

      const result = await handler.handler({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        type: 'has_email',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Relationship service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should handle relation creation with empty properties', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'rel-124',
          from_entity_id: 'entity-1',
          to_entity_id: 'entity-2',
          type: 'works_at',
        },
      };

      mockServices.kgRelationshipService!.createRelation = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:create');
      const result = await handler.handler({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        type: 'works_at',
      });

      expect(result).toEqual(mockResult);
    });
  });

  describe('kg:relation:getGraphEdges Handler', () => {
    it('should fetch graph edges for the given entity ids', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            id: 'rel-1',
            from_entity_id: 'entity-1',
            to_entity_id: 'entity-2',
            relation_type: 'works_at',
            properties: {},
          },
        ],
      };

      mockServices.kgRelationshipService!.getGraphEdges = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:getGraphEdges');
      const result = await handler.handler({
        entity_ids: ['entity-1', 'entity-2'],
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.getGraphEdges
      ).toHaveBeenCalledWith(['entity-1', 'entity-2'], undefined);
    });

    it('should pass an explicit limit through to the service', async () => {
      const mockResult = { success: true, data: [] };
      mockServices.kgRelationshipService!.getGraphEdges = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:getGraphEdges');
      await handler.handler({ entity_ids: ['entity-1'], limit: 50 });

      expect(
        mockServices.kgRelationshipService!.getGraphEdges
      ).toHaveBeenCalledWith(['entity-1'], 50);
    });

    it('should throw error when service not available', async () => {
      const servicesWithoutRelation = {} as Services;

      factory = {
        register: vi.fn((config) => {
          registeredHandlers.set(config.channel, {
            ...config,
            handler: bindServiceRequirement(config),
          });
        }),
      } as any;

      registerRelationHandlers(factory, servicesWithoutRelation);

      const handler = registeredHandlers.get('kg:relation:getGraphEdges');
      const result = await handler.handler({ entity_ids: ['entity-1'] });

      expect(result).toMatchObject({
        success: false,
        error: 'Relationship service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:relation:employerAsOf Handler (Story 56.2)', () => {
    it('delegates contact_id + date to the facade', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            relation_id: 'r1',
            company_id: 'acme',
            company_name: 'Acme',
            job_title: 'Engineer',
            start_date: '2020-01-01',
            end_date: null,
            is_current: true,
          },
        ],
      };
      mockServices.kgRelationshipService!.employerAsOf = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:employerAsOf');
      const result = await handler.handler({
        contact_id: 'jane',
        date: '2021-06-01',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.employerAsOf
      ).toHaveBeenCalledWith('jane', '2021-06-01');
    });
  });

  describe('kg:relation:contactsAtCompany Handler (Story 56.2)', () => {
    it('delegates company_id + date + optional period_end to the facade', async () => {
      const mockResult = { success: true, data: [] };
      mockServices.kgRelationshipService!.contactsAtCompany = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:contactsAtCompany');
      await handler.handler({
        company_id: 'acme',
        date: '2021-01-01',
        period_end: '2021-12-31',
      });

      expect(
        mockServices.kgRelationshipService!.contactsAtCompany
      ).toHaveBeenCalledWith('acme', '2021-01-01', '2021-12-31');
    });
  });

  describe('kg:relation:getOnboardingGraph Handler (Story 93.2)', () => {
    const snapshot = {
      contact_total: 2,
      organisation_total: 1,
      contacts: [{ id: 'c1' }, { id: 'c2' }],
      organisations: [{ id: 'o1', name: 'Acme' }],
      links: [{ contact_id: 'c1', organisation_id: 'o1' }],
    };

    it('is bound to its own schema and tolerates three fetches a second', () => {
      const config = registeredHandlers.get('kg:relation:getOnboardingGraph')!;
      expect(config.schema).toBe(schemas.relation.onboardingGraph);
      expect(config.rateLimit.maxRequests).toBeGreaterThanOrEqual(180);
      expect(config.rateLimit.windowMs).toBe(60000);
    });

    it('delegates the optional limit to the facade', async () => {
      mockServices.kgRelationshipService!.getOnboardingGraph = vi
        .fn()
        .mockResolvedValue({ success: true, data: snapshot });
      const handler = registeredHandlers.get('kg:relation:getOnboardingGraph');

      expect(await handler.handler({})).toEqual({
        success: true,
        data: snapshot,
      });
      expect(
        mockServices.kgRelationshipService!.getOnboardingGraph
      ).toHaveBeenCalledWith(undefined);

      await handler.handler({ limit: 500 });
      expect(
        mockServices.kgRelationshipService!.getOnboardingGraph
      ).toHaveBeenLastCalledWith(500);
    });

    it('accepts no limit or one up to 10,000, nothing else', () => {
      const schema = schemas.relation.onboardingGraph;
      expect(schema.safeParse({}).success).toBe(true);
      expect(schema.safeParse({ limit: 10000 }).success).toBe(true);
      expect(schema.safeParse({ limit: 10001 }).success).toBe(false);
      expect(schema.safeParse({ limit: 0 }).success).toBe(false);
      expect(schema.safeParse({ limit: 1.5 }).success).toBe(false);
    });
  });

  describe('kg:relation:traverse Handler', () => {
    it('should traverse relations from entity', async () => {
      const mockResult = {
        success: true,
        data: {
          paths: [
            ['entity-1', 'entity-2'],
            ['entity-1', 'entity-3', 'entity-4'],
          ],
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'entity-1',
              to_entity_id: 'entity-2',
            },
            {
              id: 'rel-2',
              from_entity_id: 'entity-1',
              to_entity_id: 'entity-3',
            },
          ],
        },
      };

      mockServices.kgRelationshipService!.traverseRelations = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:traverse');
      const result = await handler.handler({
        entity_id: 'entity-1',
        depth: 2,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.traverseRelations
      ).toHaveBeenCalledWith('entity-1', 2, undefined, undefined);
    });

    it('should traverse with relation type filter', async () => {
      const mockResult = {
        success: true,
        data: {
          paths: [['entity-1', 'entity-2']],
          relations: [{ id: 'rel-1', type: 'has_email' }],
        },
      };

      mockServices.kgRelationshipService!.traverseRelations = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:traverse');
      const result = await handler.handler({
        entity_id: 'entity-1',
        depth: 1,
        relation_type: 'has_email',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.traverseRelations
      ).toHaveBeenCalledWith('entity-1', 1, 'has_email', undefined);
    });

    it('should traverse with direction filter', async () => {
      const mockResult = {
        success: true,
        data: {
          paths: [],
          relations: [],
        },
      };

      mockServices.kgRelationshipService!.traverseRelations = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:traverse');
      const result = await handler.handler({
        entity_id: 'entity-1',
        depth: 2,
        direction: 'outgoing',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.traverseRelations
      ).toHaveBeenCalledWith('entity-1', 2, undefined, 'outgoing');
    });
  });

  describe('kg:relation:network Handler', () => {
    it('should get entity network', async () => {
      const mockResult = {
        success: true,
        data: {
          entity_id: 'entity-1',
          entities: [
            { id: 'entity-2', type: 'Email', name: 'john@example.com' },
            { id: 'entity-3', type: 'Phone', name: '+1234567890' },
          ],
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'entity-1',
              to_entity_id: 'entity-2',
            },
            {
              id: 'rel-2',
              from_entity_id: 'entity-1',
              to_entity_id: 'entity-3',
            },
          ],
        },
      };

      mockServices.kgRelationshipService!.getEntityNetwork = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:network');
      const result = await handler.handler({
        entity_id: 'entity-1',
        depth: 1,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.getEntityNetwork
      ).toHaveBeenCalledWith('entity-1', 1, undefined);
    });

    it('should get network with default depth', async () => {
      const mockResult = {
        success: true,
        data: {
          entity_id: 'entity-1',
          entities: [],
          relations: [],
        },
      };

      mockServices.kgRelationshipService!.getEntityNetwork = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:network');
      const result = await handler.handler({
        entity_id: 'entity-1',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.getEntityNetwork
      ).toHaveBeenCalledWith('entity-1', undefined, undefined);
    });

    it('should get deep network', async () => {
      const mockResult = {
        success: true,
        data: {
          entity_id: 'entity-1',
          entities: [
            { id: 'entity-2', type: 'Contact' },
            { id: 'entity-3', type: 'Company' },
            { id: 'entity-4', type: 'Contact' },
          ],
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'entity-1',
              to_entity_id: 'entity-2',
            },
            {
              id: 'rel-2',
              from_entity_id: 'entity-2',
              to_entity_id: 'entity-3',
            },
            {
              id: 'rel-3',
              from_entity_id: 'entity-3',
              to_entity_id: 'entity-4',
            },
          ],
        },
      };

      mockServices.kgRelationshipService!.getEntityNetwork = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:network');
      const result = await handler.handler({
        entity_id: 'entity-1',
        depth: 3,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.getEntityNetwork
      ).toHaveBeenCalledWith('entity-1', 3, undefined);
    });

    it('should pass relation_types filter to getEntityNetwork', async () => {
      const mockResult = { success: true, data: { nodes: [], edges: [] } };
      mockServices.kgRelationshipService!.getEntityNetwork = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:network');
      await handler.handler({
        entity_id: 'entity-1',
        depth: 2,
        relation_types: ['works_at', 'tagged_with'],
      });

      expect(
        mockServices.kgRelationshipService!.getEntityNetwork
      ).toHaveBeenCalledWith('entity-1', 2, {
        relationTypes: ['works_at', 'tagged_with'],
      });
    });
  });

  describe('Error Handling', () => {
    it('should handle service errors in create relation', async () => {
      mockServices.kgRelationshipService!.createRelation = vi
        .fn()
        .mockRejectedValue(new Error('Database error'));

      const handler = registeredHandlers.get('kg:relation:create');

      await expect(
        handler.handler({
          from_entity_id: 'entity-1',
          to_entity_id: 'entity-2',
          type: 'has_email',
        })
      ).rejects.toThrow('Database error');
    });

    it('should handle service errors in traverse', async () => {
      mockServices.kgRelationshipService!.traverseRelations = vi
        .fn()
        .mockRejectedValue(new Error('Traversal failed'));

      const handler = registeredHandlers.get('kg:relation:traverse');

      await expect(
        handler.handler({
          entity_id: 'entity-1',
          depth: 2,
        })
      ).rejects.toThrow('Traversal failed');
    });

    it('should handle service errors in network analysis', async () => {
      mockServices.kgRelationshipService!.getEntityNetwork = vi
        .fn()
        .mockRejectedValue(new Error('Network analysis failed'));

      const handler = registeredHandlers.get('kg:relation:network');

      await expect(
        handler.handler({
          entity_id: 'entity-1',
          depth: 1,
        })
      ).rejects.toThrow('Network analysis failed');
    });
  });

  describe('Story 95.2 profile channels', () => {
    const ID = '6f1c2b8e-4a3d-4e5f-9a7b-1c2d3e4f5a6b';

    it('binds end / delete / listForContact to their own schemas', () => {
      expect(registeredHandlers.get('kg:relation:end')!.schema).toBe(
        schemas.relation.end
      );
      expect(registeredHandlers.get('kg:relation:delete')!.schema).toBe(
        schemas.relation.delete
      );
      expect(registeredHandlers.get('kg:relation:listForContact')!.schema).toBe(
        schemas.relation.listForContact
      );
    });

    it.each([
      [schemas.relation.end, { id: 'not-a-uuid' }],
      [schemas.relation.delete, { id: 'not-a-uuid' }],
      [schemas.relation.listForContact, { contact_id: 'not-a-uuid' }],
    ])('rejects a non-uuid id', (schema, payload) => {
      expect(schema.safeParse(payload).success).toBe(false);
    });

    it('accepts uuid ids', () => {
      expect(schemas.relation.end.safeParse({ id: ID }).success).toBe(true);
      expect(schemas.relation.delete.safeParse({ id: ID }).success).toBe(true);
      expect(
        schemas.relation.listForContact.safeParse({ contact_id: ID }).success
      ).toBe(true);
    });

    it('ends a relation as of today in local time', async () => {
      const ended = { success: true, data: { id: ID } };
      const svc = mockServices.kgRelationshipService!;
      vi.mocked(svc.endRelation).mockResolvedValue(ended as any);

      const result = await registeredHandlers
        .get('kg:relation:end')
        .handler({ id: ID });

      expect(result).toBe(ended);
      expect(svc.endRelation).toHaveBeenCalledWith(ID, todayLocalIsoDate());
    });

    it('formats today as the local calendar date', () => {
      // 23:30 local on 31 Dec stays 31 Dec (no UTC roll-over).
      expect(todayLocalIsoDate(new Date(2026, 11, 31, 23, 30))).toBe(
        '2026-12-31'
      );
      expect(todayLocalIsoDate(new Date(2027, 0, 5, 0, 5))).toBe('2027-01-05');
    });

    it('soft-deletes through the facade', async () => {
      const svc = mockServices.kgRelationshipService!;
      vi.mocked(svc.deleteRelation).mockResolvedValue({ success: true } as any);

      const result = await registeredHandlers
        .get('kg:relation:delete')
        .handler({ id: ID });

      expect(result).toEqual({ success: true });
      expect(svc.deleteRelation).toHaveBeenCalledWith(ID);
    });

    it("lists a contact's person relations through the facade", async () => {
      const svc = mockServices.kgRelationshipService!;
      const listed = { success: true, data: [] };
      vi.mocked(svc.listPersonRelationsForContact).mockResolvedValue(
        listed as any
      );

      const result = await registeredHandlers
        .get('kg:relation:listForContact')
        .handler({ contact_id: ID });

      expect(result).toBe(listed);
      expect(svc.listPersonRelationsForContact).toHaveBeenCalledWith(ID);
    });
  });

  describe('Story 95.3 "I know them" channels', () => {
    const ID = '6f1c2b8e-4a3d-4e5f-9a7b-1c2d3e4f5a6b';

    it('binds get / set to their own schemas', () => {
      expect(
        registeredHandlers.get('kg:relation:getKnownPersonally')!.schema
      ).toBe(schemas.relation.getKnownPersonally);
      expect(
        registeredHandlers.get('kg:relation:setKnownPersonally')!.schema
      ).toBe(schemas.relation.setKnownPersonally);
    });

    it.each([
      [schemas.relation.getKnownPersonally, { contact_id: 'not-a-uuid' }],
      [
        schemas.relation.setKnownPersonally,
        { contact_id: 'not-a-uuid', known: true },
      ],
      [schemas.relation.setKnownPersonally, { contact_id: ID, known: 'yes' }],
      [schemas.relation.setKnownPersonally, { contact_id: ID }],
    ])('rejects an invalid payload', (schema, payload) => {
      expect(schema.safeParse(payload).success).toBe(false);
    });

    it('reads the state through the facade', async () => {
      const svc = mockServices.kgRelationshipService!;
      const state = {
        success: true,
        data: { contact_id: ID, known_personally: true },
      };
      vi.mocked(svc.getKnownPersonally).mockResolvedValue(state as any);

      const result = await registeredHandlers
        .get('kg:relation:getKnownPersonally')
        .handler({ contact_id: ID });

      expect(result).toBe(state);
      expect(svc.getKnownPersonally).toHaveBeenCalledWith(ID);
    });

    it.each([true, false])(
      'sets known=%s with today in local time',
      async (known) => {
        const svc = mockServices.kgRelationshipService!;
        const state = {
          success: true,
          data: { contact_id: ID, known_personally: known },
        };
        vi.mocked(svc.setKnownPersonally).mockResolvedValue(state as any);

        const result = await registeredHandlers
          .get('kg:relation:setKnownPersonally')
          .handler({ contact_id: ID, known });

        expect(result).toBe(state);
        expect(svc.setKnownPersonally).toHaveBeenCalledWith(
          ID,
          known,
          todayLocalIsoDate()
        );
      }
    );
  });
});
