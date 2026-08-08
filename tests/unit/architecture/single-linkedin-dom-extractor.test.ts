// SPDX-License-Identifier: EUPL-1.2
/**
 * CI guard for Story 57.3 — ONE live-DOM LinkedIn PROFILE selector surface.
 *
 * After 57.3, live-LinkedIn-PROFILE-DOM parsing has exactly one home:
 * `src/shared/linkedin/profileExtractor/` (topCard / experience / contact).
 * The extension content script `extensions/linkedin/content/extractor.js`
 * must NOT re-grow its own profile selectors — it consumes the shared
 * module through the injected bundle global `__pf_extract_profile_fields`.
 *
 * WHY THIS TEST IS SELECTOR-MARKER-BASED (not name/table-based): the real
 * extraction path is `FIELD_READERS` → topCard.ts / experience.ts /
 * contact.ts, which use inline LinkedIn class strings + structural
 * heuristics — NOT the `LINKEDIN_PROFILE_SELECTORS` table. Pinning that
 * table would give false confidence (the actual logic could be gutted and
 * the table untouched) and asserting exact function names is trivially
 * evaded. So this guard asserts on live-DOM LinkedIn PROFILE-selector
 * MARKERS (`.pv-`, `.artdeco-`, `.ivm-`, `.ci-`, `.mn-`, `.pvs-`,
 * `.entity-result`, `EntityPhoto`): they must be ABSENT from extractor.js's
 * profile region and PRESENT in the shared extraction modules.
 *
 * SCOPE: `extractNetworkContacts` (My-Network multi-contact parsing) is a
 * SEPARATE, deliberately-out-of-scope live-DOM surface (it parses a card
 * grid, not a profile). It legitimately keeps its own `.mn-`/`.entity-result`
 * selectors, so it is fenced with `BEGIN/END out-of-scope` sentinels in
 * extractor.js and EXCLUDED from the profile-region assertion below.
 *
 * Uses `node:fs/promises` to dodge the global `vi.mock('fs')` in
 * `tests/setup/vitest.setup.base.ts` (same pattern as the sibling
 * `extension-bundle-sync.test.ts` / `extension-service-worker-wiring.test.ts`).
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const EXTRACTOR = resolve(ROOT, 'extensions/linkedin/content/extractor.js');
const SHARED_CONTACT = resolve(
  ROOT,
  'src/shared/linkedin/profileExtractor/contact.ts'
);
const SHARED_EXPERIENCE = resolve(
  ROOT,
  'src/shared/linkedin/profileExtractor/experience.ts'
);
const LINKEDIN_PARSER = resolve(
  ROOT,
  'src/services/kg/parsers/LinkedInParser.ts'
);

/** Live-DOM LinkedIn PROFILE-selector class-name markers. */
const PROFILE_SELECTOR_MARKERS: readonly RegExp[] = [
  /\.pv-/, // profile-view components (pv-contact-info, pv-top-card, pv-entity)
  /\.artdeco-/, // LinkedIn design-system classes
  /\.ivm-/, // image-view-module (company logos)
  /\.ci-/, // contact-info (ci-phone)
  /\.mn-/, // my-network cards
  /\.pvs-/, // profile-view section (experience list items)
  /\.entity-result/, // search / network result cards
  /EntityPhoto/, // photo circle/square classes
];

const BEGIN_SENTINEL = 'BEGIN out-of-scope live-DOM surface';
const END_SENTINEL = 'END out-of-scope live-DOM surface';

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * The profile-extraction region of extractor.js = the whole file MINUS the
 * fenced My-Network out-of-scope block. Throws if the sentinels are missing
 * so the guard can't silently pass when someone deletes the fence.
 */
function profileRegionOf(src: string): string {
  const begin = src.indexOf(BEGIN_SENTINEL);
  const end = src.indexOf(END_SENTINEL);
  expect(
    begin,
    'extractor.js must fence the My-Network block with a BEGIN sentinel'
  ).toBeGreaterThanOrEqual(0);
  expect(
    end,
    'extractor.js must fence the My-Network block with an END sentinel'
  ).toBeGreaterThan(begin);
  // Drop everything from the line the BEGIN sentinel starts on through the END.
  const beginLineStart = src.lastIndexOf('\n', begin) + 1;
  const endLineEnd = src.indexOf('\n', end);
  return src.slice(0, beginLineStart) + src.slice(endLineEnd + 1);
}

describe('single live-DOM LinkedIn profile selector surface (Story 57.3)', () => {
  let extractorSrc = '';
  let profileRegion = '';
  let contactSrc = '';
  let experienceSrc = '';
  let linkedInParserSrc = '';

  beforeAll(async () => {
    extractorSrc = await readFile(EXTRACTOR, 'utf8');
    profileRegion = profileRegionOf(extractorSrc);
    contactSrc = await readFile(SHARED_CONTACT, 'utf8');
    experienceSrc = await readFile(SHARED_EXPERIENCE, 'utf8');
    linkedInParserSrc = await readFile(LINKEDIN_PARSER, 'utf8');
  });

  it('extractor.js no longer DEFINES the duplicate DOM selector functions', () => {
    expect(extractorSrc).not.toMatch(/function\s+extractTopCardData\b/);
    expect(extractorSrc).not.toMatch(/function\s+extractCurrentExperience\b/);
    expect(extractorSrc).not.toMatch(/function\s+extractContactInfo\b/);
  });

  it("extractor.js's profile region carries NO live-DOM LinkedIn profile selectors", () => {
    for (const marker of PROFILE_SELECTOR_MARKERS) {
      const hit = marker.exec(profileRegion);
      expect(
        hit,
        `profile region of extractor.js must not contain live-DOM ` +
          `LinkedIn selector marker ${marker} (found: ${hit?.[0]}). If this ` +
          `is My-Network parsing, keep it inside the out-of-scope sentinels.`
      ).toBeNull();
    }
  });

  it('the excluded My-Network block still exists (sentinels present, scope honest)', () => {
    // Proves the exclusion above is scoping a real, present block — not
    // vacuously passing because the sentinels (and the network selectors)
    // were removed. The My-Network selectors live ONLY in the fenced block.
    const begin = extractorSrc.indexOf(BEGIN_SENTINEL);
    const end = extractorSrc.indexOf(END_SENTINEL);
    const fenced = extractorSrc.slice(begin, end);
    expect(fenced).toMatch(/\.mn-connection-card/);
    expect(fenced).toMatch(/\.entity-result/);
  });

  it('extractor.js consumes the shared extractor via the injected global', () => {
    expect(extractorSrc).toContain('__pf_extract_profile_fields');
  });

  it('the shared extraction modules DO own the live-DOM profile selectors', () => {
    // contact.ts and experience.ts are on the real extraction path
    // (FIELD_READERS → these), so the selectors must live here, not just
    // in the (unconsumed) selectors.ts table.
    expect(contactSrc).toMatch(/\.pv-contact-info/);
    expect(experienceSrc).toMatch(/\.ivm-|\.pvs-|\.pv-entity/);
  });

  it('the kept Cheerio HTML-STRING parser documents its distinct (non-live-DOM) role', async () => {
    // Story 57.3 AC2 resolved to KEEP-with-role-separation: the parser is
    // reachable via the generic HTML-entity path, so it stays — but it
    // MUST carry the documented-role header separating it from the
    // live-DOM surface, so the two are never confused.
    expect(await fileExists(LINKEDIN_PARSER)).toBe(true);
    expect(linkedInParserSrc).toMatch(/HTML-STRING parser/i);
    expect(linkedInParserSrc).toMatch(/NOT a live browser DOM/i);
  });
});
