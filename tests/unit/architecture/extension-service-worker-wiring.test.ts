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

  it('both files are passed to a single chrome.scripting.executeScript call', () => {
    // Chrome MV3 guarantees sequential execution within one `files: [...]`
    // call in the same isolated world — that's what makes the ordering
    // assertion above load-bearing. A split into two executeScript calls
    // would still work but loses that atomicity, so the wiring style is
    // pinned here.
    const execIdx = serviceWorkerSrc.indexOf('chrome.scripting.executeScript');
    expect(execIdx).toBeGreaterThanOrEqual(0);
    // Look forward from the first executeScript for the bundle within a
    // reasonable window — guards against an accidental split where the
    // bundle moves into a separate executeScript above this one.
    const window = serviceWorkerSrc.slice(execIdx, execIdx + 600);
    expect(window).toContain(BUNDLE_REL);
    expect(window).toContain(EXTRACTOR_REL);
  });
});
