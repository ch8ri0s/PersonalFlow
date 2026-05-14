// SPDX-License-Identifier: EUPL-1.2
/**
 * CI guard for the Chrome extension's service-worker injection order.
 *
 * Story 44.4 Task 3 / AC2: the extension's background service worker
 * must inject `_shared-extractor.bundle.js` BEFORE `content/extractor.js`
 * so the bundle's `globalThis.__pf_extract_profile_fields` and
 * `globalThis.__pf_linkedin_selectors` are assigned before the extractor
 * runs (and before the manual parity smoke is performed against a real
 * LinkedIn profile).
 *
 * A refactor that swaps the order, drops the bundle from the files
 * array, or breaks the file paths would silently revert the embedded
 * tab's shared-selector contract — `extension-bundle-sync.test.ts`
 * does not catch that, since it only checks the bundle vs. its source.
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

  it("bundle is injected into the page's MAIN world (AC2 devtools-observability)", () => {
    // The bundle exposes `__pf_extract_profile_fields` on globalThis.
    // For the AC2 parity smoke the user calls that global from the
    // page's devtools console, which runs in MAIN world. An ISOLATED
    // injection would make the smoke fail with `ReferenceError`. Pin
    // the world string to MAIN in the bundle's executeScript call.
    const bundleIdx = serviceWorkerSrc.indexOf(BUNDLE_REL);
    expect(bundleIdx).toBeGreaterThanOrEqual(0);
    // Scan a tight window around the bundle's executeScript call for
    // `world: 'MAIN'`. The extractor's executeScript intentionally has
    // no `world` field (defaults to ISOLATED) and must NOT match here.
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
      `bundle's executeScript call must declare \`world: 'MAIN'\`:\n${bundleCall}`
    ).toBe(true);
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
});
