// SPDX-License-Identifier: EUPL-1.2
/**
 * CI guard for the Chrome extension's shared profile-extractor bundle.
 *
 * Story 44.4 Task 2.5 / AC9: the bundle at
 * `extensions/linkedin/content/_shared-extractor.bundle.js` is a
 * committed build artifact derived from
 * `src/shared/linkedin/profileExtractor.ts`. If a contributor updates
 * the TS source without re-running `npm run build:extension-bundle`,
 * the bundle goes stale silently — the extension keeps running the
 * old code while everyone else sees the new TS in code review.
 *
 * This test prevents that drift two ways:
 *
 *   1. Re-computing the entry source's SHA-256 and comparing it against
 *      the banner in the committed bundle (cheap, actionable message).
 *   2. Re-running the actual esbuild build in memory and comparing the
 *      full bundle text.
 *
 * (2) is not redundant. The banner hashes ONLY the entry module
 * `profileExtractor.ts`, but esbuild inlines the whole
 * `profileExtractor/` subtree — so editing `profileExtractor/parsing.ts`
 * changed the shipped bundle while leaving the banner SHA identical.
 * The banner check alone passed on a genuinely stale bundle. The
 * build script exports `buildExtensionBundle()` precisely so a CI guard
 * can compare in memory without writing to disk.
 *
 * Same shape as the IPC contract snapshot test: deterministic, runs in
 * the unit suite, fails loudly with an actionable error.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildExtensionBundle } from '../../../scripts/build-extension-bundle.mjs';

const ROOT = resolve(__dirname, '../../..');
const SOURCE = resolve(ROOT, 'src/shared/linkedin/profileExtractor.ts');
const BUNDLE = resolve(
  ROOT,
  'extensions/linkedin/content/_shared-extractor.bundle.js'
);

const BANNER_SHA_RE = /^\/\/ Source SHA-256:\s+([0-9a-f]{64})\s*$/m;

describe('extension shared-extractor bundle sync', () => {
  /**
   * Shared fixture — the committed bundle is read once and reused
   * across all three assertions. Three identical `readFile(BUNDLE)`
   * calls were triggering Sonar's CPD; hoisting also makes the test
   * file 20% shorter.
   */
  let bundleSrc = '';
  let sourceBuf = Buffer.alloc(0);

  beforeAll(async () => {
    [sourceBuf, bundleSrc] = await Promise.all([
      readFile(SOURCE),
      readFile(BUNDLE, 'utf8'),
    ]);
  });

  it('committed bundle banner SHA matches the current TS source', () => {
    const currentSha = createHash('sha256').update(sourceBuf).digest('hex');
    const match = bundleSrc.match(BANNER_SHA_RE);
    expect(
      match,
      `Bundle ${BUNDLE} is missing its "// Source SHA-256: …" banner. ` +
        `Run \`npm run build:extension-bundle\` to regenerate it.`
    ).not.toBeNull();
    const committedSha = match![1];

    expect(
      committedSha,
      `Bundle ${BUNDLE} is stale relative to ${SOURCE}.\n\n` +
        `Run \`npm run build:extension-bundle\` and commit the result.\n\n` +
        `  current  SHA: ${currentSha}\n` +
        `  bundled  SHA: ${committedSha}\n`
    ).toBe(currentSha);
  });

  it('committed bundle byte-matches a fresh build of the whole subtree', async () => {
    const { source: fresh } = await buildExtensionBundle();
    if (fresh !== bundleSrc) {
      // Point at the first divergent line — a raw 19 kB string diff is
      // unreadable in CI output.
      const a = bundleSrc.split('\n');
      const b = fresh.split('\n');
      const i = a.findIndex((line, idx) => line !== b[idx]);
      expect.fail(
        `Bundle ${BUNDLE} is stale relative to src/shared/linkedin/profileExtractor{,/**}.\n\n` +
          `Run \`npm run build:extension-bundle\` and commit the result.\n\n` +
          `  first difference at line ${i + 1}\n` +
          `  committed: ${a[i] ?? '<eof>'}\n` +
          `  rebuilt  : ${b[i] ?? '<eof>'}\n`
      );
    }
    expect(fresh).toBe(bundleSrc);
  });

  it('bundle is a self-contained IIFE exposing the two extension globals', () => {
    // IIFE structure — esbuild emits `(() => { ... })();` or `(function() { ... })();`.
    expect(bundleSrc).toMatch(/^[\s\S]*?\(\s*(\(\s*\)\s*=>|function)/m);
    expect(bundleSrc).toContain('__pf_extract_profile_fields');
    expect(bundleSrc).toContain('__pf_linkedin_selectors');
  });

  it('bundle contains no main-process closure leaks (privacy boundary)', () => {
    // The bundle runs in the page's isolated world via
    // `chrome.scripting.executeScript`. None of these identifiers
    // should reach a LinkedIn page — finding any here would mean the
    // TS source accidentally pulled in main-process code.
    const forbidden = [
      'ipcMain',
      'BrowserWindow',
      'webContents',
      'electron',
      'better-sqlite3',
      'EntityServiceFacade',
      'ObservationRepository',
      'process.env',
    ];
    for (const token of forbidden) {
      expect(
        bundleSrc.includes(token),
        `Bundle leaked main-process identifier "${token}"`
      ).toBe(false);
    }
  });
});
