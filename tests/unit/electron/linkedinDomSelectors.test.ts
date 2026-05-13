// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Pure-function tests for `linkedinDomSelectors` — Story 44.3 Task 8.1.
 *
 * The selector module is the single source of truth for the LinkedIn
 * DOM contract. These tests are the closure-leak guard: assert that the
 * emitted JavaScript source contains the JSON-encoded selector lists
 * and NOTHING ELSE that would let main-process state leak into the
 * LinkedIn page.
 */
import { describe, it, expect } from 'vitest';
import { runInNewContext } from 'node:vm';
import {
  LINKEDIN_PROFILE_SELECTORS,
  buildProfileExtractionScript,
} from '../../../src/electron/services/linkedinDomSelectors';

describe('LINKEDIN_PROFILE_SELECTORS', () => {
  it('exposes exactly two selector categories: company and jobTitle', () => {
    expect(
      Object.keys(LINKEDIN_PROFILE_SELECTORS).sort((a, b) => a.localeCompare(b))
    ).toEqual(['company', 'jobTitle']);
  });

  it('each category has at least one non-empty selector', () => {
    expect(LINKEDIN_PROFILE_SELECTORS.company.length).toBeGreaterThan(0);
    expect(LINKEDIN_PROFILE_SELECTORS.jobTitle.length).toBeGreaterThan(0);
    for (const s of LINKEDIN_PROFILE_SELECTORS.company) {
      expect(s).toMatch(/^.+$/);
    }
    for (const s of LINKEDIN_PROFILE_SELECTORS.jobTitle) {
      expect(s).toMatch(/^.+$/);
    }
  });

  it('does not include selectors targeting non-spec fields (headline, email, etc.)', () => {
    const allSelectors = [
      ...LINKEDIN_PROFILE_SELECTORS.company,
      ...LINKEDIN_PROFILE_SELECTORS.jobTitle,
    ].join(' ');
    // Narrow privacy boundary — Story 44.3 reads ONLY company + jobTitle.
    // Headline is the user's free-form tagline on LinkedIn, NOT a job
    // title — the guard catches the bare substring rather than the
    // looser `headline-summary` that the first review accepted.
    expect(allSelectors).not.toMatch(/email/i);
    expect(allSelectors).not.toMatch(/phone/i);
    expect(allSelectors).not.toMatch(/headline/i);
    expect(allSelectors).not.toMatch(/activity/i);
    expect(allSelectors).not.toMatch(/connection/i);
    expect(allSelectors).not.toMatch(/education/i);
  });
});

describe('buildProfileExtractionScript', () => {
  it('returns a non-empty JS source string', () => {
    const script = buildProfileExtractionScript();
    expect(typeof script).toBe('string');
    expect(script.length).toBeGreaterThan(0);
  });

  it('inlines the selector lists as JSON literals (no closure variables)', () => {
    const script = buildProfileExtractionScript();
    const companyJson = JSON.stringify(LINKEDIN_PROFILE_SELECTORS.company);
    const jobTitleJson = JSON.stringify(LINKEDIN_PROFILE_SELECTORS.jobTitle);
    expect(script).toContain(companyJson);
    expect(script).toContain(jobTitleJson);
  });

  it('returns an object with company and jobTitle keys in the emitted source', () => {
    const script = buildProfileExtractionScript();
    expect(script).toMatch(/company:\s*readFirst/);
    expect(script).toMatch(/jobTitle:\s*readFirst/);
  });

  it('does not leak any LINKEDIN_PROFILE_SELECTORS identifier into the page', () => {
    const script = buildProfileExtractionScript();
    expect(script).not.toMatch(/LINKEDIN_PROFILE_SELECTORS/);
  });

  it('does not leak any PersonalFLOW / kg / ipcMain identifiers into the page', () => {
    const script = buildProfileExtractionScript();
    expect(script).not.toMatch(/ipcMain/);
    expect(script).not.toMatch(/PersonalFLOW/i);
    expect(script).not.toMatch(/process\.env/);
    expect(script).not.toMatch(/__dirname/);
  });

  it('the emitted script evaluates to the expected shape against a happy-path DOM stub', () => {
    const firstCompany = LINKEDIN_PROFILE_SELECTORS.company[0];
    const firstJobTitle = LINKEDIN_PROFILE_SELECTORS.jobTitle[0];
    const ctx = {
      document: {
        querySelector(sel: string): { textContent: string } | null {
          if (sel === firstCompany) return { textContent: '  Acme Corp  ' };
          if (sel === firstJobTitle) return { textContent: '  CEO  ' };
          return null;
        },
      },
    };
    const result = runInNewContext(buildProfileExtractionScript(), ctx);
    expect(result).toEqual({ company: 'Acme Corp', jobTitle: 'CEO' });
  });

  it('returns nulls when no selectors match (selector-failure signal per AC3)', () => {
    const ctx = {
      document: {
        querySelector(): null {
          return null;
        },
      },
    };
    const result = runInNewContext(buildProfileExtractionScript(), ctx);
    expect(result).toEqual({ company: null, jobTitle: null });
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
      jobTitle: string | null;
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
      jobTitle: string | null;
    };
    expect(result.company).toBe('Recovered');
  });
});
