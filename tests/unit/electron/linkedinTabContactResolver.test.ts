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
        if (!entity || entity.id !== id) {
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
