// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { KgJobChangeContextReader } from '../../../../../../src/services/kg/workflows/email-metadata/KgJobChangeContextReader';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';

/**
 * Story 55.6 (company→domain upgrade) — the reader derives the employer domain
 * anchor from the current employer Company's `properties.domain`, falling back
 * to a bare domain extracted from `properties.website`. Verified against a
 * mocked `IDatabaseAccess.get` (no DB / native module).
 */

function makeReader(
  cacheRow: Record<string, unknown> | undefined,
  companyProps: Record<string, unknown> | null | undefined
): KgJobChangeContextReader {
  const get = vi.fn(async (sql: string) => {
    if (sql.includes('contact_list_cache')) return cacheRow;
    if (sql.includes('FROM entities')) {
      return companyProps === undefined
        ? undefined
        : {
            properties:
              companyProps === null ? null : JSON.stringify(companyProps),
          };
    }
    return undefined;
  });
  return new KgJobChangeContextReader({ get } as unknown as IDatabaseAccess);
}

const cache = {
  current_company: 'OldCo',
  current_company_id: 'company-old',
};

describe('KgJobChangeContextReader (company→domain)', () => {
  it('returns null when the contact has no cache row', async () => {
    const reader = makeReader(undefined, null);
    expect(await reader.getContactJobContext('c-1')).toBeNull();
  });

  it('uses properties.domain when present (normalized)', async () => {
    const reader = makeReader(cache, { domain: 'https://www.OldCo.com/about' });
    const ctx = await reader.getContactJobContext('c-1');
    expect(ctx?.employer_domains).toEqual(['oldco.com']);
    expect(ctx?.current_company).toBe('OldCo');
  });

  it('falls back to properties.website when domain is absent', async () => {
    const reader = makeReader(cache, { website: 'https://oldco.io/' });
    const ctx = await reader.getContactJobContext('c-1');
    expect(ctx?.employer_domains).toEqual(['oldco.io']);
  });

  it('surfaces BOTH domain and website (deduped) when they differ', async () => {
    const reader = makeReader(cache, {
      domain: 'oldco.com',
      website: 'https://www.oldco.io',
    });
    const ctx = await reader.getContactJobContext('c-1');
    expect(new Set(ctx?.employer_domains)).toEqual(
      new Set(['oldco.com', 'oldco.io'])
    );
  });

  it('returns empty employer_domains when the company has neither domain nor website (name only)', async () => {
    const reader = makeReader(cache, { name: 'OldCo' });
    const ctx = await reader.getContactJobContext('c-1');
    expect(ctx?.employer_domains).toEqual([]);
  });

  it('returns empty employer_domains when there is no current company', async () => {
    const reader = makeReader(
      { current_company: null, current_company_id: null },
      undefined
    );
    const ctx = await reader.getContactJobContext('c-1');
    expect(ctx?.employer_domains).toEqual([]);
  });

  it('degrades to empty on a malformed properties blob (no throw)', async () => {
    const get = vi.fn(async (sql: string) =>
      sql.includes('contact_list_cache')
        ? cache
        : { properties: '{not valid json' }
    );
    const reader = new KgJobChangeContextReader({
      get,
    } as unknown as IDatabaseAccess);
    const ctx = await reader.getContactJobContext('c-1');
    expect(ctx?.employer_domains).toEqual([]);
  });
});
