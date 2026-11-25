/**
 * TagService Unit Tests
 *
 * Tests the TagService domain service layer which delegates to the typed
 * IPC client (tagClient). Only `search` is exposed: the other tag channels
 * had no main-process handler and were removed (DW-292).
 *
 * Architecture Correction Step 4.0: tests now mock tagClient (the typed
 * IPC client) instead of window.kg internals.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the logger
vi.mock('../../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../../../../src/renderer/src/services/FrontendLogger', () => ({
  frontendLogger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    setOptions: vi.fn(),
  },
}));

// Mock the typed IPC client — the actual dependency boundary
const mockTagClient = vi.hoisted(() => ({
  search: vi.fn(),
  list: vi.fn(),
}));

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  tagClient: mockTagClient,
}));

import { TagService } from '../../../../../src/renderer/src/services/domain/TagService';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('TagService', () => {
  // ---------------------------------------------------------------------------
  // search
  // ---------------------------------------------------------------------------
  describe('search', () => {
    it('should search tags by query', async () => {
      const mockResults = [{ id: 'tag-1', name: 'VIP' }];
      mockTagClient.search.mockResolvedValue({
        success: true,
        data: mockResults,
      });

      const result = await TagService.search('VIP');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockResults);
      expect(mockTagClient.search).toHaveBeenCalledWith({
        query: 'VIP',
        limit: undefined,
      });
    });

    it('should pass limit parameter', async () => {
      mockTagClient.search.mockResolvedValue({
        success: true,
        data: [],
      });

      await TagService.search('tag', 2);

      expect(mockTagClient.search).toHaveBeenCalledWith({
        query: 'tag',
        limit: 2,
      });
    });

    it('should handle search failure', async () => {
      mockTagClient.search.mockResolvedValue({
        success: false,
        error: 'Index unavailable',
      });

      const result = await TagService.search('test');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Index unavailable');
    });
  });
});
