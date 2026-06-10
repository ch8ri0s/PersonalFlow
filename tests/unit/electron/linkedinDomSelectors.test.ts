// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Embedded LinkedIn tab — script-builder tests.
 *
 * Story 44.3 shipped the original 2-field (`company` + `jobTitle`)
 * version of this module. Story 44.4 lifted the selector list to a
 * shared module (`src/shared/linkedin/profileExtractor`) and extended
 * the default field set to four (`headline`, `location` added). Later
 * fix: the embedded tab switched from a CSS-selector-only script to
 * inlining the shared-extractor bundle so it uses the same
 * class-based + visual-hierarchy + headline-parse fallback chain as
 * the Chrome extension. This fixed the "all selectors missed" failure
 * mode on modern LinkedIn profiles with rotated class names.
 *
 * The tests here cover the embedded tab's contract specifically:
 *  - The emitted JS source has no main-process closure leaks
 *    (privacy boundary preserved from 44.3).
 *  - The default field set is statically declared at four values —
 *    callers MUST NOT widen it from runtime input.
 *  - The emitted script inlines the supplied bundle source and
 *    invokes the bundle's `__pf_extract_profile_fields` global with
 *    the requested field subset.
 */
import { describe, it, expect } from 'vitest';
import { runInNewContext } from 'node:vm';
import {
  EMBEDDED_TAB_DEFAULT_FIELDS,
  LINKEDIN_PROFILE_SELECTORS,
  buildProfileExtractionScriptFromBundle,
  buildContentBlobScriptFromBundle,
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

describe('buildProfileExtractionScriptFromBundle', () => {
  /**
   * Tiny fake bundle: installs `__pf_extract_profile_fields` on the
   * global scope with deterministic per-field output we can assert on.
   * The real bundle is exercised by
   * `tests/unit/shared/linkedin/profileExtractor.test.ts` and the
   * sync guard in `tests/unit/architecture/extension-bundle-sync.test.ts`
   * — this suite tests the GLUE between bundle and IPC handler, not
   * the extractor itself.
   */
  const FAKE_BUNDLE = `
globalThis.__pf_extract_profile_fields = async (fields) => {
  const out = {};
  for (const f of fields) {
    out[f] = 'value:' + f;
  }
  return out;
};
`;

  /**
   * Bundle that fails to install the global. The wrapper must defend
   * against this by returning `null` so the calling service can map
   * it to its "all-null" selector-failure shape.
   */
  const BROKEN_BUNDLE = `// no global installed`;

  it('returns a non-empty JS source string', () => {
    const script = buildProfileExtractionScriptFromBundle(FAKE_BUNDLE);
    expect(typeof script).toBe('string');
    expect(script.length).toBeGreaterThan(0);
  });

  it('inlines the supplied bundle source verbatim', () => {
    const script = buildProfileExtractionScriptFromBundle(FAKE_BUNDLE);
    expect(script).toContain(FAKE_BUNDLE);
  });

  it('calls __pf_extract_profile_fields with the default field set', () => {
    const script = buildProfileExtractionScriptFromBundle(FAKE_BUNDLE);
    expect(script).toContain('__pf_extract_profile_fields');
    expect(script).toContain(JSON.stringify(EMBEDDED_TAB_DEFAULT_FIELDS));
  });

  it('honours an explicit fields argument — restricts the emitted field list', () => {
    const script = buildProfileExtractionScriptFromBundle(FAKE_BUNDLE, [
      'company',
    ]);
    expect(script).toContain(JSON.stringify(['company']));
    // The default set must NOT appear when the caller passes its own subset.
    expect(script).not.toContain(JSON.stringify(EMBEDDED_TAB_DEFAULT_FIELDS));
  });

  it('does not leak main-process / Electron identifiers into the page', () => {
    const script = buildProfileExtractionScriptFromBundle(FAKE_BUNDLE);
    // The wrapper itself adds no closure variables from the main
    // process — only the supplied bundle source plus a static fields
    // JSON literal cross the boundary.
    expect(script).not.toMatch(/ipcMain/);
    expect(script).not.toMatch(/PersonalFLOW/i);
    expect(script).not.toMatch(/process\.env/);
    expect(script).not.toMatch(/__dirname/);
    expect(script).not.toMatch(/EntityServiceFacade/);
    expect(script).not.toMatch(/BrowserWindow/);
    expect(script).not.toMatch(/webContents/);
  });

  it('emitted script resolves with the bundle output for the four default fields', async () => {
    const ctx: Record<string, unknown> = { globalThis: {} };
    (ctx as { globalThis: Record<string, unknown> }).globalThis = ctx;
    const promise = runInNewContext(
      buildProfileExtractionScriptFromBundle(FAKE_BUNDLE),
      ctx
    ) as Promise<unknown>;
    await expect(promise).resolves.toEqual({
      company: 'value:company',
      job_title: 'value:job_title',
      headline: 'value:headline',
      location: 'value:location',
    });
  });

  it('emitted script resolves with null when the bundle fails to install the global', async () => {
    const ctx: Record<string, unknown> = { globalThis: {} };
    (ctx as { globalThis: Record<string, unknown> }).globalThis = ctx;
    const promise = runInNewContext(
      buildProfileExtractionScriptFromBundle(BROKEN_BUNDLE),
      ctx
    ) as Promise<unknown>;
    await expect(promise).resolves.toBeNull();
  });

  it('LINKEDIN_PROFILE_SELECTORS re-export remains stable for downstream consumers', () => {
    // Smoke-check that the re-export still exposes the same four
    // default-field selector lists used by the extractor and any
    // external tooling that audits the wire shape.
    for (const field of EMBEDDED_TAB_DEFAULT_FIELDS) {
      expect(LINKEDIN_PROFILE_SELECTORS[field].length).toBeGreaterThan(0);
    }
  });
});

describe('buildContentBlobScriptFromBundle (P3 — AI-enrich content capture)', () => {
  const FAKE_BUNDLE = `
globalThis.__pf_extract_profile_content = (maxChars) => {
  const text = 'About: builder. Experience: Staff Engineer at Acme.';
  return { visibleText: text.slice(0, maxChars) };
};
`;
  const BROKEN_BUNDLE = `// no global installed`;

  it('inlines the supplied bundle source and calls the content global with the cap', () => {
    const script = buildContentBlobScriptFromBundle(FAKE_BUNDLE, 5000);
    expect(script).toContain(FAKE_BUNDLE);
    expect(script).toContain('__pf_extract_profile_content');
    expect(script).toContain('5000');
  });

  it('does not leak main-process / Electron identifiers into the page', () => {
    const script = buildContentBlobScriptFromBundle(FAKE_BUNDLE);
    expect(script).not.toMatch(/ipcMain/);
    expect(script).not.toMatch(/process\.env/);
    expect(script).not.toMatch(/__dirname/);
    expect(script).not.toMatch(/webContents/);
    expect(script).not.toMatch(/AIProviderManager/);
  });

  it('emitted script resolves with the { visibleText } blob (capped)', async () => {
    const ctx: Record<string, unknown> = { globalThis: {} };
    (ctx as { globalThis: Record<string, unknown> }).globalThis = ctx;
    const promise = runInNewContext(
      buildContentBlobScriptFromBundle(FAKE_BUNDLE, 10),
      ctx
    ) as Promise<unknown>;
    await expect(promise).resolves.toEqual({ visibleText: 'About: bui' });
  });

  it('emitted script resolves with null when the bundle fails to install the global', async () => {
    const ctx: Record<string, unknown> = { globalThis: {} };
    (ctx as { globalThis: Record<string, unknown> }).globalThis = ctx;
    const promise = runInNewContext(
      buildContentBlobScriptFromBundle(BROKEN_BUNDLE),
      ctx
    ) as Promise<unknown>;
    await expect(promise).resolves.toBeNull();
  });
});
