// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for UnifiedDataService pagination metadata preservation.
 *
 * The backend returns { entities: [...], total, limit, offset }.
 * processQueryResult() must extract entities into result.data
 * and preserve total/limit/offset in result.meta.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock window.kg before importing the service
const mockGetByType = vi.fn();
const mockGet = vi.fn();
const mockOn = vi.fn();

Object.defineProperty(globalThis, 'window', {
  value: {
    ...globalThis.window,
    kg: {
      invoke: vi.fn(),
      on: mockOn,
      entity: {
        get: mockGet,
        getByType: mockGetByType,
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      search: { fullText: vi.fn(), byEmail: vi.fn() },
    },
    electron: { invoke: vi.fn(), platform: 'darwin' },
  },
  writable: true,
});

vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Import after mocks are set up
const { default: UnifiedDataService } =
  await import('../../../src/renderer/src/services/UnifiedDataService');

describe('UnifiedDataService.processQueryResult - pagination metadata', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Clear the entity cache to ensure fresh queries
    (UnifiedDataService as any).entityCache?.clear?.();
  });

  it('should preserve total/limit/offset in result.meta when backend returns EntityQueryResult', async () => {
    mockGetByType.mockResolvedValueOnce({
      success: true,
      data: {
        entities: [
          { id: '1', type: 'Company', name: 'Acme Corp', properties: {} },
          { id: '2', type: 'Company', name: 'Global Inc', properties: {} },
        ],
        total: 4435,
        limit: 20,
        offset: 0,
      },
    });

    const result = await UnifiedDataService.query({
      entityType: 'company',
      operation: 'get',
      limit: 20,
      offset: 0,
    });

    expect(result.success).toBe(true);
    // data should be the entities array, not the wrapper object
    expect(Array.isArray(result.data)).toBe(true);
    expect(result.data).toHaveLength(2);
    // meta should contain pagination info
    expect(result.meta).toBeDefined();
    expect(result.meta?.total).toBe(4435);
    expect(result.meta?.limit).toBe(20);
    expect(result.meta?.offset).toBe(0);
  });

  it('should handle response without entities structure (no meta)', async () => {
    mockGetByType.mockResolvedValueOnce({
      success: true,
      data: [
        { id: '1', name: 'Item 1' },
        { id: '2', name: 'Item 2' },
      ],
    });

    const result = await UnifiedDataService.query({
      entityType: 'company',
      operation: 'get',
    });

    expect(result.success).toBe(true);
    expect(Array.isArray(result.data)).toBe(true);
    // No meta when backend doesn't return EntityQueryResult structure
    expect(result.meta).toBeUndefined();
  });

  it('should preserve meta with offset > 0 for subsequent pages', async () => {
    mockGetByType.mockResolvedValueOnce({
      success: true,
      data: {
        entities: [
          { id: '21', type: 'Company', name: 'Company 21', properties: {} },
        ],
        total: 977,
        limit: 20,
        offset: 20,
      },
    });

    const result = await UnifiedDataService.query({
      entityType: 'company',
      operation: 'get',
      limit: 20,
      offset: 20,
    });

    expect(result.meta?.total).toBe(977);
    expect(result.meta?.offset).toBe(20);
    expect(result.meta?.limit).toBe(20);
    expect(result.data).toHaveLength(1);
  });

  it('should handle empty entities array with total: 0', async () => {
    mockGetByType.mockResolvedValueOnce({
      success: true,
      data: {
        entities: [],
        total: 0,
        limit: 20,
        offset: 0,
      },
    });

    const result = await UnifiedDataService.query({
      entityType: 'company',
      operation: 'get',
      limit: 20,
      offset: 0,
    });

    expect(result.success).toBe(true);
    expect(result.data).toEqual([]);
    expect(result.meta?.total).toBe(0);
  });

  it('should pass limit and offset through to getByType call', async () => {
    mockGetByType.mockResolvedValueOnce({
      success: true,
      data: {
        entities: [],
        total: 0,
        limit: 50,
        offset: 100,
      },
    });

    await UnifiedDataService.query({
      entityType: 'company',
      operation: 'get',
      limit: 50,
      offset: 100,
    });

    expect(mockGetByType).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'Company',
        limit: 50,
        offset: 100,
      })
    );
  });
});
