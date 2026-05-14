// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for shared LinkedIn profile extractor — Story 44.4 Task 7.1.
 *
 * Covers:
 *   - Pure parsing helpers (splitName, parseHeadline, cleanLinkedInUrl)
 *     against the edge cases the extension's DOM-fallback path has
 *     encountered in production.
 *   - Selector-constant shape (keys === expected ProfileFieldKey set).
 *   - `extractProfileFields(fields)` subsetting — fields the caller
 *     didn't request are absent from the result, not `null`.
 *
 * @vitest-environment happy-dom
 */

import { describe, expect, it, beforeEach } from 'vitest';
import {
  LINKEDIN_PROFILE_SELECTORS,
  cleanLinkedInUrl,
  extractProfileFields,
  parseHeadline,
  splitName,
  type ProfileFieldKey,
} from '../../../../src/shared/linkedin/profileExtractor';

/**
 * Replace `document.body` with a parsed HTML fixture. Uses DOMParser
 * (sandboxed in happy-dom) rather than `innerHTML =` to keep the
 * security-reminder hook quiet — test fixtures are literal trusted
 * strings, but the hook can't distinguish test from prod context.
 */
function loadFixture(htmlBody: string): void {
  const doc = new DOMParser().parseFromString(
    `<!DOCTYPE html><html><body>${htmlBody}</body></html>`,
    'text/html'
  );
  while (document.body.firstChild) {
    document.body.removeChild(document.body.firstChild);
  }
  for (const node of Array.from(doc.body.childNodes)) {
    document.body.appendChild(document.importNode(node, true));
  }
}

describe('splitName', () => {
  it('splits two-token names into first + last', () => {
    expect(splitName('Olivier Schaer')).toEqual({
      first: 'Olivier',
      last: 'Schaer',
    });
  });

  it('joins the tail for multi-token names', () => {
    expect(splitName('Ana María de la Vega')).toEqual({
      first: 'Ana',
      last: 'María de la Vega',
    });
  });

  it('returns first-only for single-token names', () => {
    expect(splitName('Cher')).toEqual({ first: 'Cher', last: '' });
  });

  it('returns empty for empty input', () => {
    expect(splitName('')).toEqual({ first: '', last: '' });
  });

  it('returns empty for whitespace-only input', () => {
    expect(splitName('   \t  ')).toEqual({ first: '', last: '' });
  });

  it('collapses internal whitespace runs', () => {
    expect(splitName('Olivier    Schaer')).toEqual({
      first: 'Olivier',
      last: 'Schaer',
    });
  });
});

describe('parseHeadline', () => {
  it('recognises "Title at Company"', () => {
    expect(parseHeadline('Software Engineer at Acme')).toEqual({
      jobTitle: 'Software Engineer',
      company: 'Acme',
    });
  });

  it('recognises "Title @ Company"', () => {
    expect(parseHeadline('CEO @ Acme')).toEqual({
      jobTitle: 'CEO',
      company: 'Acme',
    });
  });

  it('recognises "at" case-insensitively', () => {
    expect(parseHeadline('VP Engineering AT Acme')).toEqual({
      jobTitle: 'VP Engineering',
      company: 'Acme',
    });
  });

  it('splits on a single pipe separator', () => {
    expect(parseHeadline('Software Engineer | Acme')).toEqual({
      jobTitle: 'Software Engineer',
      company: 'Acme',
    });
  });

  it('splits on a single em-dash separator', () => {
    expect(parseHeadline('Software Engineer — Acme')).toEqual({
      jobTitle: 'Software Engineer',
      company: 'Acme',
    });
  });

  it('does NOT split when multiple pipe separators present (treat as role list)', () => {
    expect(
      parseHeadline('Banking Expert | Technical Lead | Project Manager')
    ).toEqual({
      jobTitle: 'Banking Expert | Technical Lead | Project Manager',
      company: '',
    });
  });

  it('splits on a single " - " dash with spaces', () => {
    expect(parseHeadline('Software Engineer - Acme')).toEqual({
      jobTitle: 'Software Engineer',
      company: 'Acme',
    });
  });

  it('splits on "Title, Company"', () => {
    expect(parseHeadline('Software Engineer, Acme')).toEqual({
      jobTitle: 'Software Engineer',
      company: 'Acme',
    });
  });

  it('returns whole headline as job title when no pattern matches', () => {
    expect(parseHeadline('Helping startups scale via AI')).toEqual({
      jobTitle: 'Helping startups scale via AI',
      company: '',
    });
  });

  it('trims surrounding whitespace on both sides of separator', () => {
    expect(parseHeadline('  CEO   at   Acme  ')).toEqual({
      jobTitle: 'CEO',
      company: 'Acme',
    });
  });
});

describe('cleanLinkedInUrl', () => {
  it('normalises a profile URL to canonical form', () => {
    expect(
      cleanLinkedInUrl(
        'https://www.linkedin.com/in/olivierschaer/?trk=public_profile'
      )
    ).toBe('https://www.linkedin.com/in/olivierschaer');
  });

  it('strips trailing slash', () => {
    expect(cleanLinkedInUrl('https://www.linkedin.com/in/olivierschaer/')).toBe(
      'https://www.linkedin.com/in/olivierschaer'
    );
  });

  it('strips hash fragment', () => {
    expect(
      cleanLinkedInUrl('https://www.linkedin.com/in/olivierschaer#about')
    ).toBe('https://www.linkedin.com/in/olivierschaer');
  });

  it('rewrites bare subdomain (e.g. fr.linkedin.com) to www.linkedin.com', () => {
    expect(cleanLinkedInUrl('https://fr.linkedin.com/in/olivierschaer')).toBe(
      'https://www.linkedin.com/in/olivierschaer'
    );
  });

  it('returns the original string when URL parsing fails', () => {
    expect(cleanLinkedInUrl('not-a-url')).toBe('not-a-url');
  });
});

describe('LINKEDIN_PROFILE_SELECTORS', () => {
  it('lists every ProfileFieldKey exactly once', () => {
    const expectedKeys: readonly ProfileFieldKey[] = [
      'company',
      'job_title',
      'headline',
      'location',
      'first_name',
      'last_name',
      'profile_photo_url',
      'company_logo_url',
      'email',
      'phone',
    ];
    expect(Object.keys(LINKEDIN_PROFILE_SELECTORS).sort()).toEqual(
      [...expectedKeys].sort()
    );
  });

  it('every selector list is non-empty', () => {
    for (const [key, list] of Object.entries(LINKEDIN_PROFILE_SELECTORS)) {
      expect(
        list.length,
        `selectors for ${key} should be non-empty`
      ).toBeGreaterThan(0);
    }
  });

  it('job_title does NOT include the bare `top-card__headline` selector (privacy boundary — Story 44.3 P-review)', () => {
    // The headline element is the user's free-form tagline, NOT the
    // job title. Allowing it here would silently compare a tagline
    // against `works_at.properties.job_title`.
    const offending = LINKEDIN_PROFILE_SELECTORS.job_title.find((sel) =>
      /^[^.]*\btop-card__headline\b/.test(sel)
    );
    expect(
      offending,
      'job_title selectors must not include `top-card__headline` (privacy boundary)'
    ).toBeUndefined();
  });
});

describe('extractProfileFields — field subsetting', () => {
  beforeEach(() => {
    while (document.body.firstChild) {
      document.body.removeChild(document.body.firstChild);
    }
  });

  it('returns only the requested fields (others are absent, not null)', async () => {
    loadFixture(
      `<main class="scaffold-layout__main">
        <section>
          <h1 class="top-card-layout__title">Olivier Schaer</h1>
        </section>
      </main>`
    );
    const result = await extractProfileFields(['first_name']);
    expect(result).toHaveProperty('first_name');
    expect(result).not.toHaveProperty('last_name');
    expect(result).not.toHaveProperty('company');
    expect(result).not.toHaveProperty('email');
  });

  it('returns null for requested fields that are unreadable from the DOM', async () => {
    // Empty DOM → every selector misses → every requested field is null.
    const result = await extractProfileFields(['company', 'job_title']);
    expect(result.company).toBeNull();
    expect(result.job_title).toBeNull();
  });

  it('returns an empty object for an empty fields array', async () => {
    const result = await extractProfileFields([]);
    expect(result).toEqual({});
  });

  it('splits the name when both first_name + last_name requested', async () => {
    loadFixture(
      `<main class="scaffold-layout__main">
        <section>
          <h1>Ana María de la Vega</h1>
          <p>Software Engineer at Acme — building developer tooling.</p>
        </section>
      </main>`
    );
    const result = await extractProfileFields(['first_name', 'last_name']);
    expect(result.first_name).toBe('Ana');
    expect(result.last_name).toBe('María de la Vega');
  });

  it('reads job_title + company from the single-role experience layout', async () => {
    loadFixture(
      `<main class="scaffold-layout__main">
        <section>
          <h1>Olivier Schaer</h1>
        </section>
        <section>
          <h2>Experience</h2>
          <ul>
            <li class="pvs-list__paged-list-item">
              <span aria-hidden="true">Founding Engineer</span>
              <span aria-hidden="true">Acme · Full-time</span>
              <span aria-hidden="true">Jan 2024 – Present</span>
            </li>
          </ul>
        </section>
      </main>`
    );
    const result = await extractProfileFields(['job_title', 'company']);
    expect(result.job_title).toBe('Founding Engineer');
    expect(result.company).toBe('Acme');
  });
});
