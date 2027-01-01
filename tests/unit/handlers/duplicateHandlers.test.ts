/**
 * Duplicate IPC Handlers Unit Tests
 * Tests for duplicate detection and management IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerDuplicateHandlers } from '../../../src/electron/handlers/migrated/duplicateHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import { CreateManualGroupRequestSchema as SrcCreateManualGroupRequestSchema } from '../../../src/contracts/dedup/duplicate-detection.contract';
// serviceManager's Services (db: IDatabaseAccess + full facade interfaces incl.
// review.createManualGroup and detect.runHistoricalSweep), not the narrow
// aggregate `types/services` Services — matching what registerHandlers.ts
// passes. The handler test kit (makeMockFactory/expectRegisteredChannels) is
// dev's shared harness.
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('Duplicate IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;
  let mockPreparedStatement: { run: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    // Create a mock factory that stores handlers
    ({ factory, registeredHandlers } = makeMockFactory());

    // Story 52.6 — FieldPinRepository.pin/unpin call `db.prepare(sql).run(...)`
    // synchronously; a minimal prepare/run stub is enough for the handler
    // (real repository logic runs, only the SQL execution is faked).
    mockPreparedStatement = { run: vi.fn() };

    // Create mock services
    mockServices = {
      duplicatesFacade: {
        review: {
          detectDuplicates: vi.fn(),
          getDuplicateGroups: vi.fn(),
          getGroupDetails: vi.fn(),
          getBatchQueue: vi.fn(),
          markAsReviewed: vi.fn(),
          dismissGroup: vi.fn(),
          createManualGroup: vi.fn(),
        },
        detect: {
          runHistoricalSweep: vi.fn(),
        },
      },
      kgEntityService: {
        getEntity: vi.fn(),
      },
      db: {
        prepare: vi.fn().mockReturnValue(mockPreparedStatement),
      },
    } as any;

    // Register handlers
    registerDuplicateHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      // Story 4.1's run-scan / check-single / get-suggestions handlers
      // were removed (preload never exposed them; underlying service is
      // still consumed in-process by ContactCreationWorkflow + MCP).
      // Story 52.6 added duplicate:pin-field / duplicate:unpin-field;
      // Story 52.7 review added duplicate:run-historical-sweep.
      expectRegisteredChannels(factory, [
        'duplicate:find-all',
        'duplicate:find-for-entity',
        'duplicate:get-groups',
        'duplicate:get-group',
        'duplicate:create-manual-group',
        'duplicate:create-batch',
        'duplicate:get-batch-queue',
        'duplicate:mark-reviewed',
        'duplicate:dismiss',
        'duplicate:pin-field',
        'duplicate:unpin-field',
        'duplicate:run-historical-sweep',
        'duplicate:cancel-scan',
      ]);
    });
  });

  describe('duplicate:find-all Handler', () => {
    it('should find all duplicates with default options', async () => {
      const mockResult = {
        success: true,
        data: {
          duplicate_groups: [
            { id: 'group-1', confidence_score: 0.95 },
            { id: 'group-2', confidence_score: 0.88 },
          ],
          total_groups: 2,
          total_entities_affected: 6,
          detection_time_ms: 150,
        },
      };

      mockServices.duplicatesFacade!.review.detectDuplicates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:find-all');
      const result = await handler.handler({});

      expect(result).toEqual(mockResult);
      expect(
        mockServices.duplicatesFacade!.review.detectDuplicates
      ).toHaveBeenCalledWith({
        entity_type: 'Contact',
        // No literal default — an omitted threshold flows through as undefined
        // so DeduplicationConfig is the single source of truth (Story 52.4
        // review; was a divergent 0.85 forced here).
        threshold: undefined,
        // Hardcoded by the handler — DuplicateReviewService runs the
        // rules-based pipeline regardless. detection_method was removed
        // from the IPC schema (vector lives on duplicate:run-scan).
        detection_method: 'fuzzy',
        create_groups: true,
        signal: expect.any(AbortSignal),
      });
    });

    it('should find all duplicates with custom options', async () => {
      const mockResult = {
        success: true,
        data: {
          duplicate_groups: [],
          total_groups: 0,
          total_entities_affected: 0,
          detection_time_ms: 50,
        },
      };

      mockServices.duplicatesFacade!.review.detectDuplicates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:find-all');
      const result = await handler.handler({
        entity_type: 'Company',
        options: {
          threshold: 0.9,
          create_groups: false,
        },
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.duplicatesFacade!.review.detectDuplicates
      ).toHaveBeenCalledWith({
        entity_type: 'Company',
        threshold: 0.9,
        // detection_method always 'fuzzy' — see default-options test above.
        detection_method: 'fuzzy',
        create_groups: false,
        signal: expect.any(AbortSignal),
      });
    });

    // Removed: 'should convert manual detection method to vector'
    // The detection_method option was dropped from the IPC schema; the
    // handler now hardcodes 'fuzzy'. The 'manual' → 'vector' conversion
    // it tested no longer has a code path.

    it('should return error when service not available', async () => {
      const servicesWithoutDuplicate = {} as Services;
      registerDuplicateHandlers(factory, servicesWithoutDuplicate);

      const handler = registeredHandlers.get('duplicate:find-all');
      const result = await handler.handler({});

      expect(result).toEqual({
        success: false,
        error: 'Duplicate review service not available',
      });
    });

    it('should handle service errors', async () => {
      mockServices.duplicatesFacade!.review.detectDuplicates = vi
        .fn()
        .mockRejectedValue(new Error('Detection failed'));

      const handler = registeredHandlers.get('duplicate:find-all');
      const result = await handler.handler({});

      expect(result).toEqual({
        success: false,
        error: 'Detection failed',
      });
    });

    it('waits for a superseded scan to finish persisting before starting the replacement', async () => {
      let resolveFirst!: (value: unknown) => void;
      const firstResult = {
        success: true,
        data: {
          duplicate_groups: [{ id: 'stale-group' }],
          total_groups: 1,
          total_entities_affected: 2,
          detection_time_ms: 20,
        },
      };
      const freshResult = {
        success: true,
        data: {
          duplicate_groups: [{ id: 'fresh-group' }],
          total_groups: 1,
          total_entities_affected: 2,
          detection_time_ms: 10,
        },
      };
      const detectDuplicates =
        mockServices.duplicatesFacade!.review.detectDuplicates;
      detectDuplicates
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            })
        )
        .mockResolvedValueOnce(freshResult);
      const handler = registeredHandlers.get('duplicate:find-all');

      const first = handler.handler({ options: { threshold: 0.7 } });
      await vi.waitFor(() => expect(detectDuplicates).toHaveBeenCalledTimes(1));
      const firstSignal = detectDuplicates.mock.calls[0][0].signal;

      const second = handler.handler({ options: { threshold: 0.8 } });
      await vi.waitFor(() => expect(firstSignal.aborted).toBe(true));
      expect(detectDuplicates).toHaveBeenCalledTimes(1);

      resolveFirst(firstResult);
      await expect(first).resolves.toEqual(firstResult);
      await vi.waitFor(() => expect(detectDuplicates).toHaveBeenCalledTimes(2));
      await expect(second).resolves.toEqual(freshResult);
    });
  });

  describe('duplicate:find-for-entity Handler', () => {
    // DW-1318: the handler answers from the review service's per-entity
    // lookup (spec 002 response shape), not from created groups.
    it('answers with the contacts detection pairs with the entity', async () => {
      const matches = {
        has_duplicates: true,
        potential_duplicates: [
          {
            entity: { id: 'entity-456', type: 'Contact' },
            confidence_score: 0.97,
            field_scores: { email: 1 },
          },
        ],
      };
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'entity-123', type: 'Contact' },
      });
      const findDuplicatesForEntity = vi
        .fn()
        .mockResolvedValue({ success: true, data: matches });
      mockServices.duplicatesFacade!.review.findDuplicatesForEntity =
        findDuplicatesForEntity;

      const handler = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handler.handler({
        entity_id: 'entity-123',
        options: { threshold: 0.8, max_results: 3 },
      });

      expect(result).toEqual({ success: true, data: matches });
      expect(findDuplicatesForEntity).toHaveBeenCalledWith({
        entity_id: 'entity-123',
        entity_type: 'Contact',
        threshold: 0.8,
        max_results: 3,
      });
    });

    it('passes a failed lookup through', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'entity-123', type: 'Company' },
      });
      mockServices.duplicatesFacade!.review.findDuplicatesForEntity = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'pipeline failed' });

      const handler = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handler.handler({ entity_id: 'entity-123' });

      expect(result).toMatchObject({
        success: false,
        error: 'pipeline failed',
      });
    });

    it('should return error for non-existent entity', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });

      const handler = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handler.handler({ entity_id: 'non-existent' });

      expect(result).toEqual({
        success: false,
        error: 'Entity not found: non-existent',
      });
    });

    it('should return error for unsupported entity type', async () => {
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'entity-123', type: 'Note' },
      });

      const handler = registeredHandlers.get('duplicate:find-for-entity');
      const result = await handler.handler({ entity_id: 'entity-123' });

      expect(result).toEqual({
        success: false,
        error: 'Entity type Note not supported for duplicate detection',
      });
    });
  });

  describe('duplicate:get-groups Handler', () => {
    it('should get duplicate groups with filters', async () => {
      const mockResult = {
        success: true,
        data: {
          groups: [
            { id: 'group-1', status: 'pending' },
            { id: 'group-2', status: 'pending' },
          ],
          total_count: 2,
          has_more: false,
        },
      };

      mockServices.duplicatesFacade!.review.getDuplicateGroups = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:get-groups');
      const result = await handler.handler({
        filters: { status: 'pending' },
        pagination: { limit: 10, offset: 0 },
        include_members: true,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.duplicatesFacade!.review.getDuplicateGroups
      ).toHaveBeenCalledWith(
        { status: 'pending' },
        { includeMembers: true, limit: 10, offset: 0 }
      );
    });

    it('should use default pagination values', async () => {
      const mockResult = {
        success: true,
        data: { groups: [], total_count: 0, has_more: false },
      };

      mockServices.duplicatesFacade!.review.getDuplicateGroups = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:get-groups');
      await handler.handler({});

      expect(
        mockServices.duplicatesFacade!.review.getDuplicateGroups
      ).toHaveBeenCalledWith(undefined, {
        includeMembers: true,
        limit: 50,
        offset: 0,
      });
    });
  });

  describe('duplicate:get-group Handler', () => {
    it('should get single group details', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'group-123',
          status: 'pending',
          members: [
            { entity_id: 'e1', confidence: 0.95 },
            { entity_id: 'e2', confidence: 0.92 },
          ],
        },
      };

      mockServices.duplicatesFacade!.review.getGroupDetails = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:get-group');
      const result = await handler.handler({ group_id: 'group-123' });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.duplicatesFacade!.review.getGroupDetails
      ).toHaveBeenCalledWith('group-123');
    });
  });

  describe('duplicate:create-manual-group Handler', () => {
    it('should create a manual group from selected entities', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'group-manual-1',
          entity_type: 'Contact',
          confidence_score: 1.0,
          detection_method: 'manual',
          status: 'pending',
          members: [
            { entity_id: 'e1', is_representative: true },
            { entity_id: 'e2', is_representative: false },
          ],
        },
      };

      mockServices.duplicatesFacade!.review.createManualGroup = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:create-manual-group');
      const result = await handler.handler({
        entity_ids: ['e1', 'e2'],
        entity_type: 'Contact',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.duplicatesFacade!.review.createManualGroup
      ).toHaveBeenCalledWith(['e1', 'e2'], 'Contact');
    });

    it('should propagate service errors', async () => {
      mockServices.duplicatesFacade!.review.createManualGroup = vi
        .fn()
        .mockRejectedValue(new Error('Entity not found: e2'));

      const handler = registeredHandlers.get('duplicate:create-manual-group');
      const result = await handler.handler({
        entity_ids: ['e1', 'e2'],
        entity_type: 'Contact',
      });

      expect(result).toEqual({
        success: false,
        error: 'Entity not found: e2',
      });
    });

    // Spec 002 FR-034: at least 2 records, no maximum. The handler validates
    // with the specs/002 contract; src/contracts/dedup re-exports it.
    it.each([
      [
        'the schema the handler is registered with',
        () => registeredHandlers.get('duplicate:create-manual-group').schema,
      ],
      ['the src/contracts export', () => SrcCreateManualGroupRequestSchema],
    ])('%s accepts more than 10 ids and still needs 2', (_name, getSchema) => {
      const accepts = (count: number) =>
        getSchema().safeParse({
          entity_ids: Array.from({ length: count }, (_, i) => `e${i}`),
          entity_type: 'Contact',
        }).success;

      expect(accepts(1)).toBe(false);
      expect(accepts(2)).toBe(true);
      expect(accepts(11)).toBe(true);
      expect(accepts(50)).toBe(true);
    });
  });

  describe('duplicate:create-batch Handler', () => {
    it('should return not supported error', async () => {
      const handler = registeredHandlers.get('duplicate:create-batch');
      const result = await handler.handler({
        group_ids: ['group-1', 'group-2'],
        batch_name: 'Test Batch',
      });

      expect(result).toEqual({
        success: false,
        error:
          'Creating batches from existing groups not supported - use duplicate detection to create batch sessions automatically',
      });
    });
  });

  describe('duplicate:get-batch-queue Handler', () => {
    it('should get batch queue sorted by confidence', async () => {
      const mockResult = {
        success: true,
        data: [
          { id: 'g1', confidence_score: 0.85, created_at: '2024-01-01' },
          { id: 'g2', confidence_score: 0.95, created_at: '2024-01-02' },
          { id: 'g3', confidence_score: 0.9, created_at: '2024-01-03' },
        ],
      };

      mockServices.duplicatesFacade!.review.getBatchQueue = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:get-batch-queue');
      const result = await handler.handler({
        batch_id: 'batch-123',
        order_by: 'confidence',
        direction: 'desc',
      });

      expect(result.success).toBe(true);
      expect(result.data[0].confidence_score).toBe(0.95);
      expect(result.data[1].confidence_score).toBe(0.9);
      expect(result.data[2].confidence_score).toBe(0.85);
    });

    it('should get batch queue sorted by created_at ascending', async () => {
      const mockResult = {
        success: true,
        data: [
          { id: 'g1', confidence_score: 0.85, created_at: '2024-01-03' },
          { id: 'g2', confidence_score: 0.95, created_at: '2024-01-01' },
          { id: 'g3', confidence_score: 0.9, created_at: '2024-01-02' },
        ],
      };

      mockServices.duplicatesFacade!.review.getBatchQueue = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:get-batch-queue');
      const result = await handler.handler({
        batch_id: 'batch-123',
        order_by: 'created_at',
        direction: 'asc',
      });

      expect(result.success).toBe(true);
      expect(result.data[0].created_at).toBe('2024-01-01');
    });
  });

  describe('duplicate:mark-reviewed Handler', () => {
    it('should mark group as reviewed with merge decision', async () => {
      const mockResult = {
        success: true,
        data: { id: 'group-123', status: 'reviewed', decision: 'merge' },
      };

      mockServices.duplicatesFacade!.review.markAsReviewed = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:mark-reviewed');
      const result = await handler.handler(
        {
          group_id: 'group-123',
          decision: 'merge',
          notes: 'Confirmed duplicates',
        },
        null,
        { userId: 'user-123' }
      );

      expect(result).toEqual(mockResult);
      expect(
        mockServices.duplicatesFacade!.review.markAsReviewed
      ).toHaveBeenCalledWith(
        'group-123',
        'merge',
        'user-123',
        'Confirmed duplicates'
      );
    });

    it('should use system as default user', async () => {
      const mockResult = { success: true, data: {} };

      mockServices.duplicatesFacade!.review.markAsReviewed = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:mark-reviewed');
      await handler.handler(
        { group_id: 'group-123', decision: 'not_duplicate' },
        null,
        {}
      );

      expect(
        mockServices.duplicatesFacade!.review.markAsReviewed
      ).toHaveBeenCalledWith('group-123', 'not_duplicate', 'system', undefined);
    });
  });

  describe('duplicate:dismiss Handler', () => {
    it('should dismiss duplicate group', async () => {
      const mockResult = {
        success: true,
        data: { id: 'group-123', status: 'dismissed' },
      };

      mockServices.duplicatesFacade!.review.dismissGroup = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:dismiss');
      const result = await handler.handler(
        {
          group_id: 'group-123',
          reason: 'False positive',
        },
        null,
        { userId: 'user-123' }
      );

      expect(result).toEqual(mockResult);
      expect(
        mockServices.duplicatesFacade!.review.dismissGroup
      ).toHaveBeenCalledWith('group-123', 'user-123', 'False positive');
    });

    it('should handle dismissal errors', async () => {
      mockServices.duplicatesFacade!.review.dismissGroup = vi
        .fn()
        .mockRejectedValue(new Error('Dismissal failed'));

      const handler = registeredHandlers.get('duplicate:dismiss');
      const result = await handler.handler({ group_id: 'group-123' }, null, {
        userId: 'user-123',
      });

      expect(result).toEqual({
        success: false,
        error: 'Dismissal failed',
      });
    });
  });

  describe('duplicate:run-historical-sweep Handler', () => {
    it('delegates to detect.runHistoricalSweep and returns its result', async () => {
      const mockResult = {
        success: true,
        data: {
          scanned: 10,
          queued: 2,
          autoMerged: 1,
          skippedKeepSeparate: 0,
          truncatedCandidates: 0,
        },
      };
      mockServices.duplicatesFacade!.detect.runHistoricalSweep = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('duplicate:run-historical-sweep');
      const result = await handler.handler({}, null, { userId: 'user-123' });

      expect(result).toEqual(mockResult);
      // No auto_merge passed → key omitted (service default applies); only
      // the PERF-02 cancel signal rides along.
      const options =
        mockServices.duplicatesFacade!.detect.runHistoricalSweep.mock
          .calls[0][0];
      expect(options).not.toHaveProperty('autoMerge');
      expect(options.signal).toBeInstanceOf(AbortSignal);
    });

    it('forwards auto_merge=false as { autoMerge: false }', async () => {
      mockServices.duplicatesFacade!.detect.runHistoricalSweep = vi
        .fn()
        .mockResolvedValue({ success: true });

      const handler = registeredHandlers.get('duplicate:run-historical-sweep');
      await handler.handler({ auto_merge: false }, null, { userId: 'u' });

      expect(
        mockServices.duplicatesFacade!.detect.runHistoricalSweep
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          autoMerge: false,
          signal: expect.any(AbortSignal),
        })
      );
    });

    it('cancel-scan aborts an in-flight historical sweep (PERF-02)', async () => {
      let resolveSweep: ((value: unknown) => void) | undefined;
      mockServices.duplicatesFacade!.detect.runHistoricalSweep = vi
        .fn()
        .mockImplementation(
          () =>
            new Promise((resolve) => {
              resolveSweep = resolve;
            })
        );

      const sweep = registeredHandlers.get('duplicate:run-historical-sweep');
      const sweepPromise = sweep.handler({}, null, { userId: 'u' });
      await vi.waitFor(() =>
        expect(
          mockServices.duplicatesFacade!.detect.runHistoricalSweep
        ).toHaveBeenCalledTimes(1)
      );

      const cancel = registeredHandlers.get('duplicate:cancel-scan');
      const cancelResult = await cancel.handler({});
      expect(cancelResult).toEqual({
        success: true,
        data: { cancelled: true },
      });

      const options =
        mockServices.duplicatesFacade!.detect.runHistoricalSweep.mock
          .calls[0][0];
      expect(options.signal.aborted).toBe(true);

      resolveSweep?.({
        success: true,
        data: {
          scanned: 500,
          queued: 3,
          autoMerged: 1,
          skippedKeepSeparate: 0,
          truncatedCandidates: 0,
          cancelled: true,
        },
      });
      const sweepResult = await sweepPromise;
      expect(sweepResult.data.cancelled).toBe(true);

      // Once the sweep settles, there is nothing left to cancel.
      const idle = await cancel.handler({});
      expect(idle).toEqual({ success: true, data: { cancelled: false } });
    });
  });

  describe('duplicate:pin-field Handler', () => {
    it('should pin a field via FieldPinRepository', async () => {
      const handler = registeredHandlers.get('duplicate:pin-field');
      const result = await handler.handler({
        entity_id: 'entity-123',
        field: 'company',
        value: 'Acme Corp',
      });

      expect(result).toEqual({ success: true });
      expect(mockServices.db!.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_field_pins')
      );
      expect(mockPreparedStatement.run).toHaveBeenCalledWith(
        'entity-123',
        'company',
        JSON.stringify('Acme Corp'),
        expect.any(Number)
      );
    });

    it('should return SERVICE_UNAVAILABLE when db is not ready', async () => {
      const servicesWithoutDb = { ...mockServices, db: null } as any;
      registerDuplicateHandlers(factory, servicesWithoutDb);

      const handler = registeredHandlers.get('duplicate:pin-field');
      const result = await handler.handler({
        entity_id: 'entity-123',
        field: 'company',
        value: 'Acme Corp',
      });

      expect(result).toEqual({
        success: false,
        error: 'Database not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should return a ServiceResult error when the repository throws', async () => {
      mockPreparedStatement.run.mockImplementation(() => {
        throw new Error('DB write failed');
      });

      const handler = registeredHandlers.get('duplicate:pin-field');
      const result = await handler.handler({
        entity_id: 'entity-123',
        field: 'company',
        value: 'Acme Corp',
      });

      expect(result).toEqual({
        success: false,
        error: 'DB write failed',
      });
    });
  });

  describe('duplicate:unpin-field Handler', () => {
    it('should unpin a field via FieldPinRepository', async () => {
      const handler = registeredHandlers.get('duplicate:unpin-field');
      const result = await handler.handler({
        entity_id: 'entity-123',
        field: 'company',
      });

      expect(result).toEqual({ success: true });
      expect(mockServices.db!.prepare).toHaveBeenCalledWith(
        expect.stringContaining('DELETE FROM contact_field_pins')
      );
      expect(mockPreparedStatement.run).toHaveBeenCalledWith(
        'entity-123',
        'company'
      );
    });

    it('should return SERVICE_UNAVAILABLE when db is not ready', async () => {
      const servicesWithoutDb = { ...mockServices, db: null } as any;
      registerDuplicateHandlers(factory, servicesWithoutDb);

      const handler = registeredHandlers.get('duplicate:unpin-field');
      const result = await handler.handler({
        entity_id: 'entity-123',
        field: 'company',
      });

      expect(result).toEqual({
        success: false,
        error: 'Database not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should return a ServiceResult error when the repository throws', async () => {
      mockPreparedStatement.run.mockImplementation(() => {
        throw new Error('DB write failed');
      });

      const handler = registeredHandlers.get('duplicate:unpin-field');
      const result = await handler.handler({
        entity_id: 'entity-123',
        field: 'company',
      });

      expect(result).toEqual({
        success: false,
        error: 'DB write failed',
      });
    });
  });

  describe('duplicate:cancel-scan Handler (PERF-02)', () => {
    it('returns cancelled:false when no find-all is in flight', async () => {
      const handler = registeredHandlers.get('duplicate:cancel-scan');
      expect(handler).toBeDefined();
      const result = await handler.handler({});
      expect(result).toEqual({
        success: true,
        data: { cancelled: false },
      });
    });

    it('aborts an in-flight find-all and returns cancelled:true', async () => {
      let resolveDetect: ((value: unknown) => void) | undefined;
      mockServices.duplicatesFacade!.review.detectDuplicates = vi
        .fn()
        .mockImplementation(
          () =>
            new Promise((resolve) => {
              resolveDetect = resolve;
            })
        );

      const findAll = registeredHandlers.get('duplicate:find-all');
      const findAllPromise = findAll.handler({});

      // Let the handler register the AbortController
      await vi.waitFor(() =>
        expect(
          mockServices.duplicatesFacade!.review.detectDuplicates
        ).toHaveBeenCalledTimes(1)
      );

      const cancel = registeredHandlers.get('duplicate:cancel-scan');
      const cancelResult = await cancel.handler({});
      expect(cancelResult).toEqual({
        success: true,
        data: { cancelled: true },
      });

      const detectCall =
        mockServices.duplicatesFacade!.review.detectDuplicates.mock.calls[0][0];
      expect(detectCall.signal.aborted).toBe(true);

      resolveDetect?.({
        success: false,
        error: 'Deduplication cancelled',
        code: 'CANCELLED',
      });
      const findAllResult = await findAllPromise;
      expect(findAllResult.code).toBe('CANCELLED');
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have lower rate limits for expensive operations', () => {
      const findAllHandler = registeredHandlers.get('duplicate:find-all');
      expect(findAllHandler.rateLimit.maxRequests).toBe(20);

      const createBatchHandler = registeredHandlers.get(
        'duplicate:create-batch'
      );
      expect(createBatchHandler.rateLimit.maxRequests).toBe(10);
    });

    it('should have higher rate limits for read operations', () => {
      const getGroupsHandler = registeredHandlers.get('duplicate:get-groups');
      const getGroupHandler = registeredHandlers.get('duplicate:get-group');
      const getBatchQueueHandler = registeredHandlers.get(
        'duplicate:get-batch-queue'
      );

      expect(getGroupsHandler.rateLimit.maxRequests).toBe(200);
      expect(getGroupHandler.rateLimit.maxRequests).toBe(200);
      expect(getBatchQueueHandler.rateLimit.maxRequests).toBe(200);
    });

    it('should have moderate rate limits for review operations', () => {
      const markReviewedHandler = registeredHandlers.get(
        'duplicate:mark-reviewed'
      );
      const dismissHandler = registeredHandlers.get('duplicate:dismiss');

      expect(markReviewedHandler.rateLimit.maxRequests).toBe(100);
      expect(dismissHandler.rateLimit.maxRequests).toBe(100);
    });
  });
});
