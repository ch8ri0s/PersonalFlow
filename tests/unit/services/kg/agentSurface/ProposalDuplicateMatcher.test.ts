// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — ProposalDuplicateMatcher: recall through the duplicate search,
 * scope every candidate, score each with the one-engine matcher, flag the
 * best pair at or above the review band.
 */
import { describe, it, expect, vi } from 'vitest';
import { ProposalDuplicateMatcher } from '../../../../../src/services/kg/agentSurface/ProposalDuplicateMatcher';
import { UnifiedDedupMatcher } from '../../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { DEFAULT_DEDUP_CONFIG } from '../../../../../src/services/kg/workflows/deduplication/config/DeduplicationConfig';

const scope = { token: 'scope' } as any;

function contact(id: string, properties: Record<string, unknown>) {
  return { entity: { id, type: 'Contact', properties } };
}

const JOHN = contact('c-john', {
  email: 'john@acme.ch',
  first_name: 'John',
  last_name: 'Smith',
  company: 'Acme',
});
const SECRET_JOHN = contact('c-secret', {
  email: 'jsmith@acme.ch',
  first_name: 'John',
  last_name: 'Smith',
  company: 'Acme',
});
const GRACE = contact('c-grace', {
  email: 'grace@navy.example',
  first_name: 'Grace',
  last_name: 'Hopper',
});

function build(
  hits: unknown[],
  visible: string[] = hits.map((h: any) => h.entity.id)
) {
  const duplicateSearch = {
    findDuplicates: vi.fn().mockResolvedValue({ success: true, data: hits }),
  };
  const reads = {
    filterInScope: vi.fn(
      async (_s: unknown, ids: readonly string[]) =>
        new Set(ids.filter((id) => visible.includes(id)))
    ),
  };
  const matcher = new UnifiedDedupMatcher();
  return {
    duplicateSearch,
    reads,
    sut: new ProposalDuplicateMatcher({
      duplicateSearch: duplicateSearch as any,
      matcher,
      reads,
    }),
  };
}

const JON = {
  email: 'jon@new.example',
  first_name: 'Jon',
  last_name: 'Smith',
  company: 'Acme',
};

describe('ProposalDuplicateMatcher', () => {
  it('flags a review-band near-duplicate with its id', async () => {
    const { sut } = build([JOHN]);
    await expect(sut.findPossibleDuplicate(scope, JON)).resolves.toBe('c-john');
  });

  it('recalls with the review threshold from DeduplicationConfig', async () => {
    const { sut, duplicateSearch } = build([]);
    await sut.findPossibleDuplicate(scope, JON);
    expect(duplicateSearch.findDuplicates).toHaveBeenCalledWith(
      expect.objectContaining({
        entity_type: 'Contact',
        similarity_threshold: DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold,
        properties: expect.objectContaining({ email: 'jon@new.example' }),
      })
    );
  });

  it('returns null when every candidate scores no_match', async () => {
    const { sut } = build([GRACE]);
    await expect(sut.findPossibleDuplicate(scope, JON)).resolves.toBeNull();
  });

  it('never matches a candidate outside the agent scope (Sensitive)', async () => {
    const { sut, reads } = build([SECRET_JOHN], []);
    await expect(sut.findPossibleDuplicate(scope, JON)).resolves.toBeNull();
    expect(reads.filterInScope).toHaveBeenCalledWith(scope, ['c-secret']);
  });

  it('flags the visible match when the hidden one would score higher', async () => {
    const { sut } = build([SECRET_JOHN, JOHN], ['c-john']);
    await expect(sut.findPossibleDuplicate(scope, JON)).resolves.toBe('c-john');
  });

  it('skips the scope read when there is no candidate', async () => {
    const { sut, reads } = build([]);
    await expect(sut.findPossibleDuplicate(scope, JON)).resolves.toBeNull();
    expect(reads.filterInScope).not.toHaveBeenCalled();
  });

  it('throws when the search fails, so the caller queues unflagged', async () => {
    const { sut, duplicateSearch } = build([]);
    duplicateSearch.findDuplicates.mockResolvedValue({
      success: false,
      error: 'boom',
    });
    await expect(sut.findPossibleDuplicate(scope, JON)).rejects.toThrow('boom');
  });
});
