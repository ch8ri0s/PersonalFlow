import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useDuplicateDetection } from '../../../../src/renderer/src/components/ContactIntelligence/hooks/useDuplicateDetection';

// Pure KG-first: Use window.kg from vitest.setup.ts
// Analytics tracking mock - properly mock on window.kg
const mockAnalytics = {
  track: vi.fn(),
};

// Mock logger
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  }
}));

describe('useDuplicateDetection', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Setup window.kg.analytics for tracking
    if (!window.kg) {
      (window as any).kg = {};
    }
    (window as any).kg.analytics = mockAnalytics;
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('scanForDuplicates', () => {
    it('should call the correct duplicate detection endpoint', async () => {
      const mockApiResponse = {
        success: true,
        data: {
          duplicate_groups: [
            {
              id: 'group-1',
              confidence_score: 0.95,
              members: [
                {
                  entity_id: '1',
                  is_representative: true,
                  field_scores: {},
                  entity: {
                    id: '1',
                    entity_type: 'Contact',
                    properties: {
                      first_name: 'John',
                      last_name: 'Doe',
                      email: 'john@example.com',
                      company: 'ACME Corp'
                    }
                  }
                },
                {
                  entity_id: 'dup-1',
                  is_representative: false,
                  field_scores: { email: 1.0 },
                  entity: {
                    id: 'dup-1',
                    entity_type: 'Contact',
                    properties: {
                      first_name: 'Jon',
                      last_name: 'Doe',
                      email: 'john@example.com',
                      company: 'ACME Corp'
                    }
                  }
                }
              ]
            }
          ],
          total_groups: 1,
          total_entities_affected: 2,
          detection_time_ms: 100
        }
      };

      // Mock the new duplicate.findAll endpoint
      window.kg.duplicate = {
        findAll: vi.fn().mockResolvedValue(mockApiResponse)
      };

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      // Should call the new duplicate detection endpoint
      expect(window.kg.duplicate.findAll).toHaveBeenCalledWith({
        entityType: 'Contact',
        similarityThreshold: 0.6
      });

      await waitFor(() => {
        expect(result.current.duplicates).toHaveLength(1);
        expect(result.current.duplicates[0]).toEqual(expect.objectContaining({
          id: 'dup-1',
          name: 'Jon Doe',
          email: 'john@example.com',
          company: 'ACME Corp',
          confidence: 0.95
        }));
      });
    });

    it('should handle service errors gracefully', async () => {
      window.kg.duplicate = {
        findAll: vi.fn().mockRejectedValue(new Error('Service unavailable'))
      };

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      expect(result.current.error).toBe('Service unavailable');
      expect(result.current.loading).toBe(false);
      expect(result.current.duplicates).toEqual([]);
    });

    it('should handle invalid response format', async () => {
      window.kg.duplicate = {
        findAll: vi.fn().mockResolvedValue({
          success: false,
          error: 'Failed to scan for duplicates'
        })
      };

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
      const mockApiResponse = {
        success: true,
        data: {
          duplicate_groups: [
            {
              id: 'group-1',
              confidence_score: 0.95,
              members: [
                {
                  entity_id: '1',
                  is_representative: true,
                  field_scores: {},
                  entity: {
                    id: '1',
                    entity_type: 'Contact',
                    properties: { first_name: 'John', last_name: 'Doe' }
                  }
                },
                {
                  entity_id: 'dup-1',
                  is_representative: false,
                  field_scores: {},
                  entity: {
                    id: 'dup-1',
                    entity_type: 'Contact',
                    properties: { first_name: 'Jon', last_name: 'Doe' }
                  }
                }
              ]
            }
          ]
        }
      };

      // Setup initial duplicates
      window.kg.duplicate = {
        findAll: vi.fn().mockResolvedValue(mockApiResponse)
      };

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      // Mock successful merge
      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { mergedContactId: 'contact-1' }
      });

      await act(async () => {
        await result.current.mergeDuplicate('dup-1');
      });

      // Should call the workflow merge endpoint with proper parameters
      expect(window.kg.invoke).toHaveBeenCalledWith('kg:workflow:mergeEntities', {
        primaryEntityId: '1',
        duplicateEntityIds: ['dup-1']
      });

      // Should remove merged duplicate from list
      expect(result.current.duplicates).toHaveLength(0);
    });

    it('should handle merge errors', async () => {
      const mockApiResponse = {
        success: true,
        data: {
          duplicate_groups: [
            {
              id: 'group-1',
              confidence_score: 0.95,
              members: [
                {
                  entity_id: '1',
                  is_representative: true,
                  field_scores: {},
                  entity: {
                    id: '1',
                    entity_type: 'Contact',
                    properties: { first_name: 'John', last_name: 'Doe' }
                  }
                },
                {
                  entity_id: 'dup-1',
                  is_representative: false,
                  field_scores: {},
                  entity: {
                    id: 'dup-1',
                    entity_type: 'Contact',
                    properties: { first_name: 'Jon', last_name: 'Doe' }
                  }
                }
              ]
            }
          ]
        }
      };

      // Setup initial duplicates
      window.kg.duplicate = {
        findAll: vi.fn().mockResolvedValue(mockApiResponse)
      };

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      // Mock merge failure
      window.kg.invoke = vi.fn().mockResolvedValue({
        success: false,
        error: 'Merge failed'
      });

      await expect(act(async () => {
        await result.current.mergeDuplicate('dup-1');
      })).rejects.toThrow('Merge failed');

      // Should not remove duplicate from list on failure
      expect(result.current.duplicates).toHaveLength(1);
    });
  });

  describe('analytics tracking', () => {
    it('should track duplicate detection events', async () => {
      const mockApiResponse = {
        success: true,
        data: {
          duplicate_groups: [
            {
              id: 'group-1',
              confidence_score: 0.9,
              members: [
                {
                  entity_id: '1',
                  is_representative: true,
                  field_scores: {},
                  entity: {
                    id: '1',
                    entity_type: 'Contact',
                    properties: { first_name: 'Test', last_name: 'User' }
                  }
                },
                {
                  entity_id: 'dup-1',
                  is_representative: false,
                  field_scores: {},
                  entity: {
                    id: 'dup-1',
                    entity_type: 'Contact',
                    properties: { first_name: 'Test', last_name: 'User' }
                  }
                }
              ]
            }
          ],
          total_groups: 1,
          total_entities_affected: 2
        }
      };

      window.kg.duplicate = {
        findAll: vi.fn().mockResolvedValue(mockApiResponse)
      };

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      expect(mockAnalytics.track).toHaveBeenCalledWith(
        'duplicate_detection_started',
        expect.objectContaining({
          source: 'contact_intelligence_panel'
        })
      );

      expect(mockAnalytics.track).toHaveBeenCalledWith(
        'duplicate_detection_completed',
        expect.objectContaining({
          duplicates_found: 1,
          average_confidence: 0.9,
          source: 'contact_intelligence_panel'
        })
      );
    });

    it('should track merge events', async () => {
      const mockApiResponse = {
        success: true,
        data: {
          duplicate_groups: [
            {
              id: 'group-1',
              confidence_score: 0.95,
              members: [
                {
                  entity_id: '1',
                  is_representative: true,
                  field_scores: {},
                  entity: {
                    id: '1',
                    entity_type: 'Contact',
                    properties: { first_name: 'John', last_name: 'Doe', email: 'john@example.com' }
                  }
                },
                {
                  entity_id: 'dup-1',
                  is_representative: false,
                  field_scores: { email: 1.0 },
                  entity: {
                    id: 'dup-1',
                    entity_type: 'Contact',
                    properties: { first_name: 'John', last_name: 'Doe', email: 'john@example.com' }
                  }
                }
              ]
            }
          ]
        }
      };

      window.kg.duplicate = {
        findAll: vi.fn().mockResolvedValue(mockApiResponse)
      };

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      window.kg.invoke = vi.fn().mockResolvedValue({
        success: true,
        data: { mergedContactId: 'contact-1' }
      });

      await act(async () => {
        await result.current.mergeDuplicate('dup-1');
      });

      expect(mockAnalytics.track).toHaveBeenCalledWith(
        'duplicate_merge_started',
        expect.objectContaining({
          duplicate_id: 'dup-1',
          duplicate_name: 'John Doe',
          duplicate_email: 'john@example.com',
          confidence: 0.95,
          source: 'contact_intelligence_panel'
        })
      );

      expect(mockAnalytics.track).toHaveBeenCalledWith(
        'duplicate_merge_completed',
        expect.objectContaining({
          duplicate_id: 'dup-1',
          duplicate_name: 'John Doe',
          source: 'contact_intelligence_panel'
        })
      );
    });
  });

  describe('utility methods', () => {
    it('should provide correct statistics', async () => {
      const mockApiResponse = {
        success: true,
        data: {
          duplicate_groups: [
            {
              id: 'group-1',
              confidence_score: 0.9,
              members: [
                {
                  entity_id: '1',
                  is_representative: true,
                  field_scores: {},
                  entity: { id: '1', entity_type: 'Contact', properties: {} }
                },
                {
                  entity_id: 'dup-1',
                  is_representative: false,
                  field_scores: {},
                  entity: { id: 'dup-1', entity_type: 'Contact', properties: {} }
                }
              ]
            },
            {
              id: 'group-2',
              confidence_score: 0.7,
              members: [
                {
                  entity_id: '2',
                  is_representative: true,
                  field_scores: {},
                  entity: { id: '2', entity_type: 'Contact', properties: {} }
                },
                {
                  entity_id: 'dup-2',
                  is_representative: false,
                  field_scores: {},
                  entity: { id: 'dup-2', entity_type: 'Contact', properties: {} }
                }
              ]
            },
            {
              id: 'group-3',
              confidence_score: 0.5,
              members: [
                {
                  entity_id: '3',
                  is_representative: true,
                  field_scores: {},
                  entity: { id: '3', entity_type: 'Contact', properties: {} }
                },
                {
                  entity_id: 'dup-3',
                  is_representative: false,
                  field_scores: {},
                  entity: { id: 'dup-3', entity_type: 'Contact', properties: {} }
                }
              ]
            }
          ]
        }
      };

      window.kg.duplicate = {
        findAll: vi.fn().mockResolvedValue(mockApiResponse)
      };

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
        lowConfidence: 1 // < 0.6
      });
    });

    it('should filter duplicates by confidence', async () => {
      const mockApiResponse = {
        success: true,
        data: {
          duplicate_groups: [
            {
              id: 'group-1',
              confidence_score: 0.9,
              members: [
                {
                  entity_id: '1',
                  is_representative: true,
                  field_scores: {},
                  entity: { id: '1', entity_type: 'Contact', properties: {} }
                },
                {
                  entity_id: 'dup-1',
                  is_representative: false,
                  field_scores: {},
                  entity: { id: 'dup-1', entity_type: 'Contact', properties: {} }
                }
              ]
            },
            {
              id: 'group-2',
              confidence_score: 0.7,
              members: [
                {
                  entity_id: '2',
                  is_representative: true,
                  field_scores: {},
                  entity: { id: '2', entity_type: 'Contact', properties: {} }
                },
                {
                  entity_id: 'dup-2',
                  is_representative: false,
                  field_scores: {},
                  entity: { id: 'dup-2', entity_type: 'Contact', properties: {} }
                }
              ]
            },
            {
              id: 'group-3',
              confidence_score: 0.5,
              members: [
                {
                  entity_id: '3',
                  is_representative: true,
                  field_scores: {},
                  entity: { id: '3', entity_type: 'Contact', properties: {} }
                },
                {
                  entity_id: 'dup-3',
                  is_representative: false,
                  field_scores: {},
                  entity: { id: 'dup-3', entity_type: 'Contact', properties: {} }
                }
              ]
            }
          ]
        }
      };

      window.kg.duplicate = {
        findAll: vi.fn().mockResolvedValue(mockApiResponse)
      };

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