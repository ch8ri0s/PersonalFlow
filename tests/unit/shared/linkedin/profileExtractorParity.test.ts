// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 44.4 AC2 — behaviour-parity smoke, AUTOMATED.
 *
 * The swap of `extensions/linkedin/content/extractor.js` onto the shared
 * module `src/shared/linkedin/profileExtractor.ts` was deferred behind a
 * *manual* parity check against a real LinkedIn profile. Nobody ran it,
 * so two live extractors shipped for months: the SHA guard protected the
 * bundled copy nobody called, and the copy that actually ran had no
 * drift guard at all.
 *
 * This file replaces that manual step. It loads the committed LinkedIn
 * fixtures into happy-dom and runs BOTH implementations over the same
 * DOM:
 *
 *   - the extension's `extractProfileData()` (the real file, evaluated
 *     as-is — no re-implementation), and
 *   - the shared module's `extractProfileFields()`.
 *
 * It then asserts field-by-field equality on the 11-field contact shape.
 *
 * ── Measured result (2026-08-10) ────────────────────────────────────
 * Parity HOLDS on both fixtures: all 11 fields identical.
 * Three divergences exist in DOM shapes the fixtures do not cover; each
 * is pinned below as D1/D2/D3 with the value both sides produce, so a
 * future edit that changes one fails here instead of in production.
 * ────────────────────────────────────────────────────────────────────
 *
 * @vitest-environment happy-dom
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  cleanLinkedInUrl,
  extractProfileFields,
  splitName,
  type ProfileFieldKey,
} from '../../../../src/shared/linkedin/profileExtractor';

const ROOT = resolve(__dirname, '../../../..');
const EXTRACTOR = resolve(ROOT, 'extensions/linkedin/content/extractor.js');
const FIXTURES = resolve(ROOT, 'tests/e2e-extension/fixtures/linkedin-profile');

const PROFILE_HREF = 'https://www.linkedin.com/in/ada-lovelace/';
const PROFILE_PATH = '/in/ada-lovelace/';

const ALL_FIELDS: readonly ProfileFieldKey[] = [
  'first_name',
  'last_name',
  'headline',
  'job_title',
  'company',
  'location',
  'profile_photo_url',
  'company_logo_url',
  'email',
  'phone',
];

type Contact = Record<string, string>;

interface ExtractorWindow {
  location: { href: string; pathname: string };
  __pf_voyager_data?: Record<string, string> | undefined;
  __personalflow_extraction_result?: unknown;
}

/**
 * Story 57.1 wraps the contact in `{ data, meta }` — `meta` carries the
 * extraction-source / selector-failure telemetry. Parity is about the
 * contact fields, so every assertion here unwraps `.data`.
 */
interface ExtractorResult {
  data: Contact;
  meta: { extraction_source: string; selectorFailure: boolean };
}

interface ExtractorModule {
  extractProfileData: () => Promise<ExtractorResult>;
  splitName: (full: string) => { first: string; last: string };
  cleanLinkedInUrl: (url: string) => string;
}

/**
 * Evaluate `extensions/linkedin/content/extractor.js` and hand back its
 * top-level functions.
 *
 * The extension is plain MV3 JavaScript outside the TS build — it has no
 * exports and is normally injected by `chrome.scripting.executeScript`.
 * Evaluating the real file is the whole point: a re-implementation here
 * would test a third copy rather than the code that ships. The source is
 * a repo-committed file read from a fixed path, never runtime input.
 *
 * `window` and `console` are shadowed by parameters so the file's own
 * self-executing IIFE runs against a stub (it sees `about:blank`, takes
 * the "unsupported page" branch and returns immediately). `document` is
 * the real happy-dom document, so both implementations read one DOM.
 */
async function loadExtensionExtractor(
  win: ExtractorWindow
): Promise<ExtractorModule> {
  const src = await readFile(EXTRACTOR, 'utf8');
  const quietConsole = { log() {}, warn() {}, error() {} };
  const factory = new Function(
    'window',
    'document',
    'console',
    `${src}\nreturn { extractProfileData, splitName, cleanLinkedInUrl };`
  );
  return factory(win, document, quietConsole) as ExtractorModule;
}

/** Swap `document.body` for a fixture's body, minus its <script> tags. */
function loadHtmlBody(bodyHtml: string): void {
  const doc = new DOMParser().parseFromString(
    `<!DOCTYPE html><html><body>${bodyHtml}</body></html>`,
    'text/html'
  );
  // The fixtures' inline script exists to trigger a Voyager fetch for
  // the Playwright e2e run. Irrelevant to DOM parity, and it would try
  // to hit the network.
  doc.querySelectorAll('script').forEach((s) => s.remove());
  while (document.body.firstChild) {
    document.body.removeChild(document.body.firstChild);
  }
  for (const node of Array.from(doc.body.childNodes)) {
    document.body.appendChild(document.importNode(node, true));
  }
}

/** Run the shared module and shape its output like the extension's. */
async function runShared(): Promise<Contact> {
  const fields = await extractProfileFields(ALL_FIELDS);
  const out: Contact = { linkedin_url: cleanLinkedInUrl(PROFILE_HREF) };
  for (const key of ALL_FIELDS) out[key] = fields[key] ?? '';
  return out;
}

/** Run the extension's real `extractProfileData()` over the loaded DOM. */
async function runExtension(): Promise<Contact> {
  // Start on about:blank so the file's IIFE takes the no-op branch,
  // then point the stub at the profile before calling the function.
  const win: ExtractorWindow = {
    location: { href: 'about:blank', pathname: '/' },
  };
  const mod = await loadExtensionExtractor(win);
  win.location = { href: PROFILE_HREF, pathname: PROFILE_PATH };
  return (await mod.extractProfileData()).data;
}

/**
 * The extension calls the shared module through the injected bundle
 * global. In Chrome the service worker injects
 * `content/_shared-extractor.bundle.js` into the same ISOLATED world;
 * here we bind the same global to the module under test, which is what
 * makes this a true two-implementation comparison rather than a mock.
 */
beforeAll(async () => {
  (
    globalThis as unknown as { __pf_extract_profile_fields: unknown }
  ).__pf_extract_profile_fields = extractProfileFields;
});

describe('extension ↔ shared extractor parity (AC2)', () => {
  it.each([['profile.html'], ['second-profile.html']])(
    'produces identical fields on fixture %s',
    async (fixture) => {
      loadHtmlBody(await readFile(resolve(FIXTURES, fixture), 'utf8'));
      const [extension, shared] = [await runExtension(), await runShared()];
      expect(extension).toEqual(shared);
    }
  );

  it('extracts the expected values (not merely two identical blanks)', async () => {
    loadHtmlBody(await readFile(resolve(FIXTURES, 'profile.html'), 'utf8'));
    expect(await runExtension()).toEqual({
      first_name: 'Ada',
      last_name: 'Lovelace',
      headline: 'Principal Software Engineer at Analytical Engines Inc.',
      job_title: 'Principal Software Engineer',
      company: 'Analytical Engines Inc.',
      location: 'San Francisco Bay Area',
      linkedin_url: 'https://www.linkedin.com/in/ada-lovelace',
      profile_photo_url: '',
      company_logo_url: '',
      email: '',
      phone: '',
    });
  });

  it('does not fail silently when the shared bundle was not injected', async () => {
    loadHtmlBody(await readFile(resolve(FIXTURES, 'profile.html'), 'utf8'));
    const g = globalThis as unknown as { __pf_extract_profile_fields: unknown };
    const saved = g.__pf_extract_profile_fields;
    g.__pf_extract_profile_fields = undefined;
    try {
      // Story 57.1 chose graceful degradation over throwing: a missing
      // bundle must not crash and lose the whole capture. But an empty
      // contact must never look like a SUCCESSFUL empty profile, or the
      // popup could overwrite a good record with blanks — so the miss has
      // to surface through `selectorFailure`. That flag is the entire
      // safety mechanism here; assert it, not just the empty fields.
      const win: ExtractorWindow = {
        location: { href: 'about:blank', pathname: '/' },
      };
      const mod = await loadExtensionExtractor(win);
      win.location = { href: PROFILE_HREF, pathname: PROFILE_PATH };

      const result = await mod.extractProfileData();
      expect(result.data.first_name).toBe('');
      expect(result.data.company).toBe('');
      expect(result.meta.selectorFailure).toBe(true);
    } finally {
      g.__pf_extract_profile_fields = saved;
    }
  });
});

/**
 * DOM shapes the two committed fixtures do not exercise. Each case
 * records what the extension produces and what the shared module
 * produces on its own — where they differ, the difference is deliberate
 * and explained.
 */
describe('parity beyond the fixtures (pinned divergences)', () => {
  const TOP_CARD = (headline: string, extra = '') => `
    <div class="scaffold-layout__main"><section>
      <h1>Grace Hopper</h1><p>${headline}</p>
      <span>Boston, Massachusetts</span>${extra}
    </section></div>`;

  it('D1: extension keeps a structureless headline as the last-resort job title', async () => {
    loadHtmlBody(TOP_CARD('Building resilient distributed systems'));
    const [extension, shared] = [await runExtension(), await runShared()];
    // Shared refuses to synthesize from an unstructured headline so a
    // free-form bio never leaks into job_title AND company…
    expect(shared.job_title).toBe('');
    // …but the extension has always shown the headline as a job title of
    // last resort, and the popup pre-fills that field for the user to
    // edit. The wrapper re-applies it at the call site (see the D1 note
    // in extractor.js) rather than loosening the shared guard, which the
    // embedded-tab consumer also relies on.
    expect(extension.job_title).toBe('Building resilient distributed systems');
    expect(extension.company).toBe('');
  });

  it('D2: an unpadded "Title|Company" headline splits in BOTH implementations', async () => {
    // Was a real divergence: the shared parser required " | " with
    // spaces and returned nothing for the unpadded form, while the
    // extension's regex accepted it. Fixed in profileExtractor/parsing.ts
    // rather than papered over here.
    loadHtmlBody(TOP_CARD('Chief Technology Officer|Hopper Systems'));
    const [extension, shared] = [await runExtension(), await runShared()];
    expect(extension).toEqual(shared);
    expect(shared.job_title).toBe('Chief Technology Officer');
    expect(shared.company).toBe('Hopper Systems');
  });

  it('D3: a ghost avatar on a known selector now falls through to the real photo', async () => {
    loadHtmlBody(
      TOP_CARD(
        'Principal Engineer at Hopper Systems',
        `<img class="pv-top-card__photo" src="https://media.example.com/ghost-person.png" width="100" height="100"/>
         <img src="https://media.example.com/real-headshot.png" width="100" height="100"/>`
      )
    );
    const [extension, shared] = [await runExtension(), await runShared()];
    // Pre-swap the extension stopped at the ghost placeholder and
    // returned no photo at all. The shared module keeps looking. The
    // swap hands the extension that improvement.
    expect(extension).toEqual(shared);
    expect(shared.profile_photo_url).toBe(
      'https://media.example.com/real-headshot.png'
    );
  });

  it.each([
    [
      'class-based single-role experience card',
      `<div class="scaffold-layout__main">
        <section><h1>Grace Hopper</h1><p>Principal Engineer at Hopper Systems</p><span>Boston, Massachusetts</span></section>
        <section><div id="experience"></div><h2>Experience</h2>
          <ul><li class="pvs-list__paged-list-item">
            <img class="ivm-view-attr__img--centered" src="https://media.example.com/logo.png"/>
            <span aria-hidden="true">Principal Engineer</span>
            <span aria-hidden="true">Hopper Systems · Full-time</span>
            <span aria-hidden="true">2019 - Present · 6 yrs</span>
          </li></ul></section></div>`,
    ],
    [
      'modern experience card with no canonical classes',
      `<div class="scaffold-layout__main">
        <section><h1>Grace Hopper</h1><p>Principal Engineer at Hopper Systems</p><span>Boston, Massachusetts</span></section>
        <section><h2>Experience</h2>
          <ul><li>
            <a href="/company/hopper-systems/"><span>Hopper Systems</span></a>
            <div style="font-weight:700;font-size:16px">Principal Engineer</div>
            <div style="font-weight:400;font-size:14px">2019 - Present</div>
          </li></ul></section></div>`,
    ],
    [
      'contact-info overlay open',
      `<div class="scaffold-layout__main"><section><h1>Grace Hopper</h1>
         <p>Principal Engineer at Hopper Systems</p><span>Boston, Massachusetts</span></section></div>
       <div class="pv-contact-info"><a href="mailto:grace@example.com">grace@example.com</a>
         <div class="ci-phone"><span class="t-14">+1 555 0100</span></div></div>`,
    ],
    ['page with no main column at all', `<div><p>nothing here</p></div>`],
  ])('stays in parity on a %s', async (_name, html) => {
    loadHtmlBody(html);
    expect(await runExtension()).toEqual(await runShared());
  });
});

describe('Voyager overlay removal (regression guard)', () => {
  it('ignores a __pf_voyager_data global and reads only the DOM', async () => {
    // The interceptor was a MAIN-world content script writing
    // `window.__pf_voyager_data`, while this extractor runs in the
    // ISOLATED world — separate JS globals — so the overlay could never
    // be read here and every capture had always fallen through to the
    // DOM path. Rather than bridge the two worlds (which would have meant
    // genuinely harvesting LinkedIn's private internal API), the
    // interceptor was deleted. This pins that the extractor no longer
    // consults that global, so nobody can quietly resurrect a dead
    // cross-world path and believe it is doing something.
    loadHtmlBody(await readFile(resolve(FIXTURES, 'profile.html'), 'utf8'));

    const win: ExtractorWindow = {
      location: { href: 'about:blank', pathname: '/' },
    };
    const mod = await loadExtensionExtractor(win);
    win.location = { href: PROFILE_HREF, pathname: PROFILE_PATH };
    win.__pf_voyager_data = {
      firstName: 'Voyager',
      lastName: 'Overlay',
      headline: 'Voyager Headline',
      jobTitle: 'Voyager Job Title',
      company: 'Voyager Company',
      companyLogoUrl: 'https://media.example.com/voyager-logo.png',
      profileUrl: `/voyager/api/identity/dash/profiles${PROFILE_PATH}`,
    };

    // Byte-identical to the pure-DOM extraction: not one overlay value
    // leaks through, and the global is left untouched rather than consumed.
    const result = await mod.extractProfileData();
    expect(result.data).toEqual(await runShared());
    expect(win.__pf_voyager_data).toBeDefined();

    // Story 57.1 telemetry stays honest: with the branch gone, a capture
    // can never report 'voyager', not even when the global is present.
    expect(result.meta.extraction_source).toBe('dom');
  });
});

describe('pure helpers kept in extractor.js mirror the shared ones', () => {
  // `splitName` / `cleanLinkedInUrl` stay in extractor.js for the My
  // Network card walk (outside the profile-only shared module) and
  // because the bundle exposes no pure-helper globals. Pin the
  // equivalence so the two copies cannot drift.
  const NAMES = ['Ada Lovelace', 'Cher', '  Jean  Luc  Picard ', ''];
  const URLS = [
    'https://www.linkedin.com/in/ada-lovelace/',
    'https://www.linkedin.com/in/ada-lovelace?trk=nav',
    'not a url',
  ];

  it('splitName and cleanLinkedInUrl agree with the shared module', async () => {
    const mod = await loadExtensionExtractor({
      location: { href: 'about:blank', pathname: '/' },
    });
    for (const name of NAMES) {
      expect(mod.splitName(name), name).toEqual(splitName(name));
    }
    for (const url of URLS) {
      expect(mod.cleanLinkedInUrl(url), url).toBe(cleanLinkedInUrl(url));
    }
  });
});
