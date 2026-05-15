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
 * Test cases that share a one-line shape (input → expected output)
 * are grouped via `it.each(...)` so the duplication detector sees a
 * single test body rather than N near-identical `it()` blocks.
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
  it.each([
    ['two-token: first + last', 'Olivier Schaer', 'Olivier', 'Schaer'],
    [
      'multi-token: first + joined tail',
      'Ana María de la Vega',
      'Ana',
      'María de la Vega',
    ],
    ['single-token: first only', 'Cher', 'Cher', ''],
    ['empty string', '', '', ''],
    ['whitespace-only', '   \t  ', '', ''],
    ['collapses internal whitespace', 'Olivier    Schaer', 'Olivier', 'Schaer'],
  ])('%s', (_label, input, first, last) => {
    expect(splitName(input)).toEqual({ first, last });
  });
});

describe('parseHeadline', () => {
  it.each([
    [
      'Title at Company',
      'Software Engineer at Acme',
      'Software Engineer',
      'Acme',
    ],
    ['Title @ Company', 'CEO @ Acme', 'CEO', 'Acme'],
    [
      'at — case-insensitive',
      'VP Engineering AT Acme',
      'VP Engineering',
      'Acme',
    ],
    [
      'Title | Company (single pipe)',
      'Software Engineer | Acme',
      'Software Engineer',
      'Acme',
    ],
    [
      'Title — Company (em-dash)',
      'Software Engineer — Acme',
      'Software Engineer',
      'Acme',
    ],
    [
      'Title - Company (dash with spaces)',
      'Software Engineer - Acme',
      'Software Engineer',
      'Acme',
    ],
    ['Title, Company', 'Software Engineer, Acme', 'Software Engineer', 'Acme'],
    ['trims surrounding whitespace', '  CEO   at   Acme  ', 'CEO', 'Acme'],
  ])('parses "%s"', (_label, input, jobTitle, company) => {
    expect(parseHeadline(input)).toEqual({ jobTitle, company });
  });

  it('does NOT split when multiple pipes (treats as role list)', () => {
    expect(
      parseHeadline('Banking Expert | Technical Lead | Project Manager')
    ).toEqual({
      jobTitle: 'Banking Expert | Technical Lead | Project Manager',
      company: '',
    });
  });

  it('returns whole headline as job title when no pattern matches', () => {
    expect(parseHeadline('Helping startups scale via AI')).toEqual({
      jobTitle: 'Helping startups scale via AI',
      company: '',
    });
  });
});

describe('cleanLinkedInUrl', () => {
  it.each([
    [
      'strips query',
      'https://www.linkedin.com/in/olivierschaer/?trk=public_profile',
      'https://www.linkedin.com/in/olivierschaer',
    ],
    [
      'strips trailing slash',
      'https://www.linkedin.com/in/olivierschaer/',
      'https://www.linkedin.com/in/olivierschaer',
    ],
    [
      'strips hash fragment',
      'https://www.linkedin.com/in/olivierschaer#about',
      'https://www.linkedin.com/in/olivierschaer',
    ],
    [
      'rewrites country subdomain to www',
      'https://fr.linkedin.com/in/olivierschaer',
      'https://www.linkedin.com/in/olivierschaer',
    ],
    ['returns original on parse failure', 'not-a-url', 'not-a-url'],
  ])('%s', (_label, input, expected) => {
    expect(cleanLinkedInUrl(input)).toBe(expected);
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

describe('extractProfileFields — visual-hierarchy fallback (modern DOM)', () => {
  beforeEach(() => {
    while (document.body.firstChild) {
      document.body.removeChild(document.body.firstChild);
    }
  });

  /**
   * Modern LinkedIn DOM: rotated class names, no `aria-hidden="true"`
   * spans, no `.pvs-entity*` markers. The class-based path returns
   * empty; the company link + visual ranking must fill in.
   *
   * Mirrors the AC2 manual-smoke failure (Story 44.4 issue #438): the
   * earlier fixture-rich layout missed both fields when LinkedIn
   * stopped emitting the canonical structural classes.
   */
  it('reads job_title + company when class-based selectors miss but a /company/ anchor is present', async () => {
    loadFixture(
      `<main class="scaffold-layout__main">
        <section>
          <h1>Olivier Schaer</h1>
        </section>
        <section>
          <h2>Experience</h2>
          <ul>
            <li>
              <a href="/company/softcom-sa/">
                <span style="font-weight:600;font-size:14px">Softcom · Full-time</span>
              </a>
              <span style="font-weight:700;font-size:16px">Key Account Manager - Public Sector</span>
              <span style="font-weight:400;font-size:12px">Mar 2023 - Present · 2 yrs</span>
              <span style="font-weight:400;font-size:12px">Fribourg, Switzerland</span>
            </li>
          </ul>
        </section>
      </main>`
    );
    const result = await extractProfileFields(['job_title', 'company']);
    expect(result.company).toBe('Softcom');
    expect(result.job_title).toBe('Key Account Manager - Public Sector');
  });

  /**
   * Career-break / self-employed: no `/company/` anchor at all.
   * Visual hierarchy alone must still pick the most-prominent text
   * leaf as the title, ignoring duration + location strings.
   */
  it('falls back to font-weight ranking when no /company/ anchor exists', async () => {
    loadFixture(
      `<main class="scaffold-layout__main">
        <section>
          <h1>Jane Doe</h1>
        </section>
        <section>
          <h2>Experience</h2>
          <ul>
            <li>
              <span style="font-weight:700;font-size:16px">Independent Consultant</span>
              <span style="font-weight:600;font-size:14px">Self-Employed</span>
              <span style="font-weight:400;font-size:12px">Jan 2024 - Present</span>
              <span style="font-weight:400;font-size:12px">Remote</span>
            </li>
          </ul>
        </section>
      </main>`
    );
    const result = await extractProfileFields(['job_title', 'company']);
    expect(result.job_title).toBe('Independent Consultant');
    expect(result.company).toBe('Self-Employed');
  });

  /**
   * SR-only `visually-hidden` spans wrap labels like "Position:" /
   * "Company:" with bold styling — they would out-vote the visible
   * text if the walker didn't skip them.
   */
  it('ignores `visually-hidden` SR-only labels when ranking', async () => {
    loadFixture(
      `<main class="scaffold-layout__main">
        <section>
          <h1>Jane Doe</h1>
        </section>
        <section>
          <h2>Experience</h2>
          <ul>
            <li>
              <span class="visually-hidden" style="font-weight:900;font-size:24px">Position:</span>
              <a href="/company/acme/">
                <span style="font-weight:600">Acme</span>
              </a>
              <span style="font-weight:700;font-size:16px">Senior Engineer</span>
              <span style="font-weight:400">Jan 2022 - Present</span>
            </li>
          </ul>
        </section>
      </main>`
    );
    const result = await extractProfileFields(['job_title', 'company']);
    expect(result.job_title).toBe('Senior Engineer');
    expect(result.company).toBe('Acme');
  });

  /**
   * No usable Experience card at all → fall through to top-card
   * headline parse. This is the third-tier fallback layered on top of
   * class-based + visual extraction.
   */
  it('falls back to headline parse when Experience section is absent', async () => {
    // `extractTopCardData` walks h1/h2/h3/p/span leaves only — using a
    // <p> for the headline (vs <div>) matches its scan set and the
    // shape LinkedIn actually serves on profile top cards.
    loadFixture(
      `<main class="scaffold-layout__main">
        <section data-view-name="profile-top-card">
          <h1>Jane Doe</h1>
          <p>VP Engineering at Acme</p>
        </section>
      </main>`
    );
    const result = await extractProfileFields(['job_title', 'company']);
    expect(result.job_title).toBe('VP Engineering');
    expect(result.company).toBe('Acme');
  });

  /**
   * Class-based path succeeds → visual fallback must NOT overwrite.
   * Guards against regressions on profiles that already work.
   */
  it('does not overwrite values the class-based path already produced', async () => {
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
              <a href="/company/another-company/">
                <span style="font-weight:700">Another Company</span>
              </a>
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
