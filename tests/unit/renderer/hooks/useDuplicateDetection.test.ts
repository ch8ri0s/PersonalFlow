import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useDuplicateDetection } from '../../../../src/renderer/src/components/ContactIntelligence/hooks/useDuplicateDetection';

// Pure KG-first: Use window.kg from vitest.setup.ts
// Analytics tracking mock
const mockAnalytics = {
  track: vi.fn(),
};

Object.defineProperty(window, 'analytics', {
  value: mockAnalytics,
  writable: true,
});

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
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('scanForDuplicates', () => {
    it('should call the correct intelligence service endpoint', async () => {
      const mockDuplicates = [
        {
          id: 'dup-1',
          name: 'John Doe',
          email: 'john@example.com',
          company: 'ACME Corp',
          confidence: 95,
          conflictFields: ['email'],
          mergePreview: {
            primaryContact: { id: '1', first_name: 'John', last_name: 'Doe' },
            duplicateContact: { id: '2', first_name: 'Jon', last_name: 'Doe' },
            suggestedMerge: { action: 'merge' }
          }
        }
      ];

      window.kg.invoke.mockResolvedValue({
        success: true,
        data: mockDuplicates
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      // Should call the correct intelligence service endpoint
      expect(window.kg.invoke).toHaveBeenCalledWith('intelligence:findDuplicates');
      
      await waitFor(() => {
        expect(result.current.duplicates).toHaveLength(1);
        expect(result.current.duplicates[0]).toEqual(expect.objectContaining({
          id: 'dup-1',
          name: 'John Doe',
          email: 'john@example.com',
          confidence: 95
        }));
      });
    });

    it('should handle service errors gracefully', async () => {
      window.kg.invoke.mockRejectedValue(new Error('Service unavailable'));

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      expect(result.current.error).toBe('Service unavailable');
      expect(result.current.loading).toBe(false);
      expect(result.current.duplicates).toEqual([]);
    });

    it('should handle invalid response format', async () => {
      window.kg.invoke.mockResolvedValue({
        success: false,
        error: 'No handler registered for intelligence:findDuplicates'
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      expect(result.current.error).toBe('No handler registered for intelligence:findDuplicates');
      expect(result.current.loading).toBe(false);
    });
  });

  describe('mergeDuplicate', () => {
    it('should call the correct merge service endpoint', async () => {
      const mockDuplicates = [
        { id: 'dup-1', name: 'John Doe', confidence: 95 }
      ];

      // Setup initial duplicates
      window.kg.invoke.mockResolvedValueOnce({
        success: true,
        data: mockDuplicates
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      // Mock successful merge
      window.kg.invoke.mockResolvedValueOnce({
        success: true,
        data: { mergedContactId: 'contact-1' }
      });

      await act(async () => {
        await result.current.mergeDuplicate('dup-1');
      });

      // Should call the correct merge endpoint with proper parameters
      expect(window.kg.invoke).toHaveBeenCalledWith('intelligence:mergeDuplicates', 'dup-1');
      
      // Should remove merged duplicate from list
      expect(result.current.duplicates).toHaveLength(0);
    });

    it('should handle merge errors', async () => {
      const mockDuplicates = [
        { id: 'dup-1', name: 'John Doe', confidence: 95 }
      ];

      // Setup initial duplicates
      window.kg.invoke.mockResolvedValueOnce({
        success: true,
        data: mockDuplicates
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      // Mock merge failure
      window.kg.invoke.mockResolvedValueOnce({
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
      window.kg.invoke.mockResolvedValue({
        success: true,
        data: [{ id: 'dup-1', name: 'Test', confidence: 90 }]
      });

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
          average_confidence: 90,
          source: 'contact_intelligence_panel'
        })
      );
    });

    it('should track merge events', async () => {
      const mockDuplicates = [
        { 
          id: 'dup-1', 
          name: 'John Doe', 
          email: 'john@example.com',
          confidence: 95,
          conflictFields: ['email']
        }
      ];

      window.kg.invoke.mockResolvedValueOnce({
        success: true,
        data: mockDuplicates
      });

      const { result } = renderHook(() => useDuplicateDetection());

      await act(async () => {
        await result.current.scanForDuplicates();
      });

      window.kg.invoke.mockResolvedValueOnce({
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
          confidence: 95,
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
      const mockDuplicates = [
        { id: 'dup-1', confidence: 0.9 },
        { id: 'dup-2', confidence: 0.7 },
        { id: 'dup-3', confidence: 0.5 }
      ];

      window.kg.invoke.mockResolvedValue({
        success: true,
        data: mockDuplicates
      });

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
      const mockDuplicates = [
        { id: 'dup-1', confidence: 0.9 },
        { id: 'dup-2', confidence: 0.7 },
        { id: 'dup-3', confidence: 0.5 }
      ];

      window.kg.invoke.mockResolvedValue({
        success: true,
        data: mockDuplicates
      });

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