// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Embedded LinkedIn tab — script-builder tests.
 *
 * Story 44.3 shipped the original 2-field (`company` + `jobTitle`)
 * version of this module. Story 44.4 lifted the selector list to a
 * shared module (`src/shared/linkedin/profileExtractor`) and extended
 * the default field set to four (`headline`, `location` added).
 *
 * The tests here cover the embedded tab's contract specifically:
 *  - The emitted JS source has no main-process closure leaks
 *    (privacy boundary preserved from 44.3).
 *  - The default field set is statically declared at four values —
 *    callers MUST NOT widen it from runtime input.
 *  - The emitted script returns the expected snake_case shape for
 *    the requested fields against a DOM stub.
 */
import { describe, it, expect } from 'vitest';
import { runInNewContext } from 'node:vm';
import {
  EMBEDDED_TAB_DEFAULT_FIELDS,
  LINKEDIN_PROFILE_SELECTORS,
  buildProfileExtractionScript,
} from '../../../src/electron/services/linkedinDomSelectors';

describe('LINKEDIN_PROFILE_SELECTORS re-export', () => {
  it("re-exports the shared module's selector constant verbatim", () => {
    // The embedded tab is a consumer — single source of truth is the
    // shared module. Story 44.4 deliberately stopped maintaining a
    // separate copy of these selectors here.
    expect(LINKEDIN_PROFILE_SELECTORS).toBeDefined();
    // Sanity-check at least the 4 default fields are present.
    for (const field of EMBEDDED_TAB_DEFAULT_FIELDS) {
      expect(
        LINKEDIN_PROFILE_SELECTORS[field],
        `shared selectors must include "${field}"`
      ).toBeDefined();
      expect(LINKEDIN_PROFILE_SELECTORS[field].length).toBeGreaterThan(0);
    }
  });
});

describe('EMBEDDED_TAB_DEFAULT_FIELDS — Story 44.4 privacy boundary', () => {
  it('lists exactly the four fields the embedded tab is allowed to read', () => {
    // Story 44.4 expanded from 2 to 4 fields. Photo URLs and contact
    // info (email/phone) are extension-only — they MUST NOT appear
    // in the embedded tab's default field set, since this is what
    // `readProfileFields()` passes to the extractor by default.
    expect(
      [...EMBEDDED_TAB_DEFAULT_FIELDS].sort((a, b) => a.localeCompare(b))
    ).toEqual(
      ['company', 'headline', 'job_title', 'location'].sort((a, b) =>
        a.localeCompare(b)
      )
    );
  });

  it('does NOT include photo URLs or contact info (those are extension-only)', () => {
    for (const banned of [
      'profile_photo_url',
      'company_logo_url',
      'email',
      'phone',
      'first_name',
      'last_name',
    ]) {
      expect(EMBEDDED_TAB_DEFAULT_FIELDS).not.toContain(banned);
    }
  });
});

describe('buildProfileExtractionScript', () => {
  it('returns a non-empty JS source string', () => {
    const script = buildProfileExtractionScript();
    expect(typeof script).toBe('string');
    expect(script.length).toBeGreaterThan(0);
  });

  it('inlines the selector lists for the four default fields as JSON literals', () => {
    const script = buildProfileExtractionScript();
    for (const field of EMBEDDED_TAB_DEFAULT_FIELDS) {
      const json = JSON.stringify(LINKEDIN_PROFILE_SELECTORS[field]);
      expect(
        script.includes(json),
        `script should inline selectors for "${field}"`
      ).toBe(true);
    }
  });

  it('does not leak any LINKEDIN_PROFILE_SELECTORS identifier into the page', () => {
    const script = buildProfileExtractionScript();
    expect(script).not.toMatch(/LINKEDIN_PROFILE_SELECTORS/);
    expect(script).not.toMatch(/EMBEDDED_TAB_DEFAULT_FIELDS/);
  });

  it('does not leak any PersonalFLOW / kg / ipcMain identifiers into the page', () => {
    const script = buildProfileExtractionScript();
    expect(script).not.toMatch(/ipcMain/);
    expect(script).not.toMatch(/PersonalFLOW/i);
    expect(script).not.toMatch(/process\.env/);
    expect(script).not.toMatch(/__dirname/);
    expect(script).not.toMatch(/Electron/);
    expect(script).not.toMatch(/EntityServiceFacade/);
  });

  it('emitted script returns the snake_case shape for the four default fields', () => {
    const firstCompany = LINKEDIN_PROFILE_SELECTORS.company[0];
    const firstJobTitle = LINKEDIN_PROFILE_SELECTORS.job_title[0];
    const firstHeadline = LINKEDIN_PROFILE_SELECTORS.headline[0];
    const firstLocation = LINKEDIN_PROFILE_SELECTORS.location[0];
    const ctx = {
      document: {
        querySelector(sel: string): { textContent: string } | null {
          if (sel === firstCompany) return { textContent: '  Acme Corp  ' };
          if (sel === firstJobTitle) return { textContent: '  CEO  ' };
          if (sel === firstHeadline)
            return { textContent: '  Helping startups scale  ' };
          if (sel === firstLocation)
            return { textContent: '  Paris, France  ' };
          return null;
        },
      },
    };
    const result = runInNewContext(buildProfileExtractionScript(), ctx);
    expect(result).toEqual({
      company: 'Acme Corp',
      job_title: 'CEO',
      headline: 'Helping startups scale',
      location: 'Paris, France',
    });
  });

  it('returns nulls for all default fields when no selectors match (AC3 signal)', () => {
    const ctx = {
      document: {
        querySelector(): null {
          return null;
        },
      },
    };
    const result = runInNewContext(buildProfileExtractionScript(), ctx);
    expect(result).toEqual({
      company: null,
      job_title: null,
      headline: null,
      location: null,
    });
  });

  it('skips empty/whitespace textContent and falls through to next candidate', () => {
    const companyCandidates = LINKEDIN_PROFILE_SELECTORS.company;
    const ctx = {
      document: {
        querySelector(sel: string): { textContent: string } | null {
          if (sel === companyCandidates[0]) return { textContent: '   ' };
          if (sel === companyCandidates[1])
            return { textContent: 'FallbackCo' };
          return null;
        },
      },
    };
    const result = runInNewContext(buildProfileExtractionScript(), ctx) as {
      company: string | null;
    };
    expect(result.company).toBe('FallbackCo');
  });

  it('swallows querySelector throws (invalid selector) and tries the next candidate', () => {
    const companyCandidates = LINKEDIN_PROFILE_SELECTORS.company;
    const ctx = {
      document: {
        querySelector(sel: string): { textContent: string } | null {
          if (sel === companyCandidates[0]) throw new Error('invalid selector');
          if (sel === companyCandidates[1]) return { textContent: 'Recovered' };
          return null;
        },
      },
    };
    const result = runInNewContext(buildProfileExtractionScript(), ctx) as {
      company: string | null;
    };
    expect(result.company).toBe('Recovered');
  });

  it('honours the optional fields parameter — restricts the emitted result keys', () => {
    const firstCompany = LINKEDIN_PROFILE_SELECTORS.company[0];
    const ctx = {
      document: {
        querySelector(sel: string): { textContent: string } | null {
          if (sel === firstCompany) return { textContent: 'Acme' };
          return null;
        },
      },
    };
    const result = runInNewContext(
      buildProfileExtractionScript(['company']),
      ctx
    );
    expect(result).toEqual({ company: 'Acme' });
  });
});
