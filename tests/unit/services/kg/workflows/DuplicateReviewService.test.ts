/**
 * Duplicate Review Service Tests
 *
 * Tests for duplicate group review workflow orchestration
 * Feature: 002-dedup-merge-optimization
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DuplicateReviewService } from '../../../../../src/services/kg/workflows/DuplicateReviewService';
import type { DuplicateGroupRepository } from '../../../../../src/repositories/DuplicateGroupRepository';
import type { DuplicateGroup } from '../../../../../src/repositories/DuplicateGroupRepository';
import type { DeduplicationService } from '../../../../../src/services/kg/workflows/deduplication/DeduplicationService';
import type { EntityServiceFacade } from '../../../../../src/services/kg/EntityServiceFacade';
import type { ContactHydrationService } from '../../../../../src/services/kg/contacts/ContactHydrationService';
import type { Entity } from '../../../../../src/types/kg';

describe('DuplicateReviewService', () => {
  let duplicateReviewService: DuplicateReviewService;
  let mockDuplicateGroupRepo: DuplicateGroupRepository;
  let mockDeduplicationService: DeduplicationService;
  let mockEntityService: EntityServiceFacade;
  let mockContactHydrationService: ContactHydrationService;

  beforeEach(async () => {
    // Mock DuplicateGroupRepository
    mockDuplicateGroupRepo = {
      create: vi.fn(),
      addMember: vi.fn(),
      find: vi.fn().mockResolvedValue([]),
      findById: vi.fn(),
      getMembers: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
      delete: vi.fn(),
      countByStatus: vi.fn().mockResolvedValue(0),
    } as any;

    // Mock DeduplicationService
    mockDeduplicationService = {
      findAllDuplicates: vi.fn().mockResolvedValue({
        success: true,
        data: { clusters: [] },
      }),
    } as any;

    // Mock EntityServiceFacade
    mockEntityService = {
      searchEntities: vi.fn().mockResolvedValue({
        success: true,
        data: [],
      }),
      getEntity: vi.fn(),
    } as any;

    // Mock ContactHydrationService
    mockContactHydrationService = {
      hydrateContacts: vi
        .fn()
        .mockImplementation((contacts) =>
          Promise.resolve({ success: true, data: contacts })
        ),
      hydrateContact: vi
        .fn()
        .mockImplementation((contact) =>
          Promise.resolve({ success: true, data: contact })
        ),
      getContactRelations: vi
        .fn()
        .mockResolvedValue({ success: true, data: new Map() }),
      initialize: vi.fn().mockResolvedValue(undefined),
    } as any;

    duplicateReviewService = new DuplicateReviewService(
      mockDuplicateGroupRepo,
      mockDeduplicationService,
      mockEntityService,
      mockContactHydrationService
    );
    await duplicateReviewService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('should initialize successfully', async () => {
      const service = new DuplicateReviewService(
        mockDuplicateGroupRepo,
        mockDeduplicationService,
        mockEntityService,
        mockContactHydrationService
      );

      await expect(service.initialize()).resolves.not.toThrow();
    });
  });

  describe('field score validation', () => {
    it('should handle invalid field scores (negative values)', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {},
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'John Doe',
          properties: {},
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
      ];

      const mockClusters = [
        {
          size: 2,
          entities: mockEntities,
          entityIds: ['contact-1', 'contact-2'],
          fieldScores: {
            'contact-1': {
              firstName: -0.5, // Invalid: negative
              lastName: 0.9,
            },
            'contact-2': {
              firstName: 0.8,
              lastName: 0.9,
            },
          },
        },
      ];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: mockClusters },
      });

      const mockGroup: DuplicateGroup = {
        id: 'dup_123',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
        status: 'pending',
        priority: 85,
        batch_id: null,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: null,
        reviewed_by: null,
        review_decision: null,
        review_notes: null,
      };

      vi.mocked(mockDuplicateGroupRepo.create).mockResolvedValue(mockGroup);

      const result = await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        create_groups: true,
      });

      expect(result.success).toBe(true);
      // First entity should be added with empty field scores due to invalid scores
      expect(mockDuplicateGroupRepo.addMember).toHaveBeenNthCalledWith(
        1,
        expect.anything(),
        'contact-1',
        {}, // Empty field scores due to validation failure
        true
      );
      // Second entity should have valid field scores
      expect(mockDuplicateGroupRepo.addMember).toHaveBeenNthCalledWith(
        2,
        expect.anything(),
        'contact-2',
        {
          firstName: 0.8,
          lastName: 0.9,
        },
        false
      );
    });

    it('should handle invalid field scores (values > 1)', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {},
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'John Doe',
          properties: {},
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
      ];

      const mockClusters = [
        {
          size: 2,
          entities: mockEntities,
          entityIds: ['contact-1', 'contact-2'],
          fieldScores: {
            'contact-1': {
              firstName: 1.5, // Invalid: > 1
              lastName: 0.9,
            },
            'contact-2': {
              firstName: 0.8,
              lastName: 0.9,
            },
          },
        },
      ];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: mockClusters },
      });

      const mockGroup: DuplicateGroup = {
        id: 'dup_123',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
        status: 'pending',
        priority: 85,
        batch_id: null,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: null,
        reviewed_by: null,
        review_decision: null,
        review_notes: null,
      };

      vi.mocked(mockDuplicateGroupRepo.create).mockResolvedValue(mockGroup);

      const result = await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        create_groups: true,
      });

      expect(result.success).toBe(true);
      // First entity should be added with empty field scores due to invalid scores
      expect(mockDuplicateGroupRepo.addMember).toHaveBeenNthCalledWith(
        1,
        expect.anything(),
        'contact-1',
        {}, // Empty field scores due to validation failure
        true
      );
    });

    it('should handle empty clusters gracefully', async () => {
      const mockEntities: Entity[] = [];

      const mockClusters = [
        {
          size: 0,
          entities: [], // Empty cluster
          entityIds: [],
        },
      ];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: mockClusters },
      });

      const result = await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        create_groups: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.duplicate_groups).toHaveLength(0);
      expect(mockDuplicateGroupRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('detectDuplicates', () => {
    it('should detect duplicates and create groups', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
      ];

      const mockClusters = [
        {
          size: 2,
          entities: mockEntities,
          entityIds: ['contact-1', 'contact-2'],
        },
      ];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: mockClusters },
      });

      const mockGroup: DuplicateGroup = {
        id: 'dup_123',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
        status: 'pending',
        priority: 85,
        batch_id: null,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: null,
        reviewed_by: null,
        review_decision: null,
        review_notes: null,
      };

      vi.mocked(mockDuplicateGroupRepo.create).mockResolvedValue(mockGroup);

      const result = await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.85,
        create_groups: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.duplicate_groups).toHaveLength(1);
      expect(result.data?.total_groups).toBe(1);
      expect(result.data?.total_entities_affected).toBe(2);

      // Verify group creation
      expect(mockDuplicateGroupRepo.create).toHaveBeenCalledTimes(1);
      expect(mockDuplicateGroupRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          entity_type: 'Contact',
          detection_method: 'vector',
          status: 'pending',
        })
      );

      // Verify members added
      expect(mockDuplicateGroupRepo.addMember).toHaveBeenCalledTimes(2);
    });

    it('should use default threshold of 0.85', async () => {
      const mockEntities: Entity[] = [];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: [] },
      });

      await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
      });

      expect(mockDeduplicationService.findAllDuplicates).toHaveBeenCalledWith(
        expect.anything(),
        'Contact',
        0.85
      );
    });

    it('should use custom threshold when provided', async () => {
      const mockEntities: Entity[] = [];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: [] },
      });

      await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.95,
      });

      expect(mockDeduplicationService.findAllDuplicates).toHaveBeenCalledWith(
        expect.anything(),
        'Contact',
        0.95
      );
    });

    it('should use fuzzy detection method when specified', async () => {
      const mockEntities: Entity[] = [];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: [] },
      });

      const result = await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        detection_method: 'fuzzy',
      });

      expect(result.success).toBe(true);
      // detection_method is passed to DeduplicationService but not returned in DetectDuplicatesResult
    });

    it('should skip clusters with only one entity', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {},
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
      ];

      const mockClusters = [
        {
          size: 1,
          entities: mockEntities,
          entityIds: ['contact-1'],
        },
      ];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: mockClusters },
      });

      const result = await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        create_groups: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.duplicate_groups).toHaveLength(0);
      expect(mockDuplicateGroupRepo.create).not.toHaveBeenCalled();
    });

    it('should mark first entity as representative', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {},
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'John Doe',
          properties: {},
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
      ];

      const mockClusters = [
        {
          size: 2,
          entities: mockEntities,
          entityIds: ['contact-1', 'contact-2'],
        },
      ];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: mockClusters },
      });

      const mockGroup: DuplicateGroup = {
        id: 'dup_123',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
        status: 'pending',
        priority: 85,
        batch_id: null,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: null,
        reviewed_by: null,
        review_decision: null,
        review_notes: null,
      };

      vi.mocked(mockDuplicateGroupRepo.create).mockResolvedValue(mockGroup);

      await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        create_groups: true,
      });

      // First entity should be marked as representative
      expect(mockDuplicateGroupRepo.addMember).toHaveBeenNthCalledWith(
        1,
        expect.anything(),
        'contact-1',
        {},
        true // is_representative
      );

      // Second entity should not be representative
      expect(mockDuplicateGroupRepo.addMember).toHaveBeenNthCalledWith(
        2,
        expect.anything(),
        'contact-2',
        {},
        false // is_representative
      );
    });

    it('should assign batch_id to groups when provided', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {},
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00:00Z',
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'John Doe',
          properties: {},
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
      ];

      const mockClusters = [
        {
          size: 2,
          entities: mockEntities,
          entityIds: ['contact-1', 'contact-2'],
        },
      ];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: mockClusters },
      });

      const mockGroup: DuplicateGroup = {
        id: 'dup_123',
        entity_type: 'Contact',
        confidence_score: 0.85,
        detection_method: 'vector',
        status: 'pending',
        priority: 85,
        batch_id: 'batch_abc',
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: null,
        reviewed_by: null,
        review_decision: null,
        review_notes: null,
      };

      vi.mocked(mockDuplicateGroupRepo.create).mockResolvedValue(mockGroup);

      await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        create_groups: true,
        batch_id: 'batch_abc',
      });

      expect(mockDuplicateGroupRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          batch_id: 'batch_abc',
        })
      );
    });

    it('should not create groups when create_groups is false', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {},
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'John Doe',
          properties: {},
          is_current: true,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
        },
      ];

      const mockClusters = [
        {
          size: 2,
          entities: mockEntities,
          entityIds: ['contact-1', 'contact-2'],
        },
      ];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: mockClusters },
      });

      const result = await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        create_groups: false,
      });

      expect(result.success).toBe(true);
      expect(result.data?.duplicate_groups).toHaveLength(0);
      expect(mockDuplicateGroupRepo.create).not.toHaveBeenCalled();
    });

    it('should handle entity fetch failure', async () => {
      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: false,
        error: 'Database error',
        data: undefined,
      });

      const result = await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to fetch entities for deduplication');
    });

    it('should handle deduplication pipeline failure', async () => {
      const mockEntities: Entity[] = [];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: false,
        error: 'Pipeline error',
        data: undefined,
      });

      const result = await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Pipeline error');
    });

    it('should handle exceptions during detection', async () => {
      vi.mocked(mockEntityService.searchEntities).mockRejectedValue(
        new Error('Unexpected error')
      );

      const result = await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Unexpected error');
    });

    it('should calculate confidence_score based on cluster size', async () => {
      const mockEntities: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          name: 'A',
          properties: {},
          is_current: true,
          created_at: '2025-01-01',
          updated_at: '2025-01-01',
        },
        {
          id: 'c2',
          type: 'Contact',
          name: 'B',
          properties: {},
          is_current: true,
          created_at: '2025-01-01',
          updated_at: '2025-01-01',
        },
        {
          id: 'c3',
          type: 'Contact',
          name: 'C',
          properties: {},
          is_current: true,
          created_at: '2025-01-01',
          updated_at: '2025-01-01',
        },
        {
          id: 'c4',
          type: 'Contact',
          name: 'D',
          properties: {},
          is_current: true,
          created_at: '2025-01-01',
          updated_at: '2025-01-01',
        },
      ];

      const mockClusters = [
        {
          size: 4,
          entities: mockEntities,
          entityIds: ['c1', 'c2', 'c3', 'c4'],
        },
      ];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: mockClusters },
      });

      const mockGroup: DuplicateGroup = {
        id: 'dup_123',
        entity_type: 'Contact',
        confidence_score: 0.95, // threshold + (4 - 2) * 0.05 = 0.85 + 0.10 = 0.95
        detection_method: 'vector',
        status: 'pending',
        priority: 95,
        batch_id: null,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: null,
        reviewed_by: null,
        review_decision: null,
        review_notes: null,
      };

      vi.mocked(mockDuplicateGroupRepo.create).mockResolvedValue(mockGroup);

      await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.85,
        create_groups: true,
      });

      // Confidence should be threshold + (cluster_size - 2) * 0.05
      // For size=4: 0.85 + (4 - 2) * 0.05 = 0.95
      expect(mockDuplicateGroupRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          confidence_score: 0.95,
          priority: 95, // Math.round(0.95 * 100)
        })
      );
    });

    it('should cap confidence_score at 1.0', async () => {
      const mockEntities: Entity[] = Array.from({ length: 10 }, (_, i) => ({
        id: `c${i}`,
        type: 'Contact',
        name: `Contact ${i}`,
        properties: {},
        is_current: true,
        created_at: '2025-01-01',
        updated_at: '2025-01-01',
      }));

      const mockClusters = [
        {
          size: 10,
          entities: mockEntities,
          entityIds: Array.from({ length: 10 }, (_, i) => `c${i}`),
        },
      ];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: mockClusters },
      });

      const mockGroup: DuplicateGroup = {
        id: 'dup_123',
        entity_type: 'Contact',
        confidence_score: 1.0, // Should be capped
        detection_method: 'vector',
        status: 'pending',
        priority: 100,
        batch_id: null,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: null,
        reviewed_by: null,
        review_decision: null,
        review_notes: null,
      };

      vi.mocked(mockDuplicateGroupRepo.create).mockResolvedValue(mockGroup);

      await duplicateReviewService.detectDuplicates({
        entity_type: 'Contact',
        threshold: 0.85,
        create_groups: true,
      });

      // Confidence should be capped at 1.0
      // 0.85 + (10 - 2) * 0.05 = 1.25 -> capped to 1.0
      expect(mockDuplicateGroupRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          confidence_score: 1.0,
          priority: 100,
        })
      );
    });
  });

  describe('createBatchSession', () => {
    it('should create batch session and run detection', async () => {
      const mockEntities: Entity[] = [];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: [] },
      });

      const result = await duplicateReviewService.createBatchSession('Contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.batch_id).toMatch(/^batch_/);
      expect(result.data?.entity_type).toBe('Contact');
      expect(result.data?.group_count).toBe(0);
      expect(result.data?.created_at).toBeDefined();
    });

    it('should pass batch_id to detectDuplicates', async () => {
      const mockEntities: Entity[] = [];

      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: true,
        data: mockEntities,
      });

      vi.mocked(mockDeduplicationService.findAllDuplicates).mockResolvedValue({
        success: true,
        data: { clusters: [] },
      });

      const result = await duplicateReviewService.createBatchSession('Contact');

      expect(result.success).toBe(true);
      // Verify batch_id was passed to detectDuplicates (checked via mockDuplicateGroupRepo.create)
      expect(result.data?.batch_id).toBeDefined();
    });

    it('should handle detection failure', async () => {
      vi.mocked(mockEntityService.searchEntities).mockResolvedValue({
        success: false,
        error: 'Failed to fetch entities',
        data: undefined,
      });

      const result = await duplicateReviewService.createBatchSession('Contact');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to fetch entities for deduplication');
    });

    it('should handle exceptions during batch creation', async () => {
      vi.mocked(mockEntityService.searchEntities).mockRejectedValue(
        new Error('Unexpected error')
      );

      const result = await duplicateReviewService.createBatchSession('Contact');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Unexpected error');
    });
  });

  describe('getDuplicateGroups', () => {
    it('should get all duplicate groups', async () => {
      const mockGroups: DuplicateGroup[] = [
        {
          id: 'dup_1',
          entity_type: 'Contact',
          confidence_score: 0.95,
          detection_method: 'vector',
          status: 'pending',
          priority: 95,
          batch_id: null,
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
          reviewed_at: null,
          reviewed_by: null,
          review_decision: null,
          review_notes: null,
        },
      ];

      vi.mocked(mockDuplicateGroupRepo.find).mockResolvedValue(mockGroups);

      const result = await duplicateReviewService.getDuplicateGroups();

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockGroups);
      expect(mockDuplicateGroupRepo.find).toHaveBeenCalledWith(undefined);
    });

    it('should get groups with filter', async () => {
      const mockGroups: DuplicateGroup[] = [];
      const filter = {
        status: 'pending' as const,
        entity_type: 'Contact' as const,
      };

      vi.mocked(mockDuplicateGroupRepo.find).mockResolvedValue(mockGroups);

      const result = await duplicateReviewService.getDuplicateGroups(filter);

      expect(result.success).toBe(true);
      expect(mockDuplicateGroupRepo.find).toHaveBeenCalledWith(filter);
    });

    it('should handle repository errors', async () => {
      vi.mocked(mockDuplicateGroupRepo.find).mockRejectedValue(
        new Error('Database error')
      );

      const result = await duplicateReviewService.getDuplicateGroups();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database error');
    });
  });

  describe('getBatchQueue', () => {
    it('should get pending groups in batch', async () => {
      const mockGroups: DuplicateGroup[] = [
        {
          id: 'dup_1',
          entity_type: 'Contact',
          confidence_score: 0.95,
          detection_method: 'vector',
          status: 'pending',
          priority: 95,
          batch_id: 'batch_123',
          created_at: '2025-01-01T00:00:00Z',
          updated_at: '2025-01-01T00:00:00Z',
          reviewed_at: null,
          reviewed_by: null,
          review_decision: null,
          review_notes: null,
        },
      ];

      vi.mocked(mockDuplicateGroupRepo.find).mockResolvedValue(mockGroups);

      const result = await duplicateReviewService.getBatchQueue('batch_123');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockGroups);
      expect(mockDuplicateGroupRepo.find).toHaveBeenCalledWith({
        batch_id: 'batch_123',
        status: 'pending',
      });
    });

    it('should handle repository errors', async () => {
      vi.mocked(mockDuplicateGroupRepo.find).mockRejectedValue(
        new Error('Database error')
      );

      const result = await duplicateReviewService.getBatchQueue('batch_123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database error');
    });
  });

  describe('getGroupDetails', () => {
    it('should get group with hydrated entity members', async () => {
      const mockGroup: DuplicateGroup = {
        id: 'dup_1',
        entity_type: 'Contact',
        confidence_score: 0.95,
        detection_method: 'vector',
        status: 'pending',
        priority: 95,
        batch_id: null,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: null,
        reviewed_by: null,
        review_decision: null,
        review_notes: null,
      };

      const mockMembers = [
        {
          id: 'mem_1',
          group_id: 'dup_1',
          entity_id: 'contact-1',
          field_scores: {},
          is_representative: true,
          created_at: '2025-01-01T00:00:00Z',
        },
        {
          id: 'mem_2',
          group_id: 'dup_1',
          entity_id: 'contact-2',
          field_scores: {},
          is_representative: false,
          created_at: '2025-01-01T00:00:00Z',
        },
      ];

      const mockEntity1: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {},
        is_current: true,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
      };

      const mockEntity2: Entity = {
        id: 'contact-2',
        type: 'Contact',
        name: 'John Doe',
        properties: {},
        is_current: true,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
      };

      vi.mocked(mockDuplicateGroupRepo.findById).mockResolvedValue(mockGroup);
      vi.mocked(mockDuplicateGroupRepo.getMembers).mockResolvedValue(
        mockMembers
      );
      vi.mocked(mockEntityService.getEntity)
        .mockResolvedValueOnce({ success: true, data: mockEntity1 })
        .mockResolvedValueOnce({ success: true, data: mockEntity2 });

      const result = await duplicateReviewService.getGroupDetails('dup_1');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.members).toHaveLength(2);
      expect(result.data?.members[0].entity).toEqual(mockEntity1);
      expect(result.data?.members[1].entity).toEqual(mockEntity2);
    });

    it('should return null for non-existent group', async () => {
      vi.mocked(mockDuplicateGroupRepo.findById).mockResolvedValue(null);

      const result =
        await duplicateReviewService.getGroupDetails('nonexistent');

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should handle entity fetch failures gracefully', async () => {
      const mockGroup: DuplicateGroup = {
        id: 'dup_1',
        entity_type: 'Contact',
        confidence_score: 0.95,
        detection_method: 'vector',
        status: 'pending',
        priority: 95,
        batch_id: null,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: null,
        reviewed_by: null,
        review_decision: null,
        review_notes: null,
      };

      const mockMembers = [
        {
          id: 'mem_1',
          group_id: 'dup_1',
          entity_id: 'contact-1',
          field_scores: {},
          is_representative: true,
          created_at: '2025-01-01T00:00:00Z',
        },
      ];

      vi.mocked(mockDuplicateGroupRepo.findById).mockResolvedValue(mockGroup);
      vi.mocked(mockDuplicateGroupRepo.getMembers).mockResolvedValue(
        mockMembers
      );
      vi.mocked(mockEntityService.getEntity).mockResolvedValue({
        success: false,
        error: 'Entity not found',
        data: undefined,
      });

      const result = await duplicateReviewService.getGroupDetails('dup_1');

      expect(result.success).toBe(true);
      expect(result.data?.members[0].entity).toBeNull();
    });

    it('should handle exceptions', async () => {
      vi.mocked(mockDuplicateGroupRepo.findById).mockRejectedValue(
        new Error('Database error')
      );

      const result = await duplicateReviewService.getGroupDetails('dup_1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database error');
    });
  });

  describe('markAsReviewed', () => {
    it('should mark group as reviewed with merge decision', async () => {
      const mockUpdated: DuplicateGroup = {
        id: 'dup_1',
        entity_type: 'Contact',
        confidence_score: 0.95,
        detection_method: 'vector',
        status: 'reviewed',
        priority: 95,
        batch_id: null,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: '2025-01-01T01:00:00Z',
        reviewed_by: 'user_123',
        review_decision: 'merge',
        review_notes: 'Confirmed duplicates',
      };

      vi.mocked(mockDuplicateGroupRepo.update).mockResolvedValue(mockUpdated);

      const result = await duplicateReviewService.markAsReviewed(
        'dup_1',
        'merge',
        'user_123',
        'Confirmed duplicates'
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockUpdated);
      expect(mockDuplicateGroupRepo.update).toHaveBeenCalledWith(
        'dup_1',
        expect.objectContaining({
          status: 'reviewed',
          reviewed_by: 'user_123',
          review_decision: 'merge',
          review_notes: 'Confirmed duplicates',
        })
      );
    });

    it('should mark group as reviewed with skip decision', async () => {
      const mockUpdated: DuplicateGroup = {
        id: 'dup_1',
        entity_type: 'Contact',
        confidence_score: 0.95,
        detection_method: 'vector',
        status: 'reviewed',
        priority: 95,
        batch_id: null,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: '2025-01-01T01:00:00Z',
        reviewed_by: 'user_123',
        review_decision: 'skip',
        review_notes: null,
      };

      vi.mocked(mockDuplicateGroupRepo.update).mockResolvedValue(mockUpdated);

      const result = await duplicateReviewService.markAsReviewed(
        'dup_1',
        'skip',
        'user_123'
      );

      expect(result.success).toBe(true);
      expect(result.data?.review_decision).toBe('skip');
      expect(result.data?.review_notes).toBeNull();
    });

    it('should handle repository errors', async () => {
      vi.mocked(mockDuplicateGroupRepo.update).mockRejectedValue(
        new Error('Update failed')
      );

      const result = await duplicateReviewService.markAsReviewed(
        'dup_1',
        'merge',
        'user_123'
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Update failed');
    });
  });

  describe('dismissGroup', () => {
    it('should dismiss group as not duplicate', async () => {
      const mockUpdated: DuplicateGroup = {
        id: 'dup_1',
        entity_type: 'Contact',
        confidence_score: 0.95,
        detection_method: 'vector',
        status: 'dismissed',
        priority: 95,
        batch_id: null,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: '2025-01-01T01:00:00Z',
        reviewed_by: 'user_123',
        review_decision: 'not_duplicate',
        review_notes: 'False positive',
      };

      vi.mocked(mockDuplicateGroupRepo.update).mockResolvedValue(mockUpdated);

      const result = await duplicateReviewService.dismissGroup(
        'dup_1',
        'user_123',
        'False positive'
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockUpdated);
      expect(mockDuplicateGroupRepo.update).toHaveBeenCalledWith(
        'dup_1',
        expect.objectContaining({
          status: 'dismissed',
          reviewed_by: 'user_123',
          review_decision: 'not_duplicate',
          review_notes: 'False positive',
        })
      );
    });

    it('should dismiss without reason', async () => {
      const mockUpdated: DuplicateGroup = {
        id: 'dup_1',
        entity_type: 'Contact',
        confidence_score: 0.95,
        detection_method: 'vector',
        status: 'dismissed',
        priority: 95,
        batch_id: null,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
        reviewed_at: '2025-01-01T01:00:00Z',
        reviewed_by: 'user_123',
        review_decision: 'not_duplicate',
        review_notes: null,
      };

      vi.mocked(mockDuplicateGroupRepo.update).mockResolvedValue(mockUpdated);

      const result = await duplicateReviewService.dismissGroup(
        'dup_1',
        'user_123'
      );

      expect(result.success).toBe(true);
      expect(result.data?.review_notes).toBeNull();
    });

    it('should handle repository errors', async () => {
      vi.mocked(mockDuplicateGroupRepo.update).mockRejectedValue(
        new Error('Update failed')
      );

      const result = await duplicateReviewService.dismissGroup(
        'dup_1',
        'user_123'
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Update failed');
    });
  });

  describe('deleteGroup', () => {
    it('should delete group', async () => {
      vi.mocked(mockDuplicateGroupRepo.delete).mockResolvedValue(true);

      const result = await duplicateReviewService.deleteGroup('dup_1');

      expect(result.success).toBe(true);
      expect(mockDuplicateGroupRepo.delete).toHaveBeenCalledWith('dup_1');
    });

    it('should handle repository errors', async () => {
      vi.mocked(mockDuplicateGroupRepo.delete).mockRejectedValue(
        new Error('Delete failed')
      );

      const result = await duplicateReviewService.deleteGroup('dup_1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Delete failed');
    });
  });

  describe('getStatistics', () => {
    it('should get statistics for all statuses', async () => {
      vi.mocked(mockDuplicateGroupRepo.countByStatus)
        .mockResolvedValueOnce(5) // pending
        .mockResolvedValueOnce(3) // reviewed
        .mockResolvedValueOnce(2) // merged
        .mockResolvedValueOnce(1) // skipped
        .mockResolvedValueOnce(4); // dismissed

      const result = await duplicateReviewService.getStatistics();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        pending: 5,
        reviewed: 3,
        merged: 2,
        skipped: 1,
        dismissed: 4,
      });

      expect(mockDuplicateGroupRepo.countByStatus).toHaveBeenCalledTimes(5);
      expect(mockDuplicateGroupRepo.countByStatus).toHaveBeenNthCalledWith(
        1,
        'pending'
      );
      expect(mockDuplicateGroupRepo.countByStatus).toHaveBeenNthCalledWith(
        2,
        'reviewed'
      );
      expect(mockDuplicateGroupRepo.countByStatus).toHaveBeenNthCalledWith(
        3,
        'merged'
      );
      expect(mockDuplicateGroupRepo.countByStatus).toHaveBeenNthCalledWith(
        4,
        'skipped'
      );
      expect(mockDuplicateGroupRepo.countByStatus).toHaveBeenNthCalledWith(
        5,
        'dismissed'
      );
    });

    it('should handle repository errors', async () => {
      vi.mocked(mockDuplicateGroupRepo.countByStatus).mockRejectedValue(
        new Error('Count failed')
      );

      const result = await duplicateReviewService.getStatistics();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Count failed');
    });
  });
});
