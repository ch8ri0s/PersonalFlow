// SPDX-License-Identifier: EUPL-1.2
/**
 * CI guard for the Chrome extension's service-worker injection order.
 *
 * Story 44.4 Task 3.1 (swap complete): `content/extractor.js` now CALLS
 * `globalThis.__pf_extract_profile_fields` instead of carrying its own
 * mirrored copy of the selectors. Three properties therefore have to
 * hold, and none of them are covered by `extension-bundle-sync.test.ts`
 * (which only checks the bundle against its TS source):
 *
 *   1. the bundle is injected BEFORE the extractor, so the global is
 *      assigned by the time the extractor's IIFE runs;
 *   2. BOTH land in the same, default (ISOLATED) world — cross-world
 *      globals are invisible to each other, so a `world: 'MAIN'` on
 *      either call turns every capture into an immediate throw. It also
 *      keeps extension code off LinkedIn's own page globals;
 *   3. the extractor genuinely calls the global. Before the swap the
 *      bundle was injected on every capture and nothing ever read it —
 *      dead code shipped onto a third party's page, while the SHA guard
 *      protected the copy nobody ran.
 *
 * Uses `node:fs/promises` rather than `node:fs` to dodge the global
 * `vi.mock('fs')` in `tests/setup/vitest.setup.base.ts` (Phase 10 mock
 * stubs `existsSync`/`readFileSync` to always return false / a literal
 * string). Same pattern as `extension-bundle-sync.test.ts`.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const SERVICE_WORKER = resolve(
  ROOT,
  'extensions/linkedin/background/service-worker.js'
);
const BUNDLE = resolve(
  ROOT,
  'extensions/linkedin/content/_shared-extractor.bundle.js'
);
const EXTRACTOR = resolve(ROOT, 'extensions/linkedin/content/extractor.js');

const BUNDLE_REL = 'content/_shared-extractor.bundle.js';
const EXTRACTOR_REL = 'content/extractor.js';

/**
 * Strip `//` and block comments so a doc comment can never satisfy a
 * "the code references X" assertion. Deliberately naive (it also blanks
 * comment-like sequences inside string literals) — that direction is
 * safe here: it can only make an assertion stricter, never looser.
 */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

describe('extension service-worker wiring (Story 44.4 Task 3)', () => {
  let serviceWorkerSrc = '';

  beforeAll(async () => {
    serviceWorkerSrc = await readFile(SERVICE_WORKER, 'utf8');
  });

  it('both injected files exist on disk', async () => {
    expect(await fileExists(BUNDLE), `missing ${BUNDLE}`).toBe(true);
    expect(await fileExists(EXTRACTOR), `missing ${EXTRACTOR}`).toBe(true);
  });

  it('service worker injects the shared bundle BEFORE the extractor', () => {
    const bundleIdx = serviceWorkerSrc.indexOf(BUNDLE_REL);
    const extractorIdx = serviceWorkerSrc.indexOf(EXTRACTOR_REL);
    expect(
      bundleIdx,
      `service worker must reference "${BUNDLE_REL}"`
    ).toBeGreaterThanOrEqual(0);
    expect(
      extractorIdx,
      `service worker must reference "${EXTRACTOR_REL}"`
    ).toBeGreaterThanOrEqual(0);
    expect(
      bundleIdx,
      `bundle must be injected before extractor.js so the bundle's ` +
        `globalThis.__pf_* globals exist when the extractor runs`
    ).toBeLessThan(extractorIdx);
  });

  it('bundle is NOT injected into the page MAIN world', () => {
    // The bundle exposes `__pf_extract_profile_fields` on globalThis and
    // `extractor.js` reads it back. Both run in the default ISOLATED
    // world, so a `world: 'MAIN'` here would hide the global from the
    // extractor (capture throws) AND put our code on LinkedIn's page for
    // no reason. Scan a tight window around the bundle's executeScript
    // call.
    const bundleIdx = serviceWorkerSrc.indexOf(BUNDLE_REL);
    expect(bundleIdx).toBeGreaterThanOrEqual(0);
    const bundleCallStart = serviceWorkerSrc.lastIndexOf(
      'chrome.scripting.executeScript',
      bundleIdx
    );
    expect(bundleCallStart).toBeGreaterThanOrEqual(0);
    const bundleCallEnd = serviceWorkerSrc.indexOf('});', bundleIdx);
    expect(bundleCallEnd).toBeGreaterThan(bundleCallStart);
    const bundleCall = serviceWorkerSrc.slice(bundleCallStart, bundleCallEnd);
    expect(
      /world\s*:\s*['"]MAIN['"]/.test(bundleCall),
      `bundle's executeScript call must NOT declare \`world: 'MAIN'\`:\n${bundleCall}`
    ).toBe(false);
  });

  it('extractor is injected into the default ISOLATED world', () => {
    // The extractor writes `window.__personalflow_extraction_result` in
    // its world; the subsequent poll executeScript reads it back from
    // the same world. Both MUST be ISOLATED — either explicit or
    // (equivalently) by omission of the `world` field. Pinning here
    // prevents an accidental copy-paste that promotes the extractor to
    // MAIN and breaks the existing read flow.
    const extractorIdx = serviceWorkerSrc.indexOf(EXTRACTOR_REL);
    expect(extractorIdx).toBeGreaterThanOrEqual(0);
    const extractorCallStart = serviceWorkerSrc.lastIndexOf(
      'chrome.scripting.executeScript',
      extractorIdx
    );
    const extractorCallEnd = serviceWorkerSrc.indexOf('});', extractorIdx);
    const extractorCall = serviceWorkerSrc.slice(
      extractorCallStart,
      extractorCallEnd
    );
    expect(
      /world\s*:\s*['"]MAIN['"]/.test(extractorCall),
      `extractor's executeScript call must NOT declare \`world: 'MAIN'\`:\n${extractorCall}`
    ).toBe(false);
  });

  it('extractor actually CALLS the injected shared global', async () => {
    // The regression this pins: for the whole deferral window the
    // bundle was injected on every capture and `extractor.js` only ever
    // mentioned `__pf_extract_profile_fields` in a doc comment. Strip
    // comments before searching so a comment can never satisfy it again.
    const src = await readFile(EXTRACTOR, 'utf8');
    const code = stripComments(src);
    expect(
      code.includes('__pf_extract_profile_fields'),
      'extractor.js must reference the shared global in CODE, not only in a comment'
    ).toBe(true);
    expect(
      /__pf_extract_profile_fields/.test(code) && /await\s+\w+\(/.test(code),
      'extractor.js must invoke the shared extractor'
    ).toBe(true);
  });

  it('extractor no longer carries its own copy of the profile selectors', async () => {
    // Story 44.4's rule was "selector fixes MUST land in
    // profileExtractor.ts first, then be mirrored here" — a two-copy
    // arrangement nothing enforced. After the swap there is one copy;
    // these selector strings must exist only in the shared module.
    const code = stripComments(await readFile(EXTRACTOR, 'utf8'));
    // Profile-page selectors only. The My Network card walk legitimately
    // still lives in extractor.js (the shared module is profile-only),
    // so its selectors are not listed here.
    const sharedOnlySelectors = [
      '.pvs-list__paged-list-item',
      '.pv-top-card-profile-picture__image--show',
      '.pv-top-card__photo',
      '.pv-contact-info',
      'section.experience-section',
      'img[data-anonymize="headshot-photo"]',
      '.pv-entity__secondary-title',
    ];
    for (const selector of sharedOnlySelectors) {
      expect(
        code.includes(selector),
        `extractor.js re-introduced profile selector "${selector}" — ` +
          `it belongs in src/shared/linkedin/profileExtractor/ only`
      ).toBe(false);
    }
  });
});
