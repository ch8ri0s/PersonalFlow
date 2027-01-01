// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Stub `electron` BEFORE importing the SUT — `preload/search.ts` imports
// from 'electron' at module-init time.
const invokeMock = vi.fn();
vi.mock('electron', () => ({
  ipcRenderer: {
    invoke: (...args: unknown[]) => invokeMock(...args),
  },
}));

import { searchAPI } from '../../../src/main/preload/search';

describe('preload search.hybrid translator', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue({ success: true, data: [] });
  });

  it('emits only `query` when no options are passed (no defaulting on bridge side)', async () => {
    await searchAPI.hybrid('q');
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock).toHaveBeenCalledWith('kg:search:hybrid', { query: 'q' });
  });

  it('renames every present option to its snake_case sibling', async () => {
    await searchAPI.hybrid('q', {
      entityTypes: ['Contact'],
      topK: 7,
      candidateMultiplier: 4,
      rrfK: 50,
      headingBoost: 0.1,
      mmrLambda: 0.5,
      similarityThreshold: 0.6,
    });
    expect(invokeMock).toHaveBeenCalledWith('kg:search:hybrid', {
      query: 'q',
      entity_types: ['Contact'],
      top_k: 7,
      candidate_multiplier: 4,
      rrf_k: 50,
      heading_boost: 0.1,
      mmr_lambda: 0.5,
      similarity_threshold: 0.6,
    });
  });

  it('drops absent options entirely — never emits `null` or `undefined` for missing keys', async () => {
    await searchAPI.hybrid('q', { topK: 5 });
    const payload = invokeMock.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(payload).toEqual({ query: 'q', top_k: 5 });
    // Defensive: no other keys present at all.
    expect(Object.keys(payload).sort((a, b) => a.localeCompare(b))).toEqual([
      'query',
      'top_k',
    ]);
  });
});

describe('preload intro-path helpers (Story 95.4)', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue({ success: true, data: {} });
  });

  it('findPath starts from the target, depth 4 by default', async () => {
    await searchAPI.findPath('to-id');
    expect(invokeMock).toHaveBeenCalledWith('kg:search:findPath', {
      from_entity_id: undefined,
      to_entity_id: 'to-id',
      max_depth: 4,
    });
    await searchAPI.findPath('to-id', 'from-id', 2);
    expect(invokeMock).toHaveBeenLastCalledWith('kg:search:findPath', {
      from_entity_id: 'from-id',
      to_entity_id: 'to-id',
      max_depth: 2,
    });
  });

  it('findAllPaths defaults to depth 4 and 5 paths', async () => {
    await searchAPI.findAllPaths('to-id');
    expect(invokeMock).toHaveBeenCalledWith('kg:search:findAllPaths', {
      from_entity_id: undefined,
      to_entity_id: 'to-id',
      max_depth: 4,
      max_paths: 5,
    });
    await searchAPI.findAllPaths('to-id', 'from-id', 3, 2);
    expect(invokeMock).toHaveBeenLastCalledWith('kg:search:findAllPaths', {
      from_entity_id: 'from-id',
      to_entity_id: 'to-id',
      max_depth: 3,
      max_paths: 2,
    });
  });
});
