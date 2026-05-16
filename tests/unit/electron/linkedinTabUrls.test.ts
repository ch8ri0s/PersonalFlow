// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Unit tests for `linkedinTabUrls` helpers — Story 44.2 Task 1.
 *
 * Pure-function tests: no mocks, no Electron deps. Shared by the
 * main-process attach handler (URL construction) and the renderer-side
 * Save URL gate (profile-URL regex match).
 */
import { describe, it, expect } from 'vitest';

import {
  buildPeopleSearchUrl,
  canonicaliseLinkedInUrl,
  LINKEDIN_PROFILE_URL_PATTERN,
} from '../../../src/electron/services/linkedinTabUrls';
import { LINKEDIN_PROFILE_URL_PATTERN as RENDERER_PATTERN } from '../../../src/renderer/src/components/ContactDetail/tabs/linkedinProfileUrlPattern';

describe('canonicaliseLinkedInUrl', () => {
  it('passes through an already-canonical URL', () => {
    expect(
      canonicaliseLinkedInUrl('https://www.linkedin.com/in/jane-doe')
    ).toBe('https://www.linkedin.com/in/jane-doe');
  });

  it('strips a single trailing slash', () => {
    expect(
      canonicaliseLinkedInUrl('https://www.linkedin.com/in/jane-doe/')
    ).toBe('https://www.linkedin.com/in/jane-doe');
  });

  it('adds https:// when scheme is missing', () => {
    expect(canonicaliseLinkedInUrl('www.linkedin.com/in/jane-doe')).toBe(
      'https://www.linkedin.com/in/jane-doe'
    );
  });

  it('upgrades http:// to https://', () => {
    expect(canonicaliseLinkedInUrl('http://www.linkedin.com/in/jane-doe')).toBe(
      'https://www.linkedin.com/in/jane-doe'
    );
  });

  it('trims surrounding whitespace', () => {
    expect(
      canonicaliseLinkedInUrl('  https://www.linkedin.com/in/jane-doe  ')
    ).toBe('https://www.linkedin.com/in/jane-doe');
  });

  it('preserves path segments without rewriting them', () => {
    expect(
      canonicaliseLinkedInUrl('https://www.linkedin.com/in/jane-doe-12345abc')
    ).toBe('https://www.linkedin.com/in/jane-doe-12345abc');
  });

  it('does not strip the slash from a bare host', () => {
    // Bare host should remain valid even if it ends in a slash; we only
    // strip trailing slashes that follow a path segment.
    expect(canonicaliseLinkedInUrl('https://www.linkedin.com/')).toBe(
      'https://www.linkedin.com/'
    );
  });

  it('throws on empty string', () => {
    expect(() => canonicaliseLinkedInUrl('')).toThrow();
  });

  it('throws on whitespace-only string', () => {
    expect(() => canonicaliseLinkedInUrl('   ')).toThrow();
  });
});

describe('buildPeopleSearchUrl', () => {
  const BASE = 'https://www.linkedin.com/search/results/people/?keywords=';

  it('encodes a simple name with %20 for spaces', () => {
    expect(buildPeopleSearchUrl('Olivier Schaer')).toBe(
      `${BASE}Olivier%20Schaer`
    );
  });

  it("encodes apostrophes as %27 (e.g. O'Brien)", () => {
    // Per spec: apostrophes must round-trip as %27. Vanilla
    // encodeURIComponent leaves them as literal apostrophes, so the
    // helper post-encodes them.
    expect(buildPeopleSearchUrl("Sean O'Brien")).toBe(
      `${BASE}Sean%20O%27Brien`
    );
  });

  it('encodes accented characters as UTF-8 percent sequences', () => {
    expect(buildPeopleSearchUrl('François Dupont')).toBe(
      `${BASE}Fran%C3%A7ois%20Dupont`
    );
  });

  it('encodes non-Latin (CJK) characters', () => {
    expect(buildPeopleSearchUrl('李雷')).toBe(`${BASE}%E6%9D%8E%E9%9B%B7`);
  });

  it('trims surrounding whitespace before encoding', () => {
    expect(buildPeopleSearchUrl('  Olivier  ')).toBe(`${BASE}Olivier`);
  });

  it('throws on empty string', () => {
    expect(() => buildPeopleSearchUrl('')).toThrow();
  });

  it('throws on whitespace-only string', () => {
    expect(() => buildPeopleSearchUrl('   ')).toThrow();
  });
});

describe('LINKEDIN_PROFILE_URL_PATTERN', () => {
  it('matches canonical profile URLs (www + path)', () => {
    expect(
      LINKEDIN_PROFILE_URL_PATTERN.test('https://www.linkedin.com/in/jane-doe')
    ).toBe(true);
  });

  it('matches profile URLs with a trailing slash', () => {
    expect(
      LINKEDIN_PROFILE_URL_PATTERN.test('https://www.linkedin.com/in/jane-doe/')
    ).toBe(true);
  });

  it('matches www-less canonical profile URLs', () => {
    expect(
      LINKEDIN_PROFILE_URL_PATTERN.test('https://linkedin.com/in/jane-doe')
    ).toBe(true);
  });

  it('does not match the feed page', () => {
    expect(
      LINKEDIN_PROFILE_URL_PATTERN.test('https://www.linkedin.com/feed/')
    ).toBe(false);
  });

  it('does not match the search results page', () => {
    expect(
      LINKEDIN_PROFILE_URL_PATTERN.test(
        'https://www.linkedin.com/search/results/people/?keywords=foo'
      )
    ).toBe(false);
  });

  it('does not match profile sub-pages (details/experience etc.)', () => {
    expect(
      LINKEDIN_PROFILE_URL_PATTERN.test(
        'https://www.linkedin.com/in/jane-doe/details/experience'
      )
    ).toBe(false);
  });

  it('does not match http:// scheme', () => {
    expect(
      LINKEDIN_PROFILE_URL_PATTERN.test('http://www.linkedin.com/in/jane-doe')
    ).toBe(false);
  });

  it('does not match an empty path', () => {
    expect(
      LINKEDIN_PROFILE_URL_PATTERN.test('https://www.linkedin.com/in/')
    ).toBe(false);
  });

  it('stays byte-identical to the renderer-side mirror (P2 sync test)', () => {
    // Code-review patch P2: the renderer duplicates this regex at
    // `src/renderer/src/components/ContactDetail/tabs/linkedinProfileUrlPattern.ts`
    // to avoid renderer→main coupling. Any divergence between the two
    // means Save URL is enabled in one context and disabled in the
    // other. Assert source + flags are identical.
    expect(RENDERER_PATTERN.source).toBe(LINKEDIN_PROFILE_URL_PATTERN.source);
    expect(RENDERER_PATTERN.flags).toBe(LINKEDIN_PROFILE_URL_PATTERN.flags);
  });
});
