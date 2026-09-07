import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useGmailSuggestions } from '../../../src/renderer/src/components/ContactIntelligence/hooks/useGmailSuggestions';

// Pure KG-first: Use window.kg from vitest.setup.ts
const mockInvoke = vi.fn();

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

describe('useGmailSuggestions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Set up window.kg.invoke for analytics tracking via IPC
    window.kg = {
      ...window.kg,
      invoke: mockInvoke,
    } as any;
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('loadSuggestions', () => {
    it('should call the correct Gmail service endpoint with proper pagination', async () => {
      const mockSuggestions = [
        {
          id: 'gmail-1',
          name: 'Jane Smith',
          email: 'jane.smith@company.com',
          frequency: 5,
          lastContact: new Date('2023-01-01').toISOString(),
          source: 'gmail',
          additionalData: { company: 'Tech Corp' },
          relevanceScore: 0.85,
          relationshipType: 'colleague',
          suggestedAction: 'add_contact',
          analysisMetadata: { confidence: 0.9 },
        },
      ];

      window.kg.invoke.mockResolvedValue({
        success: true,
        data: mockSuggestions,
      });

      const { result } = renderHook(() => useGmailSuggestions());

      await act(async () => {
        await result.current.loadSuggestions(1);
      });

      // Should call the correct Gmail service endpoint with offset-based pagination
      expect(window.kg.invoke).toHaveBeenCalledWith(
        'gmail:getContactSuggestions',
        { limit: 10, offset: 0 }
      );

      await waitFor(() => {
        expect(result.current.suggestions).toHaveLength(1);
        expect(result.current.suggestions[0]).toEqual(
          expect.objectContaining({
            id: 'gmail-1',
            name: 'Jane Smith',
            email: 'jane.smith@company.com',
            frequency: 5,
            source: 'gmail',
          })
        );
      });
    });

    it('should correctly convert page-based to offset-based pagination', async () => {
      window.kg.invoke.mockResolvedValue({
        success: true,
        data: [],
      });

      const { result } = renderHook(() => useGmailSuggestions());

      // Test page 2 with 10 items per page = offset 10
      await act(async () => {
        await result.current.loadSuggestions(2);
      });

      expect(window.kg.invoke).toHaveBeenCalledWith(
        'gmail:getContactSuggestions',
        { limit: 10, offset: 10 }
      );

      // Test page 3 with 10 items per page = offset 20
      await act(async () => {
        await result.current.loadSuggestions(3);
      });

      expect(window.kg.invoke).toHaveBeenCalledWith(
        'gmail:getContactSuggestions',
        { limit: 10, offset: 20 }
      );
    });

    it('should handle missing lastContact gracefully', async () => {
      const mockSuggestions = [
        {
          id: 'gmail-1',
          name: 'Jane Smith',
          email: 'jane.smith@company.com',
          frequency: 5,
          // lastContact missing
          source: 'gmail',
        },
      ];

      window.kg.invoke.mockResolvedValue({
        success: true,
        data: mockSuggestions,
      });

      const { result } = renderHook(() => useGmailSuggestions());

      await act(async () => {
        await result.current.loadSuggestions(1);
      });

      expect(result.current.suggestions[0].lastContact).toBeInstanceOf(Date);
    });

    it('should handle service errors gracefully', async () => {
      window.kg.invoke.mockRejectedValue(
        new Error('Gmail service unavailable')
      );

      const { result } = renderHook(() => useGmailSuggestions());

      await act(async () => {
        await result.current.loadSuggestions(1);
      });

      expect(result.current.error).toBe('Gmail service unavailable');
      expect(result.current.loading).toBe(false);
      expect(result.current.suggestions).toEqual([]);
    });

    it('should handle invalid response format', async () => {
      window.kg.invoke.mockResolvedValue({
        success: false,
        error: 'Gmail not authenticated',
      });

      const { result } = renderHook(() => useGmailSuggestions());

      await act(async () => {
        await result.current.loadSuggestions(1);
      });

      expect(result.current.error).toBe('Gmail not authenticated');
      expect(result.current.loading).toBe(false);
    });
  });

  describe('pagination handling', () => {
    it('should calculate pagination correctly', async () => {
      const mockSuggestions = Array.from({ length: 25 }, (_, i) => ({
        id: `gmail-${i}`,
        name: `Contact ${i}`,
        email: `contact${i}@example.com`,
        frequency: 1,
        lastContact: new Date().toISOString(),
        source: 'gmail',
      }));

      window.kg.invoke.mockResolvedValue({
        success: true,
        data: mockSuggestions,
      });

      const { result } = renderHook(() => useGmailSuggestions());

      await act(async () => {
        await result.current.loadSuggestions(1);
      });

      expect(result.current.pagination).toEqual({
        currentPage: 1,
        totalPages: 3, // 25 items / 10 per page = 3 pages
        itemsPerPage: 10,
      });
    });

    it('should handle page changes correctly', async () => {
      // First, load initial data to set up pagination with multiple pages
      const mockSuggestions = Array(25)
        .fill(0)
        .map((_, i) => ({
          id: `gmail-${i}`,
          name: `User ${i}`,
          email: `user${i}@example.com`,
        }));

      let gmailCallCount = 0;
      mockInvoke.mockImplementation((channel: string) => {
        if (channel === 'gmail:getContactSuggestions') {
          gmailCallCount++;
          if (gmailCallCount === 1) {
            return Promise.resolve({ success: true, data: mockSuggestions });
          }
          return Promise.resolve({ success: true, data: [] });
        }
        return Promise.resolve({ success: true });
      });

      const { result } = renderHook(() => useGmailSuggestions());

      // Load initial page to set up pagination state
      await act(async () => {
        await result.current.loadSuggestions(1);
      });

      // Now change to page 2
      await act(async () => {
        await result.current.changePage(2);
      });

      expect(mockInvoke).toHaveBeenCalledWith('gmail:getContactSuggestions', {
        limit: 10,
        offset: 10,
      });
      expect(result.current.pagination.currentPage).toBe(2);
    });
  });

  describe('rejectSuggestion', () => {
    it('should call Gmail reject endpoint and handle state updates', async () => {
      const mockSuggestions = [
        { id: 'gmail-1', name: 'Jane Smith', email: 'jane@example.com' },
      ];

      // Route-based mock: analytics calls succeed, gmail calls return data
      mockInvoke.mockImplementation((channel: string) => {
        if (channel === 'gmail:getContactSuggestions') {
          return Promise.resolve({ success: true, data: mockSuggestions });
        }
        if (channel === 'gmail:rejectSuggestion') {
          return Promise.resolve({ success: true, data: { rejected: true } });
        }
        return Promise.resolve({ success: true });
      });

      const { result } = renderHook(() => useGmailSuggestions());

      await act(async () => {
        await result.current.loadSuggestions(1);
      });

      await act(async () => {
        await result.current.rejectSuggestion('gmail-1', 'not_relevant');
      });

      // Should call the Gmail reject service via KG
      expect(mockInvoke).toHaveBeenCalledWith('gmail:rejectSuggestion', {
        suggestionId: 'gmail-1',
        reason: 'not_relevant',
      });
    });
  });

  describe('analytics tracking', () => {
    it('should track suggestion loading events', async () => {
      window.kg.invoke.mockResolvedValue({
        success: true,
        data: [{ id: 'gmail-1', name: 'Test Contact' }],
      });

      const { result } = renderHook(() => useGmailSuggestions());

      await act(async () => {
        await result.current.loadSuggestions(1);
      });

      expect(mockInvoke).toHaveBeenCalledWith(
        'analytics:track',
        expect.objectContaining({
          event: 'gmail_suggestions_load_started',
          properties: expect.objectContaining({
            page: 1,
            items_per_page: 10,
            source: 'contact_intelligence_panel',
          }),
        })
      );

      expect(mockInvoke).toHaveBeenCalledWith(
        'analytics:track',
        expect.objectContaining({
          event: 'gmail_suggestions_load_completed',
          properties: expect.objectContaining({
            suggestions_count: 1,
            page: 1,
            total_pages: 1,
            source: 'contact_intelligence_panel',
          }),
        })
      );
    });

    it('should track loading failures', async () => {
      window.kg.invoke.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useGmailSuggestions());

      await act(async () => {
        await result.current.loadSuggestions(1);
      });

      expect(mockInvoke).toHaveBeenCalledWith(
        'analytics:track',
        expect.objectContaining({
          event: 'gmail_suggestions_load_failed',
          properties: expect.objectContaining({
            error: 'Network error',
            page: 1,
            source: 'contact_intelligence_panel',
          }),
        })
      );
    });
  });

  describe('utility methods', () => {
    it('should handle empty suggestions gracefully', async () => {
      window.kg.invoke.mockResolvedValue({
        success: true,
        data: [],
      });

      const { result } = renderHook(() => useGmailSuggestions());

      await act(async () => {
        await result.current.loadSuggestions(1);
      });

      expect(result.current.suggestions).toEqual([]);
      expect(result.current.pagination.totalPages).toBe(1);
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBe(null);
    });

    it('should maintain blacklist state across loads', async () => {
      const { result } = renderHook(() => useGmailSuggestions());

      // Initial blacklist should be empty
      expect(result.current.blacklist.size).toBe(0);

      window.kg.invoke.mockResolvedValue({
        success: true,
        data: [],
      });

      await act(async () => {
        await result.current.loadSuggestions(1);
      });

      // Blacklist should remain empty but be preserved
      expect(result.current.blacklist).toBeInstanceOf(Set);
    });

    it('should handle refresh properly', async () => {
      window.kg.invoke.mockResolvedValue({
        success: true,
        data: [{ id: 'gmail-1', name: 'Test' }],
      });

      const { result } = renderHook(() => useGmailSuggestions());

      await act(async () => {
        await result.current.refresh();
      });

      // Should load page 1 by default
      expect(window.kg.invoke).toHaveBeenCalledWith(
        'gmail:getContactSuggestions',
        { limit: 10, offset: 0 }
      );
    });
  });
});
