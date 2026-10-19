// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 — RelationshipScoreService unit seams (stub repository):
 * per-contact failure isolation in the nightly page, and read pass-throughs.
 */
import { describe, it, expect, vi } from 'vitest';
import { RelationshipScoreService } from '../../../../../src/services/kg/relationship/RelationshipScoreService';

const facts = {
  last_interaction_at: null,
  interactions_12m: 0,
  has_email_12m: false,
  has_calendar_12m: false,
  meetings: [],
};

function makeRepo(failFor: string | null) {
  return {
    upsert: vi.fn(),
    get: vi.fn().mockReturnValue(null),
    list: vi.fn().mockReturnValue([]),
    contactExists: vi.fn().mockReturnValue(true),
    listContactIdsAfter: vi.fn().mockReturnValue(['a', 'b', 'c']),
    getScoringFacts: vi.fn((id: string) => {
      if (id === failFor) throw new Error('corrupt row');
      return facts;
    }),
  };
}

describe('RelationshipScoreService', () => {
  it('a failing contact does not abort the page; the rest are stored', () => {
    const repo = makeRepo('b');
    const s = new RelationshipScoreService({ repository: repo, now: () => 1 });
    const page = s.recomputePage({ after_id: null, limit: 500 });
    expect(page).toEqual({ processed: 3, last_id: 'c', failed: 1 });
    expect(repo.upsert).toHaveBeenCalledTimes(2);
  });

  it('get and list pass through', () => {
    const repo = makeRepo(null);
    const s = new RelationshipScoreService({ repository: repo });
    expect(s.get('x')).toEqual({ success: true, data: null });
    expect(s.list(['x'])).toEqual({ success: true, data: [] });
    expect(repo.list).toHaveBeenCalledWith(['x']);
  });
});
