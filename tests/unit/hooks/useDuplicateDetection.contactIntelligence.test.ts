import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useDuplicateDetection } from '../../../src/renderer/src/components/ContactIntelligence/hooks/useDuplicateDetection';

// --- Inline factory helpers (replaces deleted ../../../factories) ---

function createDuplicateGroup(
  overrides: {
    confidenceScore?: number;
    duplicateOverrides?: {
      firstName?: string;
      lastName?: string;
      email?: string;
      fieldScores?: Record<string, number>;
    };
  } = {}
) {
  const { confidenceScore = 0.95, duplicateOverrides = {} } = overrides;
  const {
    firstName = 'Jon',
    lastName = 'Doe',
    email = 'john@example.com',
    fieldScores,
  } = duplicateOverrides;

  return {
    confidence_score: confidenceScore,
    members: [
      {
        entity_id: '1',
        is_representative: true,
        entity: {
          id: '1',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            company: 'ACME Corp',
          },
        },
        field_scores: fieldScores || {},
      },
      {
        entity_id: 'dup-1',
        is_representative: false,
        entity: {
          id: 'dup-1',
          properties: {
            first_name: firstName,
            last_name: lastName,
            email,
            company: 'ACME Corp',
          },
        },
        field_scores: fieldScores || {},
      },
    ],
  };
}

function createDuplicateApiResponse(overrides: { groups?: any[] } = {}) {
  const groups = overrides.groups || [createDuplicateGroup()];
  return {
    success: true,
    data: {
      duplicate_groups: groups,
    },
  };
}

function createMultipleDuplicateGroups(confidences: number[]) {
  return confidences.map((conf, i) =>
    createDuplicateGroup({
      confidenceScore: conf,
      duplicateOverrides: {
        firstName: `Name${i + 1}`,
        lastName: `Last${i + 1}`,
        email: `name${i + 1}@example.com`,
      },
    })
  );
}

function createFailedDuplicateResponse(error: string) {
  return {
    success: false,
    error,
    data: null,
  };
}

function createMergeResponse() {
  return {
    success: true,
    data: {
      merged_entityId: '1',
      deletedEntityIds: ['dup-1'],
    },
  };
}

function createFailedMergeResponse() {
  return {
    success: false,
    error: 'Merge failed',
    data: null,
  };
}

// --- End inline factories ---

// Mock IPC clients (production code imports duplicateDirectClient, workflowContactClient, analyticsClient)
const { mockFindAll, mockMergeEntities, mockTrack } = vi.hoisted(() => ({
  mockFindAll: vi.fn(),
  mockMergeEntities: vi.fn(),
  mockTrack: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  duplicateDirectClient: {
    findAll: mockFindAll,
  },
  workflowContactClient: {
    mergeEntities: mockMergeEntities,
  },
  analyticsClient: {
    track: mockTrack,
  },
}));

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

describe('useDuplicateDetection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('scanForDuplicates', () => {
    it('should call the correct duplicate detection endpoint', async () => {
      const mockApiResponse = createDuplicateApiResponse();

      mockFindAll.mockResolvedValue(mockApiResponse);

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      // Should call the new duplicate detection endpoint
      expect(mockFindAll).toHaveBeenCalledWith({
        entityType: 'Contact',
        similarityThreshold: 0.6,
      });

      await waitFor(() => {
        expect(result.current.duplicates).toHaveLength(1);
        expect(result.current.duplicates[0]).toEqual(
          expect.objectContaining({
            id: 'dup-1',
            name: 'Jon Doe',
            email: 'john@example.com',
            company: 'ACME Corp',
            confidence: 0.95,
          })
        );
      });
    });

    it('reports a cancelled scan as cancelled, not as an empty result (PERF-02)', async () => {
      mockFindAll.mockResolvedValue({
        success: false,
        code: 'CANCELLED',
        error: 'Deduplication cancelled',
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      expect(result.current.cancelled).toBe(true);
      expect(result.current.error).toBeNull();
      expect(result.current.loading).toBe(false);
    });

    it('clears the cancelled flag when a new scan starts', async () => {
      mockFindAll.mockResolvedValueOnce({
        success: false,
        code: 'CANCELLED',
        error: 'Deduplication cancelled',
      });
      mockFindAll.mockResolvedValueOnce(createDuplicateApiResponse());

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });
      expect(result.current.cancelled).toBe(true);

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      expect(result.current.cancelled).toBe(false);
      expect(result.current.duplicates).toHaveLength(1);
    });

    it('ignores a superseded scan resolving CANCELLED after a newer scan succeeded', async () => {
      // beginDedupJob aborts the earlier run when a new one starts, so the
      // first request can resolve CANCELLED *after* the second has already
      // delivered results. That late outcome must not flip the panel back to
      // "cancelled".
      let resolveFirst!: (value: unknown) => void;
      mockFindAll.mockImplementationOnce(
        () => new Promise((resolve) => (resolveFirst = resolve))
      );
      mockFindAll.mockResolvedValueOnce(createDuplicateApiResponse());

      const { result } = renderHook(() => useDuplicateDetection());

      let firstScan!: Promise<void>;
      act(() => {
        firstScan = result.current.scanForDuplicates();
      });
      await act(async () => {
        await result.current.scanForDuplicates();
      });
      expect(result.current.duplicates).toHaveLength(1);

      await act(async () => {
        resolveFirst({
          success: false,
          code: 'CANCELLED',
          error: 'Deduplication cancelled',
        });
        await firstScan;
      });

      expect(result.current.cancelled).toBe(false);
      expect(result.current.loading).toBe(false);
      expect(result.current.duplicates).toHaveLength(1);
    });

    it('should handle service errors gracefully', async () => {
      mockFindAll.mockRejectedValue(new Error('Service unavailable'));

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      expect(result.current.error).toBe('Service unavailable');
      expect(result.current.loading).toBe(false);
      expect(result.current.duplicates).toEqual([]);
    });

    it('should handle invalid response format', async () => {
      mockFindAll.mockResolvedValue(
        createFailedDuplicateResponse('Failed to scan for duplicates')
      );

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      expect(result.current.error).toBe('Failed to scan for duplicates');
      expect(result.current.loading).toBe(false);
    });
  });

  describe('mergeDuplicate', () => {
    it('should call the correct merge service endpoint', async () => {
      const mockApiResponse = createDuplicateApiResponse();

      // Setup initial duplicates
      mockFindAll.mockResolvedValue(mockApiResponse);

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      // Mock successful merge
      mockMergeEntities.mockResolvedValue(createMergeResponse());

      await act(async () => {
        await result.current.mergeDuplicate('dup-1');
      });

      // Should call the workflow merge endpoint with proper parameters
      expect(mockMergeEntities).toHaveBeenCalledWith({
        primaryEntityId: '1',
        duplicateEntityIds: ['dup-1'],
      });

      // Should remove merged duplicate from list
      expect(result.current.duplicates).toHaveLength(0);
    });

    it('should handle merge errors', async () => {
      const mockApiResponse = createDuplicateApiResponse();

      // Setup initial duplicates
      mockFindAll.mockResolvedValue(mockApiResponse);

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      // Mock merge failure
      mockMergeEntities.mockResolvedValue(createFailedMergeResponse());

      await expect(
        act(async () => {
          await result.current.mergeDuplicate('dup-1');
        })
      ).rejects.toThrow('Merge failed');

      // Should not remove duplicate from list on failure
      expect(result.current.duplicates).toHaveLength(1);
    });
  });

  describe('analytics tracking', () => {
    it('should track duplicate detection events', async () => {
      const mockApiResponse = createDuplicateApiResponse({
        groups: [createDuplicateGroup({ confidenceScore: 0.9 })],
      });

      mockFindAll.mockResolvedValue(mockApiResponse);

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      expect(mockTrack).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'duplicate_detection_started',
          properties: expect.objectContaining({
            source: 'contact_intelligence_panel',
          }),
        })
      );

      expect(mockTrack).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'duplicate_detection_completed',
          properties: expect.objectContaining({
            duplicates_found: 1,
            average_confidence: 0.9,
            source: 'contact_intelligence_panel',
          }),
        })
      );
    });

    it('should track merge events', async () => {
      const mockApiResponse = createDuplicateApiResponse({
        groups: [
          createDuplicateGroup({
            confidenceScore: 0.95,
            duplicateOverrides: {
              firstName: 'John',
              lastName: 'Doe',
              email: 'john@example.com',
              fieldScores: { email: 1.0 },
            },
          }),
        ],
      });

      mockFindAll.mockResolvedValue(mockApiResponse);

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      mockMergeEntities.mockResolvedValue(createMergeResponse());

      await act(async () => {
        await result.current.mergeDuplicate('dup-1');
      });

      expect(mockTrack).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'duplicate_merge_started',
          properties: expect.objectContaining({
            duplicate_id: 'dup-1',
            duplicate_name: 'John Doe',
            duplicate_email: 'john@example.com',
            confidence: 0.95,
            source: 'contact_intelligence_panel',
          }),
        })
      );

      expect(mockTrack).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'duplicate_merge_completed',
          properties: expect.objectContaining({
            duplicate_id: 'dup-1',
            duplicate_name: 'John Doe',
            source: 'contact_intelligence_panel',
          }),
        })
      );
    });
  });

  describe('utility methods', () => {
    it('should provide correct statistics', async () => {
      const mockApiResponse = createDuplicateApiResponse({
        groups: createMultipleDuplicateGroups([0.9, 0.7, 0.5]),
      });

      mockFindAll.mockResolvedValue(mockApiResponse);

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      const stats = result.current.getStats();

      expect(stats).toEqual({
        total: 3,
        averageConfidence: 0.7,
        highConfidence: 1, // >= 0.8
        mediumConfidence: 1, // 0.6 <= x < 0.8
        lowConfidence: 1, // < 0.6
      });
    });

    it('should filter duplicates by confidence', async () => {
      const mockApiResponse = createDuplicateApiResponse({
        groups: createMultipleDuplicateGroups([0.9, 0.7, 0.5]),
      });

      mockFindAll.mockResolvedValue(mockApiResponse);

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      const highConfidenceOnly = result.current.filterByConfidence(0.8);
      expect(highConfidenceOnly).toHaveLength(1);
      expect(highConfidenceOnly[0].id).toBe('dup-1');
    });
  });
});
