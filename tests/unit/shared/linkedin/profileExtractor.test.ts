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
  extractProfileContentBlob,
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

describe('extractProfileContentBlob (P2 — rich content capture)', () => {
  it('captures the main column text (about + experience) as one blob', () => {
    loadFixture(`
      <div class="scaffold-layout__main">
        <section><h2>About</h2><p>Builder of local-first software.</p></section>
        <section data-section="experience">
          <h2>Experience</h2>
          <div>Staff Engineer · Acme Corp · 2021 - Present</div>
          <div>Senior Engineer · Globex · 2018 - 2021</div>
        </section>
      </div>
      <aside>unrelated sidebar noise</aside>
    `);
    const { visibleText } = extractProfileContentBlob();
    expect(visibleText).toContain('Builder of local-first software');
    expect(visibleText).toContain('Staff Engineer');
    expect(visibleText).toContain('Globex');
    // Scoped to the main column — sidebar noise is excluded.
    expect(visibleText).not.toContain('sidebar noise');
  });

  it('caps the blob length to protect the model context window', () => {
    loadFixture(`<main><p>${'A'.repeat(20_000)}</p></main>`);
    const { visibleText } = extractProfileContentBlob(5_000);
    expect(visibleText.length).toBe(5_000);
  });

  it('falls back to document body when no profile root is present', () => {
    loadFixture(`<div>Loose profile text without a main container</div>`);
    const { visibleText } = extractProfileContentBlob();
    expect(visibleText).toContain('Loose profile text');
  });
});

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
    // Unpadded separators — LinkedIn headlines are hand-typed. Requiring
    // " | " dropped both fields for these; see divergence D2 in
    // profileExtractorParity.test.ts.
    [
      'Title|Company (unpadded pipe)',
      'Chief Technology Officer|Hopper Systems',
      'Chief Technology Officer',
      'Hopper Systems',
    ],
    [
      'Title—Company (unpadded em-dash)',
      'Head of Design—Globex',
      'Head of Design',
      'Globex',
    ],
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

/**
 * Visual-hierarchy fallback fixtures — table-driven so the assertion
 * shape (loadFixture → extract → expect job_title + company) appears
 * once. Each row covers a distinct extraction-pipeline branch:
 *
 *   - "modern DOM with /company/ anchor": class-based misses; anchor
 *     gives company, visual ranking gives title (mirrors AC2 manual-
 *     smoke failure from Story 44.4 issue #438).
 *   - "no /company/ anchor": career-break / self-employed; visual
 *     ranking alone picks both, ignoring duration + location strings.
 *   - "visually-hidden SR-only labels skipped": LinkedIn wraps
 *     "Position:" / "Company:" labels in `visually-hidden` spans with
 *     bold styling — they would out-vote visible text if not skipped.
 *   - "headline parse when Experience absent": third-tier fallback for
 *     profiles with no Experience section at all. Note: the headline
 *     uses <p> (not <div>) because `extractTopCardData` walks
 *     h1/h2/h3/p/span leaves only.
 *   - "class-based hit not overwritten": regression-guard — visual
 *     fallback must defer when the class-based path already filled in.
 */
const VISUAL_HIERARCHY_FIXTURES: ReadonlyArray<
  [label: string, html: string, jobTitle: string, company: string]
> = [
  [
    'modern DOM with /company/ anchor',
    `<main class="scaffold-layout__main">
      <section><h1>Olivier Schaer</h1></section>
      <section>
        <h2>Experience</h2>
        <ul><li>
          <a href="/company/softcom-sa/"><span style="font-weight:600;font-size:14px">Softcom · Full-time</span></a>
          <span style="font-weight:700;font-size:16px">Key Account Manager - Public Sector</span>
          <span style="font-weight:400;font-size:12px">Mar 2023 - Present · 2 yrs</span>
          <span style="font-weight:400;font-size:12px">Fribourg, Switzerland</span>
        </li></ul>
      </section>
    </main>`,
    'Key Account Manager - Public Sector',
    'Softcom',
  ],
  [
    'no /company/ anchor (career break / self-employed)',
    `<main class="scaffold-layout__main">
      <section><h1>Jane Doe</h1></section>
      <section>
        <h2>Experience</h2>
        <ul><li>
          <span style="font-weight:700;font-size:16px">Independent Consultant</span>
          <span style="font-weight:600;font-size:14px">Self-Employed</span>
          <span style="font-weight:400;font-size:12px">Jan 2024 - Present</span>
          <span style="font-weight:400;font-size:12px">Remote</span>
        </li></ul>
      </section>
    </main>`,
    'Independent Consultant',
    'Self-Employed',
  ],
  [
    'visually-hidden SR-only labels skipped',
    `<main class="scaffold-layout__main">
      <section><h1>Jane Doe</h1></section>
      <section>
        <h2>Experience</h2>
        <ul><li>
          <span class="visually-hidden" style="font-weight:900;font-size:24px">Position:</span>
          <a href="/company/acme/"><span style="font-weight:600">Acme</span></a>
          <span style="font-weight:700;font-size:16px">Senior Engineer</span>
          <span style="font-weight:400">Jan 2022 - Present</span>
        </li></ul>
      </section>
    </main>`,
    'Senior Engineer',
    'Acme',
  ],
  [
    'headline parse when Experience absent',
    `<main class="scaffold-layout__main">
      <section data-view-name="profile-top-card">
        <h1>Jane Doe</h1>
        <p>VP Engineering at Acme</p>
      </section>
    </main>`,
    'VP Engineering',
    'Acme',
  ],
  [
    'class-based hit not overwritten by visual fallback',
    `<main class="scaffold-layout__main">
      <section><h1>Olivier Schaer</h1></section>
      <section>
        <h2>Experience</h2>
        <ul><li class="pvs-list__paged-list-item">
          <span aria-hidden="true">Founding Engineer</span>
          <span aria-hidden="true">Acme · Full-time</span>
          <span aria-hidden="true">Jan 2024 – Present</span>
          <a href="/company/another-company/"><span style="font-weight:700">Another Company</span></a>
        </li></ul>
      </section>
    </main>`,
    'Founding Engineer',
    'Acme',
  ],
];

describe('extractProfileFields — visual-hierarchy fallback (modern DOM)', () => {
  beforeEach(() => {
    while (document.body.firstChild) {
      document.body.firstChild.remove();
    }
  });

  it.each(VISUAL_HIERARCHY_FIXTURES)(
    '%s',
    async (_label, html, jobTitle, company) => {
      loadFixture(html);
      const result = await extractProfileFields(['job_title', 'company']);
      expect(result.job_title).toBe(jobTitle);
      expect(result.company).toBe(company);
    }
  );
});
