// SPDX-License-Identifier: EUPL-1.2
/**
 * `findMergeCandidates` — the body moved out of
 * `EntityMergeService.findMergeCandidates` (its happy paths are covered by
 * EntityMergeService.test.ts); these pin the three failure branches.
 */
import { describe, it, expect, vi } from 'vitest';
import { findMergeCandidates } from '../../../../../../src/services/kg/workflows/merge/findMergeCandidates';
import { ValidationError } from '../../../../../../src/utils/errors';

const contact = { id: 'c-1', type: 'Contact', properties: {} };

function makeDeps(overrides: {
  getEntity?: unknown;
  getEntitiesByType?: unknown;
  findDuplicatesFlat?: unknown;
}) {
  return {
    entityService: {
      getEntity: vi
        .fn()
        .mockResolvedValue(
          overrides.getEntity ?? { success: true, data: contact }
        ),
      getEntitiesByType: vi
        .fn()
        .mockResolvedValue(
          overrides.getEntitiesByType ?? { success: true, data: [contact] }
        ),
    },
    deduplicationService: {
      findDuplicatesFlat: vi
        .fn()
        .mockResolvedValue(
          overrides.findDuplicatesFlat ?? { success: true, data: [] }
        ),
    },
  } as never;
}

describe('findMergeCandidates', () => {
  it('throws a ValidationError when the entity does not exist', async () => {
    const deps = makeDeps({ getEntity: { success: true, data: null } });

    await expect(findMergeCandidates(deps, 'c-1', 0.8)).rejects.toBeInstanceOf(
      ValidationError
    );
  });

  it('throws a DatabaseError when the candidate pool cannot be loaded', async () => {
    const deps = makeDeps({
      getEntitiesByType: { success: false, error: 'db locked' },
    });

    await expect(findMergeCandidates(deps, 'c-1', 0.8)).rejects.toThrow(
      'Failed to load candidate pool: db locked'
    );
  });

  it('throws a DatabaseError when duplicate finding fails', async () => {
    const deps = makeDeps({
      findDuplicatesFlat: { success: false, error: 'matcher down' },
    });

    await expect(findMergeCandidates(deps, 'c-1', 0.8)).rejects.toThrow(
      'Failed to find duplicates: matcher down'
    );
  });

  it('returns an empty list when duplicate finding returns no data', async () => {
    const deps = makeDeps({ findDuplicatesFlat: { success: true } });

    await expect(findMergeCandidates(deps, 'c-1', 0.8)).resolves.toEqual([]);
  });
});
