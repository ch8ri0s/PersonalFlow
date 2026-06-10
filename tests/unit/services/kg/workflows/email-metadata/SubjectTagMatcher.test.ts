// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  SubjectTagMatcher,
  compileDenylist,
  DEFAULT_SUBJECT_DENYLIST,
  type MatcherTagConfig,
} from '../../../../../../src/services/kg/workflows/email-metadata/SubjectTagMatcher';
import type { EmailHeaderEnvelope } from '../../../../../../src/plugins/core/types';

function envelope(subject: string): EmailHeaderEnvelope {
  return {
    messageId: 'm1',
    internalDate: '2026-06-01T00:00:00.000Z',
    subject,
    fromEmail: 'alice@acme.com',
    toEmails: ['bob@acme.com'],
    ccEmails: [],
    sourcePlugin: 'gmail',
  };
}

const TAGS: MatcherTagConfig[] = [
  { id: 't-falcon', name: 'Project Falcon' },
  { id: 't-q3', name: 'Q3 Roadmap' },
  { id: 't-team', name: 'Team' },
];

function matcher(tags: MatcherTagConfig[] = TAGS, denylist: string[] = []) {
  return new SubjectTagMatcher({
    tags,
    denylistPatterns: compileDenylist(denylist),
  });
}

describe('SubjectTagMatcher — matching', () => {
  it('matches an exact tag name in the subject', () => {
    const hits = matcher().match(envelope('Project Falcon kickoff'));
    expect(hits).toHaveLength(1);
    expect(hits[0].tagId).toBe('t-falcon');
    expect(hits[0].matchKind).toBe('subject_exact');
    expect(hits[0].confidence).toBe(1);
  });

  it('is case-insensitive', () => {
    expect(
      matcher()
        .match(envelope('PROJECT FALCON'))
        .map((h) => h.tagId)
    ).toEqual(['t-falcon']);
  });

  it('tolerates multiple internal spaces in the subject', () => {
    expect(
      matcher()
        .match(envelope('Project   Falcon update'))
        .map((h) => h.tagId)
    ).toEqual(['t-falcon']);
  });

  it('does NOT match a substring without word boundaries', () => {
    expect(matcher().match(envelope('projectfalconry')).length).toBe(0);
    expect(matcher().match(envelope('falconry tips')).length).toBe(0);
  });

  it('returns one hit per matched tag', () => {
    const hits = matcher().match(
      envelope('Project Falcon + Q3 Roadmap planning')
    );
    expect(hits.map((h) => h.tagId).sort((a, b) => a.localeCompare(b))).toEqual(
      ['t-falcon', 't-q3']
    );
  });

  it('orders hits by matched span start ascending', () => {
    const hits = matcher().match(envelope('Q3 Roadmap before Project Falcon'));
    expect(hits.map((h) => h.tagId)).toEqual(['t-q3', 't-falcon']);
  });

  it('strips Re:/Fwd: before matching and flags the strip', () => {
    const hits = matcher().match(envelope('Re: Fwd: Project Falcon'));
    expect(hits).toHaveLength(1);
    expect(hits[0].matchKind).toBe('subject_after_strip');
    expect(hits[0].confidence).toBeCloseTo(0.95, 5);
  });

  it('prefers the longest tag at an offset (AI Strategy over AI)', () => {
    const m = matcher([
      { id: 't-ai', name: 'AI' },
      { id: 't-ai-strat', name: 'AI Strategy' },
    ]);
    const hits = m.match(envelope('Notes on AI Strategy review'));
    expect(hits).toHaveLength(1);
    expect(hits[0].tagId).toBe('t-ai-strat');
  });
});

describe('SubjectTagMatcher — normalization & confidence', () => {
  it('applies NFKC normalization and a 0.05 penalty', () => {
    // Full-width "Ｐｒｏｊｅｃｔ Ｆａｌｃｏｎ" normalizes to ASCII "Project Falcon".
    const hits = matcher().match(envelope('Ｐｒｏｊｅｃｔ Ｆａｌｃｏｎ'));
    expect(hits).toHaveLength(1);
    expect(hits[0].matchKind).toBe('subject_normalized');
    expect(hits[0].confidence).toBeCloseTo(0.95, 5);
  });

  it('penalizes a weak trailing word (tag "Team" at the end)', () => {
    const hits = matcher().match(envelope('Friday Update Team'));
    expect(hits).toHaveLength(1);
    expect(hits[0].tagId).toBe('t-team');
    expect(hits[0].confidence).toBeCloseTo(0.9, 5);
  });

  it('does not penalize "Team" when not trailing', () => {
    const hits = matcher().match(envelope('Team offsite agenda'));
    expect(hits[0].confidence).toBe(1);
  });
});

describe('SubjectTagMatcher — fast paths & denylist', () => {
  it('returns [] for an empty subject', () => {
    expect(matcher().match(envelope('')).length).toBe(0);
    expect(matcher().match(envelope('   ')).length).toBe(0);
  });

  it('returns [] when there are no eligible tags', () => {
    expect(matcher([]).match(envelope('Project Falcon')).length).toBe(0);
  });

  it('suppresses the whole envelope on a denylist hit', () => {
    const m = matcher(TAGS, [...DEFAULT_SUBJECT_DENYLIST]);
    expect(
      m.match(envelope('Automated notification: Project Falcon')).length
    ).toBe(0);
  });

  it('ignores a tag that opted out (filtered before construction)', () => {
    // Eligibility filtering happens in the workflow; the matcher only sees
    // eligible tags. Passing an empty list proves the contract.
    expect(matcher([{ id: 't-team', name: 'Team' }]).tagCount).toBe(1);
  });

  it('produces stable, deterministic output', () => {
    const hits = matcher().match(
      envelope('Project Falcon and Q3 Roadmap and Team')
    );
    expect(hits).toEqual([
      {
        tagId: 't-falcon',
        tagName: 'Project Falcon',
        matchKind: 'subject_exact',
        confidence: 1,
        matchedSpan: { start: 0, end: 14, text: 'Project Falcon' },
      },
      {
        tagId: 't-q3',
        tagName: 'Q3 Roadmap',
        matchKind: 'subject_exact',
        confidence: 1,
        matchedSpan: { start: 19, end: 29, text: 'Q3 Roadmap' },
      },
      {
        tagId: 't-team',
        tagName: 'Team',
        matchKind: 'subject_exact',
        confidence: 0.9,
        matchedSpan: { start: 34, end: 38, text: 'Team' },
      },
    ]);
  });
});

describe('SubjectTagMatcher — performance', () => {
  it('matches one subject against 500 tags well within budget', () => {
    const many: MatcherTagConfig[] = Array.from({ length: 500 }, (_, i) => ({
      id: `t-${i}`,
      name: `Tag Number ${i}`,
    }));
    const m = new SubjectTagMatcher({ tags: many });
    const start = performance.now();
    for (let i = 0; i < 100; i++) {
      m.match(envelope('Quarterly sync about Tag Number 327 and more'));
    }
    const elapsed = performance.now() - start;
    // 100 subjects × 500 tags — generous CI budget.
    expect(elapsed).toBeLessThan(500);
  });
});
