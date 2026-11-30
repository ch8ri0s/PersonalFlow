// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — approval looks an unmatched company up (by domain, then by
 * name) before it creates one. `findExistingCompany` and the contact
 * applier's company step, with a mocked company search.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  SUGGESTION_APPLIERS,
  findExistingCompany,
  type ApplierContext,
} from '../../../../../../src/services/kg/workflows/suggestionApproval/suggestionAppliers';
import type { CompanyLookupSearch } from '../../../../../../src/services/kg/workflows/suggestionApproval/SuggestionApproval.types';

function search(
  opts: {
    byDomain?: Array<{ id: string }>;
    byName?: Array<{ id: string; name: string }>;
  } = {}
) {
  return {
    findCompanyByDomain: vi.fn(async () => ({
      success: true,
      data: (opts.byDomain ?? []) as never,
    })),
    fullTextSearch: vi.fn(async () => ({
      success: true,
      data: (opts.byName ?? []).map((c) => ({
        entity: { id: c.id, type: 'Company', properties: { name: c.name } },
      })) as never,
    })),
  } satisfies CompanyLookupSearch;
}

describe('findExistingCompany (Story 77.2)', () => {
  it('returns undefined without a search or a company name', async () => {
    expect(
      await findExistingCompany(undefined, {
        company_name: 'Acme',
        confidence: 0.5,
      })
    ).toBeUndefined();
    const s = search({ byDomain: [{ id: 'company-acme' }] });
    expect(
      await findExistingCompany(s, { company_name: '', confidence: 0.5 })
    ).toBeUndefined();
    expect(s.findCompanyByDomain).not.toHaveBeenCalled();
  });

  it('matches by domain first', async () => {
    const s = search({ byDomain: [{ id: 'company-acme' }] });
    const id = await findExistingCompany(s, {
      company_name: 'Acme SA',
      domain: 'acme.ch',
      confidence: 0.7,
    });
    expect(id).toBe('company-acme');
    expect(s.findCompanyByDomain).toHaveBeenCalledWith('acme.ch');
    expect(s.fullTextSearch).not.toHaveBeenCalled();
  });

  it('skips the domain lookup without a domain and matches by name', async () => {
    const s = search({
      byDomain: [{ id: 'company-empty-domain' }],
      byName: [{ id: 'company-globex', name: 'Globex' }],
    });
    const id = await findExistingCompany(s, {
      company_name: 'Globex',
      confidence: undefined as never,
    });
    expect(id).toBe('company-globex');
    expect(s.findCompanyByDomain).not.toHaveBeenCalled();
    expect(s.fullTextSearch).toHaveBeenCalledWith('Globex', ['Company']);
  });

  it('returns undefined when neither domain nor name matches', async () => {
    const s = search({ byName: [{ id: 'company-other', name: 'Initech' }] });
    expect(
      await findExistingCompany(s, {
        company_name: 'Globex',
        domain: 'globex.com',
        confidence: 0.5,
      })
    ).toBeUndefined();
    expect(s.findCompanyByDomain).toHaveBeenCalledWith('globex.com');
  });
});

let nextId = 0;
const ok = (type: string) => ({
  success: true,
  data: { id: `${type}-${++nextId}`, type },
});

function context(opts: {
  company: Record<string, unknown>;
  companySearch?: CompanyLookupSearch;
}) {
  const createEntity = vi.fn(async (type: string) => ok(type));
  const createRelation = vi.fn(async (o: { type: string }) => ok(o.type));
  const db = {
    beginTransaction: vi.fn(),
    commitTransaction: vi.fn(),
    rollbackTransaction: vi.fn(),
  };
  const ctx: ApplierContext = {
    suggestion: {
      id: 's-1',
      suggestionType: 'contact',
      payload: { first_name: 'Ada', company: opts.company },
    } as never,
    user_id: 'u1',
    actor: 'u1',
    db: db as never,
    deps: {
      entityService: { createEntity },
      relationshipService: { createRelation },
      ...(opts.companySearch ? { companySearch: opts.companySearch } : {}),
    } as never,
  };
  return { ctx, createEntity, createRelation };
}

function worksAtTarget(createRelation: ReturnType<typeof vi.fn>): unknown {
  const call = createRelation.mock.calls.find(
    (c) => (c[0] as { type: string }).type === 'works_at'
  );
  return (call?.[0] as { to: string } | undefined)?.to;
}

describe('contact applier company step (Story 77.2)', () => {
  it('links the matched company without a lookup or a create', async () => {
    const s = search();
    const { ctx, createEntity, createRelation } = context({
      company: { company_name: 'Acme', matched_company_id: 'company-acme' },
      companySearch: s,
    });
    await SUGGESTION_APPLIERS.contact(ctx);
    expect(s.findCompanyByDomain).not.toHaveBeenCalled();
    expect(createEntity.mock.calls.map((c) => c[0])).toEqual(['Contact']);
    expect(worksAtTarget(createRelation)).toBe('company-acme');
  });

  it('links an existing company the search finds instead of creating one', async () => {
    const { ctx, createEntity, createRelation } = context({
      company: { company_name: 'Acme', domain: 'acme.ch' },
      companySearch: search({ byDomain: [{ id: 'company-found' }] }),
    });
    const outcome = await SUGGESTION_APPLIERS.contact(ctx);
    expect(createEntity.mock.calls.map((c) => c[0])).toEqual(['Contact']);
    expect(worksAtTarget(createRelation)).toBe('company-found');
    expect(outcome.result.companyEntity).toBeUndefined();
  });

  it('creates the company when the search finds nothing', async () => {
    const { ctx, createEntity, createRelation } = context({
      company: { company_name: 'Newco', domain: 'newco.io' },
      companySearch: search(),
    });
    const outcome = await SUGGESTION_APPLIERS.contact(ctx);
    expect(createEntity).toHaveBeenCalledWith('Company', {
      name: 'Newco',
      domain: 'newco.io',
    });
    const companyId = outcome.result.companyEntity?.id;
    expect(companyId).toMatch(/^Company-\d+$/);
    expect(worksAtTarget(createRelation)).toBe(companyId);
  });
});
