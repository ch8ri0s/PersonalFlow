/**
 * Entity IPC Handlers Unit Tests
 * Tests for entity IPC handlers with factory pattern and Zod validation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerEntityHandlers } from '../../../src/electron/handlers/migrated/entityHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import { SurvivorshipService } from '../../../src/services/kg/workflows/survivorship/SurvivorshipService';
import type { Services } from '../../../src/types/serviceManager';

describe('Entity IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    // Create mock services with proper db mock
    mockServices = {
      kgEntityService: {
        createEntity: vi.fn(),
        getEntity: vi.fn(),
        updateEntity: vi.fn(),
        deleteEntity: vi.fn(),
        searchEntities: vi.fn(),
        getEntitiesByIds: vi.fn(),
        queryEntities: vi.fn(),
      },
      db: {
        all: vi.fn().mockResolvedValue([]), // Mock db.all for transformer
        get: vi.fn().mockResolvedValue(null),
        run: vi.fn().mockResolvedValue({ changes: 0 }),
      },
    } as any;

    // Register handlers
    registerEntityHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register kg:entity:create handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:entity:create',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 100,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:entity:get handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:entity:get',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 1000,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:entity:update handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:entity:update',
          schema: expect.any(Object),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:entity:delete handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:entity:delete',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 50,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:entity:search handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:entity:search',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 200,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:entity:getBatch handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:entity:getBatch',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 50,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:entity:query handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:entity:query',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 200,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register all 11 entity handlers', () => {
      // 9 original + 2 new (entity:restore, entity:getCascadeImpact) from Story 1-4
      expect(factory.register).toHaveBeenCalledTimes(11);
    });
  });

  describe('kg:entity:create Handler', () => {
    it('should create entity successfully', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          confidence: 1.0,
          is_current: true,
          created_at: new Date(),
          updated_at: new Date(),
        },
      };

      mockServices.kgEntityService!.createEntity = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:entity:create');
      const result = await handlerConfig.handler({
        type: 'Contact',
        data: { first_name: 'John', last_name: 'Doe' },
      });

      expect(result.success).toBe(true);
      expect(result.data.type).toBe('Contact');
      expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith(
        'Contact',
        { first_name: 'John', last_name: 'Doe' }
      );
    });

    it('should return error result when service is not available', async () => {
      mockServices.kgEntityService = undefined;

      const handlerConfig = registeredHandlers.get('kg:entity:create');

      const result = await handlerConfig.handler({
        type: 'Contact',
        data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('should pass through service errors', async () => {
      mockServices.kgEntityService!.createEntity = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'Validation failed' });

      const handlerConfig = registeredHandlers.get('kg:entity:create');
      const result = await handlerConfig.handler({
        type: 'Contact',
        data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Validation failed');
    });

    it('should respect rate limits', () => {
      const handlerConfig = registeredHandlers.get('kg:entity:create');
      expect(handlerConfig.rateLimit.maxRequests).toBe(100);
      expect(handlerConfig.rateLimit.windowMs).toBe(60000);
    });
  });

  describe('kg:entity:get Handler', () => {
    it('should get entity by ID', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'Jane Smith',
          properties: {},
          confidence: 1.0,
          is_current: true,
          created_at: new Date(),
          updated_at: new Date(),
        },
      };

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:entity:get');
      const result = await handlerConfig.handler({ id: 'entity-123' });

      expect(result.success).toBe(true);
      expect(result.data.id).toBe('entity-123');
      expect(mockServices.kgEntityService!.getEntity).toHaveBeenCalledWith(
        'entity-123'
      );
    });

    it('should handle non-existent entity', async () => {
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'Entity not found' });

      const handlerConfig = registeredHandlers.get('kg:entity:get');
      const result = await handlerConfig.handler({ id: 'non-existent' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity not found');
    });

    it('should return error result when service is not available', async () => {
      mockServices.kgEntityService = undefined;

      const handlerConfig = registeredHandlers.get('kg:entity:get');

      const result = await handlerConfig.handler({ id: 'entity-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('should have higher rate limit than create', () => {
      const handlerConfig = registeredHandlers.get('kg:entity:get');
      expect(handlerConfig.rateLimit.maxRequests).toBe(1000);
    });
  });

  describe('kg:entity:update Handler', () => {
    it('should update entity successfully', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'Updated Name',
          properties: { status: 'updated' },
          confidence: 1.0,
          is_current: true,
          created_at: new Date(),
          updated_at: new Date(),
        },
      };

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockResult);
      mockServices.kgEntityService!.updateEntity = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:entity:update');
      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { name: 'Updated Name', properties: { status: 'updated' } },
      });

      expect(result.success).toBe(true);
      expect(result.data.name).toBe('Updated Name');
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'entity-123',
        { name: 'Updated Name', properties: { status: 'updated' } }
      );
    });

    it('should handle update of non-existent entity', async () => {
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'Entity not found' });
      mockServices.kgEntityService!.updateEntity = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'Entity not found' });

      const handlerConfig = registeredHandlers.get('kg:entity:update');
      const result = await handlerConfig.handler({
        id: 'non-existent',
        data: { name: 'New Name' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity not found');
    });

    it('should return error result when service is not available', async () => {
      mockServices.kgEntityService = undefined;

      const handlerConfig = registeredHandlers.get('kg:entity:update');

      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    });

    // P10 — observation-write integration. The shared `mockServices` doesn't
    // carry an `observationRepository`, so each P10 test registers a fresh
    // factory wired to a per-test mock. Helper extracted to defuse the
    // sonar "duplicated lines on new code" gate.
    const setupObsHandler = (
      observationCreate: ReturnType<typeof vi.fn>,
      entityProps: Record<string, unknown> = {}
    ) => {
      const mockUpdate = {
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'Jane',
          properties: entityProps,
          confidence: 1.0,
          is_current: true,
          created_at: new Date(),
          updated_at: new Date(),
        },
      };
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockUpdate);
      mockServices.kgEntityService!.updateEntity = vi
        .fn()
        .mockResolvedValue(mockUpdate);

      const handlers = new Map<string, any>();
      const obsFactory = {
        register: vi.fn().mockImplementation((cfg: any) => {
          handlers.set(cfg.channel, cfg);
        }),
      } as any;
      registerEntityHandlers(obsFactory, {
        kgEntityService: mockServices.kgEntityService,
        entityProjectionService: null,
        observationRepository: { create: observationCreate } as any,
      });
      return handlers.get('kg:entity:update');
    };

    it('P10: writes an audit observation when params.observation is provided', async () => {
      const observationCreate = vi.fn();
      const handlerConfig = setupObsHandler(observationCreate, {
        linkedin_url: 'https://www.linkedin.com/in/jane',
      });
      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { linkedin_url: 'https://www.linkedin.com/in/jane' },
        observation: {
          type: 'linkedin_url_linked',
          category: 'integration',
          content:
            'linkedin_url linked from LinkedIn search on 2026-05-13T22:55:00Z by user',
          source: 'linkedin_tab_save_2026-05-13T22:55:00Z',
          properties: { linkedin_url: 'https://www.linkedin.com/in/jane' },
        },
      });

      expect(result.success).toBe(true);
      expect(observationCreate).toHaveBeenCalledTimes(1);
      const [observationArg] = observationCreate.mock.calls[0];
      expect(observationArg).toMatchObject({
        entity_id: 'entity-123',
        observation_type: 'linkedin_url_linked',
        category: 'integration',
        content:
          'linkedin_url linked from LinkedIn search on 2026-05-13T22:55:00Z by user',
        source: 'linkedin_tab_save_2026-05-13T22:55:00Z',
        confidence: 1,
      });
      // ID is generated server-side via randomUUID — verify it's a
      // non-empty string.
      expect(typeof observationArg.id).toBe('string');
      expect(observationArg.id.length).toBeGreaterThan(0);
    });

    it('P10: silently skips observation when params.observation is absent (back-compat)', async () => {
      const observationCreate = vi.fn();
      const handlerConfig = setupObsHandler(observationCreate);
      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { name: 'Jane' },
      });

      expect(result.success).toBe(true);
      expect(observationCreate).not.toHaveBeenCalled();
    });

    it('P10: observation-write failure does NOT roll back the update or break the response', async () => {
      const observationCreate = vi.fn().mockImplementation(() => {
        throw new Error('DB connection lost');
      });
      const handlerConfig = setupObsHandler(observationCreate);
      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { name: 'Jane' },
        observation: { type: 'test', content: 'test', source: 'test' },
      });

      // Update result is preserved despite the observation throw.
      expect(result.success).toBe(true);
      expect(observationCreate).toHaveBeenCalledTimes(1);
    });
  });

  describe('kg:entity:update Handler — Story 52.1 Phase B source record tap', () => {
    // The shared `mockServices` doesn't carry a `contactSourceRecordRepository`,
    // so each test in this block registers a fresh factory wired to a
    // per-test mock — same pattern as `setupObsHandler` above.
    const setupSourceRecordHandler = (
      upsert: ReturnType<typeof vi.fn>,
      entityType: string = 'Contact',
      existingManualPayload?: Record<string, unknown>
    ) => {
      const mockUpdate = {
        success: true,
        data: {
          id: 'entity-123',
          type: entityType,
          name: 'Jane',
          properties: { first_name: 'Jane' },
          confidence: 1.0,
          is_current: true,
          created_at: new Date(),
          updated_at: new Date(),
        },
      };
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockUpdate);
      mockServices.kgEntityService!.updateEntity = vi
        .fn()
        .mockResolvedValue(mockUpdate);

      const handlers = new Map<string, any>();
      const srFactory = {
        register: vi.fn().mockImplementation((cfg: any) => {
          handlers.set(cfg.channel, cfg);
        }),
      } as any;
      registerEntityHandlers(srFactory, {
        kgEntityService: mockServices.kgEntityService,
        entityProjectionService: null,
        contactSourceRecordRepository: {
          upsert,
          getByConnectorRemoteId: vi
            .fn()
            .mockReturnValue(
              existingManualPayload
                ? { payload: existingManualPayload }
                : undefined
            ),
        } as any,
      });
      return handlers.get('kg:entity:update');
    };

    it('writes a manual source record for a Contact update', async () => {
      const upsert = vi.fn();
      const handlerConfig = setupSourceRecordHandler(upsert, 'Contact');

      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { first_name: 'Jane' },
      });

      expect(result.success).toBe(true);
      expect(upsert).toHaveBeenCalledTimes(1);
      const [record, expectedConnector] = upsert.mock.calls[0];
      expect(expectedConnector).toBe('manual');
      expect(record).toMatchObject({
        entityId: 'entity-123',
        connector: 'manual',
        remoteId: 'entity-123',
        payload: { first_name: 'Jane' },
      });
      expect(record.provenance).toMatchObject({
        source: 'manual',
        method: 'manual-edit',
      });
    });

    it('accumulates: a later single-field edit merges onto the existing manual payload (52.1 review)', async () => {
      const upsert = vi.fn();
      // A prior manual edit already recorded { company: 'Acme' }.
      const handlerConfig = setupSourceRecordHandler(upsert, 'Contact', {
        company: 'Acme',
      });

      await handlerConfig.handler({
        id: 'entity-123',
        data: { first_name: 'Jane' },
      });

      expect(upsert).toHaveBeenCalledTimes(1);
      const [record] = upsert.mock.calls[0];
      // Both the earlier and the new field survive in the manual payload.
      expect(record.payload).toEqual({
        company: 'Acme',
        first_name: 'Jane',
      });
    });

    it('does not write a source record for a non-Contact entity', async () => {
      const upsert = vi.fn();
      const handlerConfig = setupSourceRecordHandler(upsert, 'Company');

      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { name: 'Acme' },
      });

      expect(result.success).toBe(true);
      expect(upsert).not.toHaveBeenCalled();
    });

    it('does not write a source record when contactSourceRecordRepository is unwired', async () => {
      const mockUpdate = {
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'Jane',
          properties: {},
          confidence: 1.0,
          is_current: true,
          created_at: new Date(),
          updated_at: new Date(),
        },
      };
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockUpdate);
      mockServices.kgEntityService!.updateEntity = vi
        .fn()
        .mockResolvedValue(mockUpdate);

      const handlerConfig = registeredHandlers.get('kg:entity:update');
      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { first_name: 'Jane' },
      });

      expect(result.success).toBe(true);
    });

    it('source record write failure does NOT roll back the update or break the response', async () => {
      const upsert = vi.fn().mockImplementation(() => {
        throw new Error('DB connection lost');
      });
      const handlerConfig = setupSourceRecordHandler(upsert, 'Contact');

      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { first_name: 'Jane' },
      });

      expect(result.success).toBe(true);
      expect(upsert).toHaveBeenCalledTimes(1);
    });
  });

  describe('kg:entity:update Handler — Story 52.5 Phase B provenance-on-write tap', () => {
    // Mirrors setupSourceRecordHandler above, additionally wiring
    // fieldProvenanceRepository + a real SurvivorshipService so the golden
    // view computed from `getByEntity`'s fixture records is asserted
    // end-to-end (AC4/AC5: provenance can't disagree with what's written).
    const setupProvenanceHandler = (options: {
      upsert?: ReturnType<typeof vi.fn>;
      getByEntity?: ReturnType<typeof vi.fn>;
      upsertBatch?: ReturnType<typeof vi.fn>;
      entityType?: string;
    }) => {
      const mockUpdate = {
        success: true,
        data: {
          id: 'entity-123',
          type: options.entityType ?? 'Contact',
          name: 'Jane',
          properties: { first_name: 'Jane' },
          confidence: 1.0,
          is_current: true,
          created_at: new Date(),
          updated_at: new Date(),
        },
      };
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockUpdate);
      mockServices.kgEntityService!.updateEntity = vi
        .fn()
        .mockResolvedValue(mockUpdate);

      const handlers = new Map<string, any>();
      const provFactory = {
        register: vi.fn().mockImplementation((cfg: any) => {
          handlers.set(cfg.channel, cfg);
        }),
      } as any;
      registerEntityHandlers(provFactory, {
        kgEntityService: mockServices.kgEntityService,
        entityProjectionService: null,
        contactSourceRecordRepository: {
          upsert: options.upsert ?? vi.fn(),
          getByEntity: options.getByEntity ?? vi.fn().mockReturnValue([]),
          getByConnectorRemoteId: vi.fn().mockReturnValue(undefined),
        } as any,
        fieldProvenanceRepository: {
          upsertBatch: options.upsertBatch ?? vi.fn(),
        } as any,
        survivorshipService: new SurvivorshipService(),
      });
      return handlers.get('kg:entity:update');
    };

    it('writes entity_field_provenance rows reflecting the manual source record just written', async () => {
      const upsertBatch = vi.fn();
      const handlerConfig = setupProvenanceHandler({
        // The manual write above created this row; getByEntity simulates
        // reading it back for the golden-view computation.
        getByEntity: vi.fn().mockReturnValue([
          {
            id: 'sr1',
            entityId: 'entity-123',
            connector: 'manual',
            remoteId: 'entity-123',
            payload: { first_name: 'Jane' },
            provenance: null,
            observedAt: 1000,
            createdAt: 1000,
            updatedAt: 1000,
          },
        ]),
        upsertBatch,
      });

      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { first_name: 'Jane' },
      });

      expect(result.success).toBe(true);
      expect(upsertBatch).toHaveBeenCalledTimes(1);
      const [entityId, rows] = upsertBatch.mock.calls[0];
      expect(entityId).toBe('entity-123');
      const firstNameRow = rows.find((r: any) => r.field === 'first_name');
      expect(firstNameRow).toBeDefined();
      // The provenance source matches the connector of the source record
      // that decided the value — never disagrees with what was displayed.
      expect(firstNameRow.source).toBe('manual');
    });

    it('does not write provenance for a non-Contact entity', async () => {
      const upsertBatch = vi.fn();
      const handlerConfig = setupProvenanceHandler({
        entityType: 'Company',
        upsertBatch,
      });

      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { name: 'Acme' },
      });

      expect(result.success).toBe(true);
      expect(upsertBatch).not.toHaveBeenCalled();
    });

    it('does not write provenance when fieldProvenanceRepository is unwired', async () => {
      const mockUpdate = {
        success: true,
        data: {
          id: 'entity-123',
          type: 'Contact',
          name: 'Jane',
          properties: { first_name: 'Jane' },
          confidence: 1.0,
          is_current: true,
          created_at: new Date(),
          updated_at: new Date(),
        },
      };
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue(mockUpdate);
      mockServices.kgEntityService!.updateEntity = vi
        .fn()
        .mockResolvedValue(mockUpdate);

      const handlers = new Map<string, any>();
      const srFactory = {
        register: vi.fn().mockImplementation((cfg: any) => {
          handlers.set(cfg.channel, cfg);
        }),
      } as any;
      // Only contactSourceRecordRepository wired — no
      // fieldProvenanceRepository/survivorshipService — so the provenance
      // tap must silently no-op.
      registerEntityHandlers(srFactory, {
        kgEntityService: mockServices.kgEntityService,
        entityProjectionService: null,
        contactSourceRecordRepository: { upsert: vi.fn() } as any,
      });
      const handlerConfig = handlers.get('kg:entity:update');

      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { first_name: 'Jane' },
      });

      expect(result.success).toBe(true);
    });

    it('provenance write failure does NOT roll back the update or break the response', async () => {
      const upsertBatch = vi.fn().mockImplementation(() => {
        throw new Error('provenance DB unavailable');
      });
      const handlerConfig = setupProvenanceHandler({
        getByEntity: vi.fn().mockReturnValue([
          {
            id: 'sr1',
            entityId: 'entity-123',
            connector: 'manual',
            remoteId: 'entity-123',
            payload: { first_name: 'Jane' },
            provenance: null,
            observedAt: 1000,
            createdAt: 1000,
            updatedAt: 1000,
          },
        ]),
        upsertBatch,
      });

      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { first_name: 'Jane' },
      });

      expect(result.success).toBe(true);
      expect(upsertBatch).toHaveBeenCalledTimes(1);
    });

    it('skips the provenance write entirely when the source-record write itself failed', async () => {
      const getByEntity = vi.fn().mockReturnValue([]);
      const upsertBatch = vi.fn();
      const handlerConfig = setupProvenanceHandler({
        upsert: vi.fn().mockImplementation(() => {
          throw new Error('source record write failed');
        }),
        getByEntity,
        upsertBatch,
      });

      const result = await handlerConfig.handler({
        id: 'entity-123',
        data: { first_name: 'Jane' },
      });

      expect(result.success).toBe(true);
      expect(getByEntity).not.toHaveBeenCalled();
      expect(upsertBatch).not.toHaveBeenCalled();
    });
  });

  describe('kg:entity:delete Handler', () => {
    it('should delete entity successfully', async () => {
      const mockResult = {
        success: true,
        data: true,
      };

      mockServices.kgEntityService!.deleteEntity = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:entity:delete');
      const result = await handlerConfig.handler({ id: 'entity-123' });

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
      expect(mockServices.kgEntityService!.deleteEntity).toHaveBeenCalledWith(
        'entity-123'
      );
    });

    it('should handle deletion of non-existent entity', async () => {
      mockServices.kgEntityService!.deleteEntity = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'Entity not found' });

      const handlerConfig = registeredHandlers.get('kg:entity:delete');
      const result = await handlerConfig.handler({ id: 'non-existent' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity not found');
    });

    it('should return error result when service is not available', async () => {
      mockServices.kgEntityService = undefined;

      const handlerConfig = registeredHandlers.get('kg:entity:delete');

      const result = await handlerConfig.handler({ id: 'entity-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('should have stricter rate limits for deletion', () => {
      const handlerConfig = registeredHandlers.get('kg:entity:delete');
      expect(handlerConfig.rateLimit.maxRequests).toBe(50);
    });
  });

  describe('kg:entity:search Handler', () => {
    it('should search entities successfully', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            id: 'entity-1',
            type: 'Contact',
            name: 'Alice',
            properties: {},
            confidence: 1.0,
            is_current: true,
            created_at: new Date(),
            updated_at: new Date(),
          },
          {
            id: 'entity-2',
            type: 'Contact',
            name: 'Bob',
            properties: {},
            confidence: 1.0,
            is_current: true,
            created_at: new Date(),
            updated_at: new Date(),
          },
        ],
      };

      mockServices.kgEntityService!.searchEntities = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:entity:search');
      const result = await handlerConfig.handler({
        type: 'Contact',
        query: 'test',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(mockServices.kgEntityService!.searchEntities).toHaveBeenCalledWith(
        {
          type: 'Contact',
          query: 'test',
          limit: 10,
        }
      );
    });

    it('should handle empty search results', async () => {
      mockServices.kgEntityService!.searchEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const handlerConfig = registeredHandlers.get('kg:entity:search');
      const result = await handlerConfig.handler({ type: 'Contact' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });

    it('should return error result when service is not available', async () => {
      mockServices.kgEntityService = undefined;

      const handlerConfig = registeredHandlers.get('kg:entity:search');

      const result = await handlerConfig.handler({ type: 'Contact' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('should support pagination in search', async () => {
      const mockResult = {
        success: true,
        data: [],
      };

      mockServices.kgEntityService!.searchEntities = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:entity:search');
      await handlerConfig.handler({
        type: 'Contact',
        limit: 20,
        offset: 40,
      });

      expect(mockServices.kgEntityService!.searchEntities).toHaveBeenCalledWith(
        expect.objectContaining({
          limit: 20,
          offset: 40,
        })
      );
    });

    it('should support confidence threshold filtering', async () => {
      const mockResult = {
        success: true,
        data: [],
      };

      mockServices.kgEntityService!.searchEntities = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:entity:search');
      await handlerConfig.handler({
        type: 'Contact',
        confidence_threshold: 0.8,
      });

      expect(mockServices.kgEntityService!.searchEntities).toHaveBeenCalledWith(
        expect.objectContaining({
          confidence_threshold: 0.8,
        })
      );
    });
  });

  describe('Error Handling', () => {
    it('should handle service throwing exceptions', async () => {
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockRejectedValue(new Error('Database connection failed'));

      const handlerConfig = registeredHandlers.get('kg:entity:get');

      await expect(handlerConfig.handler({ id: 'entity-123' })).rejects.toThrow(
        'Database connection failed'
      );
    });

    it('should handle service returning error ServiceResult', async () => {
      mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Internal service error',
        code: 'INTERNAL_ERROR',
      });

      const handlerConfig = registeredHandlers.get('kg:entity:create');

      const result = await handlerConfig.handler({
        type: 'Contact',
        data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Internal service error');
      expect(result.code).toBe('INTERNAL_ERROR');
    });

    it('should handle timeout scenarios', async () => {
      mockServices.kgEntityService!.searchEntities = vi
        .fn()
        .mockImplementation(() => {
          return new Promise((resolve) => {
            setTimeout(() => resolve({ success: true, data: [] }), 5000);
          });
        });

      const handlerConfig = registeredHandlers.get('kg:entity:search');

      // This should eventually timeout based on Electron's default timeout
      const promise = handlerConfig.handler({ type: 'Contact' });
      expect(promise).toBeInstanceOf(Promise);
    });
  });

  describe('Validation Integration', () => {
    it('should have Zod schema for each handler', () => {
      const channels = [
        'kg:entity:create',
        'kg:entity:get',
        'kg:entity:update',
        'kg:entity:delete',
        'kg:entity:search',
      ];

      channels.forEach((channel) => {
        const config = registeredHandlers.get(channel);
        expect(config.schema).toBeDefined();
        expect(config.schema).toHaveProperty('parse');
      });
    });

    it('should use schemas for validation (integration with factory)', () => {
      // This test verifies that schemas are provided
      // Actual validation is tested in the factory tests
      const createConfig = registeredHandlers.get('kg:entity:create');
      expect(createConfig.schema).toBeDefined();

      const getConfig = registeredHandlers.get('kg:entity:get');
      expect(getConfig.schema).toBeDefined();
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have strictest limits for delete operations', () => {
      const deleteConfig = registeredHandlers.get('kg:entity:delete');
      const createConfig = registeredHandlers.get('kg:entity:create');
      const getConfig = registeredHandlers.get('kg:entity:get');

      expect(deleteConfig.rateLimit.maxRequests).toBeLessThan(
        createConfig.rateLimit.maxRequests
      );
      expect(deleteConfig.rateLimit.maxRequests).toBeLessThan(
        getConfig.rateLimit.maxRequests
      );
    });

    it('should have highest limits for read operations', () => {
      const getConfig = registeredHandlers.get('kg:entity:get');
      const searchConfig = registeredHandlers.get('kg:entity:search');
      const createConfig = registeredHandlers.get('kg:entity:create');

      expect(getConfig.rateLimit.maxRequests).toBeGreaterThan(
        createConfig.rateLimit.maxRequests
      );
      expect(searchConfig.rateLimit.maxRequests).toBeGreaterThan(
        createConfig.rateLimit.maxRequests
      );
    });

    it('should use consistent time windows', () => {
      const configs = Array.from(registeredHandlers.values());
      const windows = configs.map((c) => c.rateLimit.windowMs);

      // All should use 60 second windows
      expect(windows.every((w) => w === 60000)).toBe(true);
    });
  });
});
