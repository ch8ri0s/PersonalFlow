// SPDX-License-Identifier: EUPL-1.2
/**
 * UnifiedDataFacade — in-flight GET dedup characterization tests.
 *
 * PERF fix: two components mounting the same query before the first IPC
 * response lands used to both hit IPC directly. `query()` now routes GET
 * operations through a `pendingGets` map keyed by `UnifiedDataCache`'s own
 * `cacheKey`, so concurrent identical GETs share one router round-trip.
 * Mutations (create/update/delete) are never deduped.
 *
 * `entityType: 'company'` is used throughout (not 'contact') so the
 * result-processor's contact-relationship hydration path — which fans out
 * to several more IPC clients — never engages; these tests only care
 * about how many times the router itself is invoked.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGet = vi.fn();
const mockGetByType = vi.fn();
const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockFullText = vi.fn();

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  entityDirectClient: {
    get: (...args: unknown[]) => mockGet(...args),
    getByType: (...args: unknown[]) => mockGetByType(...args),
    create: (...args: unknown[]) => mockCreate(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
  searchClient: {
    fullText: (...args: unknown[]) => mockFullText(...args),
  },
}));

vi.mock('../../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { UnifiedDataFacade } from '../../../../../src/renderer/src/services/unifiedData/UnifiedDataFacade';

describe('UnifiedDataFacade — in-flight GET dedup', () => {
  let facade: UnifiedDataFacade;

  beforeEach(() => {
    vi.clearAllMocks();
    facade = new UnifiedDataFacade();
  });

  it('collapses two concurrent identical GET queries into one router call', async () => {
    let resolveGet!: (value: unknown) => void;
    mockGet.mockReturnValue(
      new Promise((resolve) => {
        resolveGet = resolve;
      })
    );

    const query = {
      entityType: 'company',
      operation: 'get',
      id: 'co-1',
    } as const;

    const p1 = facade.query(query);
    const p2 = facade.query(query);

    // Both callers issued their query before the router call resolved.
    expect(mockGet).toHaveBeenCalledTimes(1);

    resolveGet({ success: true, data: { id: 'co-1', name: 'Acme' } });

    const [r1, r2] = await Promise.all([p1, p2]);

    expect(r1).toEqual(
      expect.objectContaining({ success: true, data: { id: 'co-1', name: 'Acme' } })
    );
    expect(r2).toEqual(
      expect.objectContaining({ success: true, data: { id: 'co-1', name: 'Acme' } })
    );
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('issues a fresh router call for a GET that starts after the previous one settled', async () => {
    mockGet.mockResolvedValue({ success: true, data: { id: 'co-1' } });

    const query = {
      entityType: 'company',
      operation: 'get',
      id: 'co-1',
    } as const;

    await facade.query(query);
    await facade.query(query);

    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it('does not dedup two concurrent identical mutations', async () => {
    mockCreate.mockResolvedValue({ success: true, data: { id: 'new-1' } });

    const query = {
      entityType: 'company',
      operation: 'create',
      data: { name: 'Acme' },
    } as const;

    await Promise.all([facade.query(query), facade.query(query)]);

    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it('keys dedup by the full cache key — different ids are not conflated', async () => {
    mockGet.mockImplementation(async ({ id }: { id: string }) => ({
      success: true,
      data: { id },
    }));

    const [r1, r2] = await Promise.all([
      facade.query({ entityType: 'company', operation: 'get', id: 'a' }),
      facade.query({ entityType: 'company', operation: 'get', id: 'b' }),
    ]);

    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(r1.data).toEqual({ id: 'a' });
    expect(r2.data).toEqual({ id: 'b' });
  });

  it('clears the pending entry on failure so a later retry issues a new router call', async () => {
    mockGet
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ success: true, data: { id: 'co-1' } });

    const query = {
      entityType: 'company',
      operation: 'get',
      id: 'co-1',
    } as const;

    const failed = await facade.query(query);
    expect(failed.success).toBe(false);

    const retried = await facade.query(query);
    expect(retried.success).toBe(true);
    expect(mockGet).toHaveBeenCalledTimes(2);
  });
});
