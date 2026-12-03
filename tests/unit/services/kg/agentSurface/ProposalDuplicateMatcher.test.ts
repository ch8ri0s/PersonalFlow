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

interface Fixture {
  /** findDuplicates hits. */
  hits?: unknown[];
  /** Contacts the last-name query returns. */
  sameLastName?: unknown[];
  /** Companies by domain → incoming relations → contacts. */
  companies?: Record<string, { id: string; name: string }>;
  /** Story 77.4: companies by exact name (no domain). */
  companiesByName?: Record<string, { id: string; name: string }>;
  worksAt?: Record<string, Array<{ from: string; current?: unknown }>>;
  contacts?: Record<string, unknown>;
  /** Ids the agent may see (default: every id). */
  visible?: string[];
}

function build(fixture: Fixture | unknown[] = {}, visibleArg?: string[]) {
  const f: Fixture = Array.isArray(fixture)
    ? { hits: fixture, visible: visibleArg }
    : fixture;
  const visibleOk = (id: string) => !f.visible || f.visible.includes(id);
  const duplicateSearch = {
    findDuplicates: vi
      .fn()
      .mockResolvedValue({ success: true, data: f.hits ?? [] }),
    findCompanyByDomain: vi.fn(async (domain: string) => {
      const c = f.companies?.[domain];
      return {
        success: true,
        data: c
          ? [{ id: c.id, type: 'Company', properties: { name: c.name } }]
          : [],
      };
    }),
  };
  const reads = {
    filterInScope: vi.fn(
      async (_s: unknown, ids: readonly string[]) =>
        new Set(ids.filter(visibleOk))
    ),
    queryEntities: vi.fn(async (_s: unknown, filters: any) => {
      if (filters?.type === 'Company') {
        const c = f.companiesByName?.[filters.properties?.name];
        return {
          success: true,
          data: {
            entities: c
              ? [{ id: c.id, type: 'Company', properties: { name: c.name } }]
              : [],
            total: 0,
          },
        };
      }
      return {
        success: true,
        data: {
          entities: (f.sameLastName ?? []).map((h: any) => h.entity),
          total: 0,
        },
      };
    }),
    getEntityRelations: vi.fn(async (_s: unknown, companyId: string) => ({
      success: true,
      data: (f.worksAt?.[companyId] ?? []).map((r, i) => ({
        id: `rel-${i}`,
        from_entity_id: r.from,
        to_entity_id: companyId,
        relation_type: 'works_at',
        properties: { is_current: r.current ?? true },
      })),
    })),
    getEntities: vi.fn(async (_s: unknown, ids: readonly string[]) =>
      ids
        .filter(visibleOk)
        .map((id) => (f.contacts?.[id] as any)?.entity)
        .filter(Boolean)
    ),
  };
  const matcher = new UnifiedDedupMatcher();
  return {
    duplicateSearch,
    reads,
    sut: new ProposalDuplicateMatcher({
      duplicateSearch: duplicateSearch as any,
      matcher,
      reads: reads as any,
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

  // ── Widened recall (renegotiated 2026-11-27) ──────────────────────────

  const JOHN_AT_ACME = contact('c-john', {
    first_name: 'John',
    last_name: 'Smith',
  });

  it('matrix: near-duplicate, same company — a variant working at the inferred company flags', async () => {
    const { sut, duplicateSearch, reads } = build({
      companies: { 'acme.ch': { id: 'co-acme', name: 'Acme' } },
      worksAt: { 'co-acme': [{ from: 'c-john' }] },
      contacts: { 'c-john': JOHN_AT_ACME },
    });
    await expect(
      sut.findPossibleDuplicate(scope, {
        email: 'jon@acme.ch',
        first_name: 'Jon',
        last_name: 'Smith',
        company: 'Acme',
        company_domain: 'acme.ch',
      })
    ).resolves.toBe('c-john');
    expect(duplicateSearch.findCompanyByDomain).toHaveBeenCalledWith('acme.ch');
    expect(reads.getEntityRelations).toHaveBeenCalledWith(
      scope,
      'co-acme',
      'incoming'
    );
  });

  it('matrix: same name, new address — found through the last-name recall', async () => {
    const { sut, reads } = build({
      sameLastName: [
        contact('c-john', { first_name: 'John', last_name: 'Smith' }),
      ],
    });
    await expect(
      sut.findPossibleDuplicate(scope, {
        email: 'john@new.ch',
        first_name: 'John',
        last_name: 'Smith',
        company: 'New',
        company_domain: 'new.ch',
      })
    ).resolves.toBe('c-john');
    expect(reads.queryEntities).toHaveBeenCalledWith(
      scope,
      expect.objectContaining({
        type: 'Contact',
        properties: { last_name: 'Smith' },
      }),
      expect.objectContaining({ limit: expect.any(Number) })
    );
  });

  it('matrix: variant, no shared company — recalled by last name but scored no_match', async () => {
    const { sut } = build({
      sameLastName: [
        contact('c-john', {
          first_name: 'John',
          last_name: 'Smith',
          email: 'john@old.example',
        }),
      ],
    });
    await expect(
      sut.findPossibleDuplicate(scope, {
        email: 'jon@gmail.com',
        first_name: 'Jon',
        last_name: 'Smith',
      })
    ).resolves.toBeNull();
  });

  it('ignores a former employee of the inferred company', async () => {
    const { sut } = build({
      companies: { 'acme.ch': { id: 'co-acme', name: 'Acme' } },
      worksAt: { 'co-acme': [{ from: 'c-john', current: false }] },
      contacts: { 'c-john': JOHN_AT_ACME },
    });
    await expect(
      sut.findPossibleDuplicate(scope, {
        email: 'jon@acme.ch',
        first_name: 'Jon',
        last_name: 'Smith',
        company: 'Acme',
        company_domain: 'acme.ch',
      })
    ).resolves.toBeNull();
  });

  it('never matches a hidden contact found by the widened recalls', async () => {
    const { sut } = build({
      sameLastName: [SECRET_JOHN],
      companies: { 'acme.ch': { id: 'co-acme', name: 'Acme' } },
      worksAt: { 'co-acme': [{ from: 'c-secret' }] },
      contacts: { 'c-secret': SECRET_JOHN },
      visible: [],
    });
    await expect(
      sut.findPossibleDuplicate(scope, { ...JON, company_domain: 'acme.ch' })
    ).resolves.toBeNull();
  });

  it('de-duplicates a contact found by several recalls and caps the pool', async () => {
    const many = Array.from({ length: 40 }, (_, i) =>
      contact(`c-${i}`, { first_name: 'X', last_name: 'Smith' })
    );
    const { sut } = build({
      hits: [JOHN, ...many],
      sameLastName: [JOHN],
    });
    const scorePair = vi.spyOn(UnifiedDedupMatcher.prototype, 'scorePair');
    scorePair.mockClear();
    await sut.findPossibleDuplicate(scope, JON);
    const ids = scorePair.mock.calls.map((c) => (c[2] as any).bId);
    scorePair.mockRestore();
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(25);
  });

  it('hidden duplicate hits cannot fill the cap and push out an in-scope company candidate', async () => {
    const hidden = Array.from({ length: 25 }, (_, i) =>
      contact(`h-${i}`, { first_name: 'Jon', last_name: 'Smith' })
    );
    const { sut } = build({
      hits: hidden,
      companies: { 'acme.ch': { id: 'co-acme', name: 'Acme' } },
      worksAt: { 'co-acme': [{ from: 'c-john' }] },
      contacts: { 'c-john': JOHN_AT_ACME },
      visible: ['c-john'],
    });
    await expect(
      sut.findPossibleDuplicate(scope, {
        email: 'jon@acme.ch',
        first_name: 'Jon',
        last_name: 'Smith',
        company: 'Acme',
        company_domain: 'acme.ch',
      })
    ).resolves.toBe('c-john');
  });

  it('skips the last-name recall when the name contains %', async () => {
    const { sut, reads } = build();
    await sut.findPossibleDuplicate(scope, { ...JON, last_name: 'Sm%' });
    expect(reads.queryEntities).not.toHaveBeenCalledWith(
      scope,
      expect.objectContaining({ type: 'Contact' }),
      expect.anything()
    );
  });

  // ── Story 77.4: add-contact without an email ──────────────────────────

  it('matrix: no email — a variant working at the named company flags (company recalled by name)', async () => {
    const { sut, duplicateSearch, reads } = build({
      companiesByName: { Acme: { id: 'co-acme', name: 'Acme' } },
      worksAt: { 'co-acme': [{ from: 'c-john' }] },
      contacts: { 'c-john': JOHN_AT_ACME },
    });
    await expect(
      sut.findPossibleDuplicate(scope, {
        first_name: 'Jon',
        last_name: 'Smith',
        company: 'Acme',
      })
    ).resolves.toBe('c-john');
    expect(duplicateSearch.findCompanyByDomain).not.toHaveBeenCalled();
    expect(reads.queryEntities).toHaveBeenCalledWith(
      scope,
      {
        type: 'Company',
        properties: { name: 'Acme' },
        strict_properties: true,
      },
      expect.anything()
    );
    expect(duplicateSearch.findDuplicates).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: expect.objectContaining({ email: undefined }),
      })
    );
  });

  it('a domain wins over the name: no company-name recall when the proposal has a domain', async () => {
    const { sut, reads } = build({
      companies: { 'acme.ch': { id: 'co-acme', name: 'Acme' } },
    });
    await sut.findPossibleDuplicate(scope, {
      ...JON,
      company_domain: 'acme.ch',
    });
    expect(reads.queryEntities).not.toHaveBeenCalledWith(
      scope,
      expect.objectContaining({ type: 'Company' }),
      expect.anything()
    );
  });

  it('a public-domain hint with an email (propose-contact / propose-batch) runs no company-name recall', async () => {
    const { sut, reads, duplicateSearch } = build({
      companiesByName: { Acme: { id: 'co-acme', name: 'Acme' } },
    });
    // JON carries an email and a company hint, but no corporate domain.
    await sut.findPossibleDuplicate(scope, JON);
    expect(reads.queryEntities).not.toHaveBeenCalledWith(
      scope,
      expect.objectContaining({ type: 'Company' }),
      expect.anything()
    );
    expect(duplicateSearch.findCompanyByDomain).not.toHaveBeenCalled();
  });

  it('skips the company-name recall when the name contains %', async () => {
    const { sut, reads } = build();
    const { email: _email, ...noEmail } = JON;
    await sut.findPossibleDuplicate(scope, { ...noEmail, company: 'Ac%' });
    expect(reads.queryEntities).not.toHaveBeenCalledWith(
      scope,
      expect.objectContaining({ type: 'Company' }),
      expect.anything()
    );
  });

  it('skips the company recall without a domain', async () => {
    const { sut, duplicateSearch } = build();
    await sut.findPossibleDuplicate(scope, JON);
    expect(duplicateSearch.findCompanyByDomain).not.toHaveBeenCalled();
  });
});
