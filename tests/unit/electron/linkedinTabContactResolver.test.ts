// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Unit tests for `resolveLinkedInNavigationTarget` — Story 44.2 Task 3.
 *
 * Pure orchestration test: stub the entity-lookup and hydration deps
 * with in-memory data, assert the resolver's branches. No Electron, no
 * SQLite. The handler-level tests (Task 7.3) cover the channel response
 * shape with these same fixtures.
 */
import { describe, it, expect } from 'vitest';

import {
  CONTACT_NOT_FOUND,
  readCurrentEmployment,
  resolveLinkedInNavigationTarget,
  type LinkedInTabResolverDeps,
} from '../../../src/electron/services/linkedinTabContactResolver';

const FALLBACK_FEED = 'https://www.linkedin.com/feed/';

function makeDeps({
  entity,
  company,
}: {
  entity?: { id: string; properties: Record<string, unknown> } | null;
  company?: { id: string; name: string; is_current: boolean } | null;
}): LinkedInTabResolverDeps {
  return {
    entityService: {
      async getEntity(id: string) {
        if (entity?.id !== id) {
          return { success: true, data: null };
        }
        return { success: true, data: entity as never };
      },
    },
    hydrationService: {
      async getContactRelations(contactIds: string[]) {
        const map = new Map();
        for (const cid of contactIds) {
          map.set(cid, {
            emails: [],
            phones: [],
            meeting_ids: [],
            ...(company ? { company } : {}),
          });
        }
        return { success: true, data: map };
      },
    },
  };
}

describe('resolveLinkedInNavigationTarget', () => {
  it('returns null when the contact cannot be loaded', async () => {
    const deps = makeDeps({ entity: null });
    const result = await resolveLinkedInNavigationTarget('missing-id', deps);
    expect(result).toBeNull();
  });

  it('returns the stored URL when linkedin_url is set', async () => {
    const deps = makeDeps({
      entity: {
        id: 'c1',
        properties: {
          linkedin_url: 'https://www.linkedin.com/in/jane',
          first_name: 'Jane',
          last_name: 'Doe',
        },
      },
    });
    const result = await resolveLinkedInNavigationTarget('c1', deps);
    expect(result).toEqual({
      linkedinUrl: 'https://www.linkedin.com/in/jane',
    });
  });

  it('builds a search query with name + company when no URL is stored', async () => {
    const deps = makeDeps({
      entity: {
        id: 'c1',
        properties: { first_name: 'Jane', last_name: 'Doe' },
      },
      company: { id: 'co1', name: 'Acme Corp', is_current: true },
    });
    const result = await resolveLinkedInNavigationTarget('c1', deps);
    expect(result).toEqual({ searchQuery: 'Jane Doe Acme Corp' });
  });

  it('builds a name-only search query when no company is available', async () => {
    const deps = makeDeps({
      entity: {
        id: 'c1',
        properties: { first_name: 'Jane', last_name: 'Doe' },
      },
      company: null,
    });
    const result = await resolveLinkedInNavigationTarget('c1', deps);
    expect(result).toEqual({ searchQuery: 'Jane Doe' });
  });

  it('builds a first-name-only query when no last name', async () => {
    const deps = makeDeps({
      entity: { id: 'c1', properties: { first_name: 'Jane' } },
      company: null,
    });
    const result = await resolveLinkedInNavigationTarget('c1', deps);
    expect(result).toEqual({ searchQuery: 'Jane' });
  });

  it('builds a last-name-only query when no first name', async () => {
    const deps = makeDeps({
      entity: { id: 'c1', properties: { last_name: 'Doe' } },
      company: null,
    });
    const result = await resolveLinkedInNavigationTarget('c1', deps);
    expect(result).toEqual({ searchQuery: 'Doe' });
  });

  it('builds a company-only search query when only company is known', async () => {
    const deps = makeDeps({
      entity: { id: 'c1', properties: {} },
      company: { id: 'co1', name: 'Acme Corp', is_current: true },
    });
    const result = await resolveLinkedInNavigationTarget('c1', deps);
    expect(result).toEqual({ searchQuery: 'Acme Corp' });
  });

  it('falls back to /feed when no name and no company are available', async () => {
    const deps = makeDeps({
      entity: { id: 'c1', properties: {} },
      company: null,
    });
    const result = await resolveLinkedInNavigationTarget('c1', deps);
    expect(result).toEqual({ linkedinUrl: FALLBACK_FEED });
  });

  it('ignores non-current company employment', async () => {
    const deps = makeDeps({
      entity: { id: 'c1', properties: { first_name: 'Jane' } },
      company: { id: 'co1', name: 'Old Co', is_current: false },
    });
    const result = await resolveLinkedInNavigationTarget('c1', deps);
    expect(result).toEqual({ searchQuery: 'Jane' });
  });

  it('treats whitespace-only properties as missing', async () => {
    const deps = makeDeps({
      entity: {
        id: 'c1',
        properties: {
          linkedin_url: '   ',
          first_name: '   Jane   ',
          last_name: '',
        },
      },
      company: null,
    });
    const result = await resolveLinkedInNavigationTarget('c1', deps);
    expect(result).toEqual({ searchQuery: 'Jane' });
  });

  it('works when hydrationService is null (skips company lookup)', async () => {
    const deps: LinkedInTabResolverDeps = {
      entityService: {
        async getEntity() {
          return {
            success: true,
            data: {
              id: 'c1',
              properties: { first_name: 'Jane', last_name: 'Doe' },
            } as never,
          };
        },
      },
      hydrationService: null,
    };
    const result = await resolveLinkedInNavigationTarget('c1', deps);
    expect(result).toEqual({ searchQuery: 'Jane Doe' });
  });

  it('exports the contact-not-found error code', () => {
    expect(CONTACT_NOT_FOUND).toBe('LINKEDIN_TAB_CONTACT_NOT_FOUND');
  });

  describe('readCurrentEmployment — tiebreak (Story 56.1)', () => {
    it('picks the works_at row with the newer properties.start_date', async () => {
      // Two ACTIVE works_at relations (rare but valid). The tiebreak key is now
      // derived from properties.$.start_date — NOT the dropped valid_from
      // column — so the row started in 2023 must win over the 2019 row.
      const relations = [
        {
          id: 'rel-old',
          from_entity_id: 'contact-1',
          to_entity_id: 'co-old',
          relation_type: 'works_at',
          is_current: true,
          created_at: '2024-01-01T00:00:00Z',
          properties: { start_date: '2019-03-01', job_title: 'Old Role' },
        },
        {
          id: 'rel-new',
          from_entity_id: 'contact-1',
          to_entity_id: 'co-new',
          relation_type: 'works_at',
          is_current: true,
          created_at: '2020-01-01T00:00:00Z',
          properties: { start_date: '2023-08-15', job_title: 'New Role' },
        },
      ];

      const deps = {
        entityService: {
          async getEntity(id: string) {
            const names: Record<string, string> = {
              'co-old': 'Old Company',
              'co-new': 'New Company',
            };
            return {
              success: true,
              data: { id, name: names[id], properties: { name: names[id] } },
            } as never;
          },
        },
        relationService: {
          async queryRelations() {
            return { success: true, data: relations } as never;
          },
        },
      };

      const result = await readCurrentEmployment('contact-1', deps);
      expect(result).toEqual({
        relationId: 'rel-new',
        company: { id: 'co-new', name: 'New Company' },
        jobTitle: 'New Role',
      });
    });
  });

  describe('readCurrentEmployment — canonical works_at keys (export-drift train)', () => {
    const companyDeps = {
      entityService: {
        async getEntity(id: string) {
          return {
            success: true,
            data: { id, name: 'Acme Corp', properties: { name: 'Acme Corp' } },
          } as never;
        },
      },
    };

    function relationWith(properties: Record<string, unknown>, id = 'rel-1') {
      return {
        id,
        from_entity_id: 'contact-1',
        to_entity_id: 'co-1',
        relation_type: 'works_at',
        is_current: true,
        created_at: '2024-01-01T00:00:00Z',
        properties,
      };
    }

    it('reads the canonical properties.title key, preferring it over legacy keys', async () => {
      const deps = {
        ...companyDeps,
        relationService: {
          async queryRelations() {
            return {
              success: true,
              data: [
                relationWith({
                  is_current: true,
                  title: 'Chief Rocketeer',
                  job_title: 'Stale Legacy Title',
                }),
              ],
            } as never;
          },
        },
      };
      const result = await readCurrentEmployment('contact-1', deps);
      expect(result?.jobTitle).toBe('Chief Rocketeer');
    });

    it('empty canonical title falls through to legacy position then job_title', async () => {
      const deps = {
        ...companyDeps,
        relationService: {
          async queryRelations() {
            return {
              success: true,
              data: [
                relationWith({ is_current: true, title: '', position: 'CTO' }),
              ],
            } as never;
          },
        },
      };
      const result = await readCurrentEmployment('contact-1', deps);
      expect(result?.jobTitle).toBe('CTO');
    });

    it('excludes past stints whose properties.is_current is false (row flag still active)', async () => {
      const deps = {
        ...companyDeps,
        relationService: {
          async queryRelations() {
            return {
              success: true,
              data: [
                // closePreviousEmployment leaves the ROW active but stamps
                // properties.is_current=false — must not resolve as current.
                relationWith(
                  {
                    is_current: false,
                    title: 'Former Analyst',
                    end_date: '2022-06-30',
                  },
                  'rel-past'
                ),
              ],
            } as never;
          },
        },
      };
      const result = await readCurrentEmployment('contact-1', deps);
      expect(result).toBeNull();
    });

    it('legacy rows without a properties.is_current key still resolve as current', async () => {
      const deps = {
        ...companyDeps,
        relationService: {
          async queryRelations() {
            return {
              success: true,
              data: [relationWith({ job_title: 'Legacy Engineer' })],
            } as never;
          },
        },
      };
      const result = await readCurrentEmployment('contact-1', deps);
      expect(result?.jobTitle).toBe('Legacy Engineer');
    });
  });

  describe('with forceSearch: true', () => {
    it('skips the stored URL branch and builds a search query', async () => {
      const deps = makeDeps({
        entity: {
          id: 'c1',
          properties: {
            linkedin_url: 'https://www.linkedin.com/in/jane',
            first_name: 'Jane',
            last_name: 'Doe',
          },
        },
        company: { id: 'co1', name: 'Acme Corp', is_current: true },
      });
      const result = await resolveLinkedInNavigationTarget('c1', deps, {
        forceSearch: true,
      });
      expect(result).toEqual({ searchQuery: 'Jane Doe Acme Corp' });
    });

    it('still returns null if the contact cannot be loaded', async () => {
      const deps = makeDeps({ entity: null });
      const result = await resolveLinkedInNavigationTarget('c1', deps, {
        forceSearch: true,
      });
      expect(result).toBeNull();
    });

    it('falls back to /feed when no tokens can be derived', async () => {
      const deps = makeDeps({
        entity: {
          id: 'c1',
          properties: { linkedin_url: 'https://www.linkedin.com/in/jane' },
        },
        company: null,
      });
      const result = await resolveLinkedInNavigationTarget('c1', deps, {
        forceSearch: true,
      });
      expect(result).toEqual({ linkedinUrl: FALLBACK_FEED });
    });
  });
});
