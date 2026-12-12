// SPDX-License-Identifier: EUPL-1.2
/**
 * Helpers for the first-run walkthrough (Story 93.10,
 * `workflows/onboarding-first-run-walkthrough.spec.ts`).
 *
 * - `contactsCsv`: a deterministic CSV fixture (distinct names and emails,
 *   25 companies), built in memory and handed to the file input as a buffer.
 * - `importCsvThroughDialog`: step 1's "Import a file" row → the import
 *   dialog → the CSV wizard → the report → Close.
 * - `watchFilledPane` / `filledPaneAt`: an in-page watch that stamps the first
 *   moment the graph pane is filled (SM-L1's stop condition).
 * - `auditAtBothSizes`: axe (WCAG 2.1 A/AA, any impact) at 1024×716 and at
 *   200% zoom, plus the no-horizontal-scroll check at 200%.
 * - `emitSmL1`: the SM-L1 measurement on stdout, in `results.json` and as a
 *   GitHub Actions notice; asserted only when `PF_SM_L1_BUDGET_MS` is set.
 * - `loadLocale` / `translate` / `englishOnlyStrings`: the real locale files,
 *   so the walk is driven by the same words the user reads.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  expect,
  type ElectronApplication,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { launchElectronApp } from '../fixtures/electron-app.fixture';
import {
  auditAccessibility,
  WCAG21_TAGS,
  type A11yViolation,
} from './a11y-checker';

// ─── A true first launch ──────────────────────────────────────────

/**
 * `launchElectronApp()` on a profile no earlier launch has touched.
 * `ELECTRON_USER_DATA` isolates the database, but Chromium's own profile
 * (localStorage, which caches the onboarding status) stays at Electron's
 * default path and is shared by every e2e launch on the machine: a cached
 * "step 3" from an earlier run would skip `/welcome`. `--user-data-dir`
 * gives this launch its own Chromium profile, as on a real fresh install.
 */
export async function launchFirstRun(): ReturnType<typeof launchElectronApp> {
  const profileDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'personalflow-e2e-profile-')
  );
  const removeProfile = () =>
    fs.rmSync(profileDir, { recursive: true, force: true });
  let launched: Awaited<ReturnType<typeof launchElectronApp>>;
  try {
    launched = await launchElectronApp({
      args: [`--user-data-dir=${profileDir}`],
    });
  } catch (error) {
    removeProfile();
    throw error;
  }
  return {
    ...launched,
    cleanup: async () => {
      try {
        await launched.cleanup();
      } finally {
        removeProfile();
      }
    },
  };
}

// ─── Locales ──────────────────────────────────────────────────────

type LocaleTree = { [key: string]: string | LocaleTree };

const LOCALE_DIR = path.join(process.cwd(), 'src/renderer/src/i18n/locales');

/** The renderer's locale file for `language`, parsed. */
export function loadLocale(language: 'en' | 'fr'): LocaleTree {
  return JSON.parse(
    fs.readFileSync(path.join(LOCALE_DIR, `${language}.json`), 'utf8')
  ) as LocaleTree;
}

/** Every leaf of a locale tree, keyed by its dotted path. */
export function flattenLocale(
  tree: LocaleTree,
  prefix = ''
): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const dotted = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(dotted, value);
    else for (const [k, v] of flattenLocale(value, dotted)) out.set(k, v);
  }
  return out;
}

/**
 * A plain (non-plural) value from a locale, with `{{name}}` placeholders
 * filled. Throws on a missing key so a renamed key fails loudly.
 */
export function translate(
  locale: LocaleTree,
  key: string,
  values: Record<string, string | number> = {}
): string {
  const raw = flattenLocale(locale).get(key);
  if (raw === undefined) throw new Error(`No locale value for ${key}`);
  return raw.replaceAll(/\{\{\s*(\w+)(?:,[^}]*)?\s*\}\}/g, (_, name: string) =>
    String(values[name] ?? '')
  );
}

/**
 * English values that a French screen must never show: values that differ
 * from every French value, with no placeholder or markup (those are never a
 * whole text node as written). Compared against whole text nodes, so short
 * words never match inside a longer French sentence. Known limitation:
 * interpolated values (`{{name}}`, `<count>`) are never matched.
 */
export function englishOnlyStrings(): Set<string> {
  const en = flattenLocale(loadLocale('en'));
  const frValues = new Set(
    [...flattenLocale(loadLocale('fr')).values()].map((value) => value.trim())
  );
  const out = new Set<string>();
  for (const value of en.values()) {
    const text = value.trim();
    if (text.length < 2 || /[{}<>]/.test(text)) continue;
    if (!/[a-z]/i.test(text)) continue;
    if (frValues.has(text)) continue;
    out.add(text);
  }
  return out;
}

/**
 * Visible text nodes under `body` that equal an English-only value. `userText`
 * is text the user brought (e.g. a CSV file's column headers), never copy.
 */
export async function englishFallbacks(
  page: Page,
  englishOnly: ReadonlySet<string>,
  userText: ReadonlySet<string> = new Set()
): Promise<string[]> {
  const nodes = await page.evaluate(() => {
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT
    );
    const texts: string[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      if (!parent || parent.closest('script, style')) continue;
      if (!parent.checkVisibility({ visibilityProperty: true })) continue;
      const text = node.textContent?.trim();
      if (text) texts.push(text);
    }
    return texts;
  });
  return [
    ...new Set(
      nodes.filter((text) => englishOnly.has(text) && !userText.has(text))
    ),
  ];
}

// ─── The CSV fixture ──────────────────────────────────────────────

const FIRST_NAMES = [
  'Amelia',
  'Bruno',
  'Chiara',
  'Dmitri',
  'Elodie',
  'Farid',
  'Greta',
  'Hiroshi',
  'Ingrid',
  'Joaquin',
  'Katarina',
  'Lorenzo',
  'Mireille',
  'Nikolai',
  'Oksana',
  'Pascal',
  'Quentin',
  'Rosalind',
  'Sebastian',
  'Thandiwe',
] as const;

const LAST_NAMES = [
  'Abernathy',
  'Bergström',
  'Castellano',
  'Dubois',
  'Eriksen',
  'Fitzgerald',
  'Gonzaga',
  'Hartmann',
  'Ishikawa',
  'Jovanovic',
  'Kowalczyk',
  'Lindqvist',
  'Montgomery',
  'Nakamura',
  'Okonkwo',
  'Pellegrini',
  'Quiroga',
  'Rasmussen',
  'Sandoval',
  'Thibodeaux',
  'Underwood',
  'Vasquez',
  'Whitfield',
  'Yamamoto',
  'Zielinski',
] as const;

const COMPANIES = [
  'Alder Analytics',
  'Birchway Logistics',
  'Cedar Health',
  'Driftwood Media',
  'Elmstone Energy',
  'Fernhill Foods',
  'Glenmoor Capital',
  'Hollow Oak Labs',
  'Ironbark Systems',
  'Juniper Legal',
  'Kestrel Robotics',
  'Larchfield Studios',
  'Maplecrest Retail',
  'Northpine Insurance',
  'Oakridge Pharma',
  'Pinewood Software',
  'Quillwood Publishing',
  'Redwood Mobility',
  'Sprucegate Hotels',
  'Thornbury Telecom',
  'Umberleaf Design',
  'Valewood Aerospace',
  'Willowbrook Finance',
  'Yewdale Education',
  'Zephyr Marine',
] as const;

const JOB_TITLES = [
  'Product Manager',
  'Data Engineer',
  'Account Executive',
  'Head of Design',
  'Operations Lead',
] as const;

export interface CsvFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** Turn a name into an ASCII email local part. */
function emailPart(value: string): string {
  return value
    .normalize('NFD')
    .replaceAll(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replaceAll(/[^a-z]/g, '');
}

/** The fixture's column headers (user data on the mapping screen). */
export const CSV_HEADERS = [
  'First Name',
  'Last Name',
  'Email',
  'Company',
  'Job Title',
] as const;

/**
 * `count` contacts (at most 500) with distinct names and emails, spread over
 * the 25 companies. Every name pairs a first name with a different last name,
 * so no two rows are near-duplicates for the dedup scorer.
 */
export function contactsCsv(count: number, name = 'contacts.csv'): CsvFile {
  const max = FIRST_NAMES.length * LAST_NAMES.length;
  if (count > max) throw new Error(`contactsCsv: at most ${max} rows`);
  const rows = [CSV_HEADERS.join(',')];
  for (let index = 0; index < count; index += 1) {
    const first = FIRST_NAMES[index % FIRST_NAMES.length];
    const last = LAST_NAMES[Math.floor(index / FIRST_NAMES.length)];
    const company = COMPANIES[index % COMPANIES.length];
    const title = JOB_TITLES[index % JOB_TITLES.length];
    const email = `${emailPart(first)}.${emailPart(last)}@${emailPart(company)}.example`;
    rows.push([first, last, email, company, title].join(','));
  }
  return {
    name,
    mimeType: 'text/csv',
    buffer: Buffer.from(`${rows.join('\n')}\n`, 'utf8'),
  };
}

/** How many distinct companies the first `count` rows name. */
export function companyCount(count: number): number {
  return Math.min(count, COMPANIES.length);
}

// ─── Import through step 1's dialog ───────────────────────────────

export interface ImportThroughDialogOptions {
  /** The "Import a file" row's accessible name, in the current language. */
  rowName: string;
  file: CsvFile;
  /** English only: the validation banner's exact row count. */
  expectAllPassed?: number;
  /**
   * Called on each screen of the dialog (e.g. axe, the fr check): `upload`,
   * `mapping`, `validation`, `options` and `report` (before Close).
   */
  onScreen?: (screen: string) => Promise<void>;
  /** Opens the dialog instead of a click on the row's button. */
  open?: () => Promise<void>;
  /** How long the import itself may take. */
  importTimeout?: number;
}

/**
 * Step 1's "Import a file" → the dialog → upload → mapping → validation →
 * options → execution → the report's Close. Returns once the dialog is gone.
 */
export async function importCsvThroughDialog(
  page: Page,
  options: ImportThroughDialogOptions
): Promise<void> {
  const { rowName, file, expectAllPassed } = options;
  const onScreen = options.onScreen ?? (async () => {});
  if (options.open) await options.open();
  else await page.getByRole('button', { name: rowName }).click();
  const dialog = page.getByTestId('import-file-dialog');
  await expect(dialog).toBeVisible();
  await onScreen('upload');

  await dialog.getByTestId('csv-upload-zone-input').setInputFiles(file);

  const mappingNext = dialog.getByTestId('column-mapping-interface-next');
  await expect(mappingNext).toBeEnabled({ timeout: 15_000 });
  await onScreen('mapping');
  await mappingNext.click();

  await dialog.getByTestId('validation-results-start').click();
  const success = dialog.getByTestId('validation-results-success');
  await expect(success).toBeVisible({ timeout: 60_000 });
  if (expectAllPassed !== undefined) {
    // A collapsed row would show up here first (dedup or a bad generator).
    await expect(success).toContainText(
      `All ${expectAllPassed} rows passed validation`
    );
  }
  await onScreen('validation');
  await dialog.getByTestId('validation-results-proceed').click();

  const submit = dialog.getByTestId('import-options-panel-submit');
  await expect(submit).toBeVisible();
  await onScreen('options');
  await submit.click();

  await expect(
    dialog.getByTestId('import-execution-complete-header')
  ).toBeVisible({ timeout: options.importTimeout ?? 180_000 });
  await onScreen('report');
  await dialog.getByTestId('import-execution-complete-close').click();
  await expect(dialog).toBeHidden();
}

// ─── The filled graph pane ────────────────────────────────────────

/**
 * Install an in-page watch that records (as `Date.now()`) the first moment the
 * graph pane is filled with `contacts` contacts: the legend counts them, no
 * waiting/sampled caption, the canvas holds a `<canvas>`, and the placeholder
 * is gone (a WebGL failure falls back to the placeholder and never counts).
 * Polls every 25ms; survives everything but a reload.
 */
export async function watchFilledPane(
  page: Page,
  contacts: number
): Promise<void> {
  await page.evaluate((expected) => {
    const g = globalThis as unknown as { __pfFilledAt?: number | null };
    g.__pfFilledAt = null;
    const filled = (): boolean => {
      const pane = document.querySelector(
        '[data-testid="onboarding-graph-pane"]'
      );
      if (!pane) return false;
      const count = pane.querySelector(
        '[data-testid="onboarding-graph-legend"] b'
      );
      const digits = (count?.textContent ?? '').replaceAll(/\D/g, '');
      return (
        digits === String(expected) &&
        !pane.querySelector('[data-testid="onboarding-graph-caption"]') &&
        !!pane.querySelector(
          '[data-testid="onboarding-graph-canvas"] canvas'
        ) &&
        !pane.querySelector('[data-testid="onboarding-graph-placeholder"]')
      );
    };
    const timer = setInterval(() => {
      if (!filled()) return;
      g.__pfFilledAt = Date.now();
      clearInterval(timer);
    }, 25);
  }, contacts);
}

/** The stamp `watchFilledPane` recorded, once it has one. */
export async function filledPaneAt(
  page: Page,
  timeout = 60_000
): Promise<number> {
  const read = () =>
    page.evaluate(
      () =>
        (globalThis as unknown as { __pfFilledAt?: number | null })
          .__pfFilledAt ?? null
    );
  await expect.poll(read, { timeout }).not.toBeNull();
  return (await read()) as number;
}

// ─── SM-L1 ────────────────────────────────────────────────────────

/** Name of the env var holding the optional SM-L1 budget (no default). */
export const SM_L1_BUDGET_ENV = 'PF_SM_L1_BUDGET_MS';

/**
 * Record SM-L1: a stable stdout line, a test annotation and a JSON attachment
 * (both land in `results.json`), and a `::notice` on GitHub Actions. Asserts
 * against a budget only when `PF_SM_L1_BUDGET_MS` is set — the PRD bound is
 * still to set, and wall-clock budgets flake on shared runners.
 *
 * The time includes the automated driver stepping through the import wizard
 * (upload, mapping, validation, options) at machine speed: a person is slower.
 * `time_to_welcome_ms` is the launch → step 1 visible split.
 */
export async function emitSmL1(
  testInfo: TestInfo,
  measurement: {
    timeToFilledGraphMs: number;
    timeToWelcomeMs: number;
    contacts: number;
  }
): Promise<void> {
  const { timeToFilledGraphMs: ms, timeToWelcomeMs, contacts } = measurement;
  const fields = `time_to_filled_graph_ms=${ms} contacts=${contacts} time_to_welcome_ms=${timeToWelcomeMs}`;
  console.log(`SM-L1 ${fields}`);
  testInfo.annotations.push({ type: 'SM-L1', description: fields });
  await testInfo.attach('sm-l1', {
    body: JSON.stringify({
      metric: 'SM-L1',
      time_to_filled_graph_ms: ms,
      time_to_welcome_ms: timeToWelcomeMs,
      contacts,
      platform: process.platform,
      ci: Boolean(process.env.CI),
    }),
    contentType: 'application/json',
  });
  if (process.env.GITHUB_ACTIONS) {
    console.log(`::notice title=SM-L1::${fields}`);
  }
  const budget = process.env[SM_L1_BUDGET_ENV];
  if (budget) {
    const limit = Number(budget);
    expect(
      Number.isFinite(limit) && limit > 0,
      `${SM_L1_BUDGET_ENV} must be a positive number of ms, got "${budget}"`
    ).toBe(true);
    expect(
      ms,
      `SM-L1 over budget (${SM_L1_BUDGET_ENV}=${limit})`
    ).toBeLessThanOrEqual(limit);
  }
}

// ─── Window size and axe ──────────────────────────────────────────

/** Size the main window's content and zoom it, from the main process. */
export async function sizeWindow(
  app: ElectronApplication,
  page: Page,
  size: { width: number; height: number; zoom: number }
): Promise<void> {
  await app.evaluate(({ BrowserWindow }, s) => {
    const win = BrowserWindow.getAllWindows().find(
      (w) => !w.webContents.getURL().startsWith('devtools://')
    );
    if (!win) throw new Error('No main window');
    win.setContentSize(s.width, s.height);
    win.webContents.setZoomFactor(s.zoom);
  }, size);
  // A resize that silently did nothing must not pass: wait for the CSS
  // viewport the zoom implies.
  const cssWidth = Math.round(size.width / size.zoom);
  await expect
    .poll(() => page.evaluate(() => globalThis.innerWidth), {
      message: `viewport after sizing to ${size.width}px at ${size.zoom * 100}%`,
    })
    .toBe(cssWidth);
}

/** Elements that scroll sideways at the current size (empty = none). */
async function horizontalScrollers(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const root = document.documentElement;
    // +1: sub-pixel rounding at 200% is not a scrollbar.
    if (root.scrollWidth > root.clientWidth + 1) out.push('html');
    const candidates = document.querySelectorAll<HTMLElement>(
      '[data-onboarding-pane], [data-testid="import-file-dialog"], [data-testid="import-file-dialog-body"]'
    );
    for (const el of Array.from(candidates)) {
      // WCAG 1.4.10 (Reflow) exempts data tables: a table wider than its
      // scroller may scroll sideways. Nothing else is exempt.
      const wideTable = Array.from(el.querySelectorAll('table')).some(
        (table) => table.scrollWidth > el.clientWidth
      );
      if (wideTable) continue;
      if (el.scrollWidth > el.clientWidth + 1) {
        out.push(
          `${el.getAttribute('data-testid') ?? el.tagName} (${el.scrollWidth} > ${el.clientWidth})`
        );
      }
    }
    return out;
  });
}

function formatViolations(violations: A11yViolation[]): string {
  return violations
    .map(
      (v) =>
        `  [${v.severity}] ${v.rule}: ${v.description}\n    Nodes: ${v.nodes
          .map((n) => n.join(' > '))
          .join(', ')}`
    )
    .join('\n');
}

export const NARROW = { width: 1024, height: 716 } as const;

/**
 * Axe (WCAG 2.1 A/AA, any impact) on the current screen at 1024×716 and at
 * 200% zoom; at 200% also no horizontal scroll and the graph pane not drawn.
 * Soft assertions, so one run reports every screen. Leaves the window at
 * 1024×716, 100%.
 */
export async function auditAtBothSizes(
  app: ElectronApplication,
  page: Page,
  screen: string
): Promise<void> {
  for (const zoom of [1, 2]) {
    const label = `${screen} @ 1024×716${zoom === 2 ? ' 200%' : ''}`;
    await sizeWindow(app, page, { ...NARROW, zoom });
    if (zoom === 2) {
      // Under 800 CSS px the pane is not drawn; its text closes the left column.
      await expect
        .soft(page.getByTestId('onboarding-graph-pane'), `${label}: pane drawn`)
        .toHaveCount(0);
      await expect
        .soft(
          page.getByTestId('onboarding-graph-text-inline'),
          `${label}: graph text in the left column`
        )
        .toBeVisible();
      expect
        .soft(await horizontalScrollers(page), `${label}: horizontal scroll`)
        .toEqual([]);
    }
    const violations = await auditAccessibility(page, label, {
      tags: WCAG21_TAGS,
    });
    expect
      .soft(
        violations,
        `${label}: axe violations\n${formatViolations(violations)}`
      )
      .toEqual([]);
  }
  await sizeWindow(app, page, { ...NARROW, zoom: 1 });
}

// ─── No sign-in ───────────────────────────────────────────────────

/** OAuth sign-in hosts; `www.linkedin.com` counts only under `/oauth`. */
const OAUTH_HOSTS = new Set([
  'accounts.google.com',
  'oauth2.googleapis.com',
  'login.microsoftonline.com',
  'login.live.com',
  'appleid.apple.com',
]);

export function isOAuthUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (OAUTH_HOSTS.has(parsed.hostname)) return true;
  return (
    parsed.hostname === 'www.linkedin.com' &&
    parsed.pathname.startsWith('/oauth')
  );
}

export interface OAuthRecorder {
  /** Every OAuth URL requested by a page or handed to the system browser. */
  hits: () => Promise<string[]>;
}

/**
 * Record sign-in attempts two ways: requests from any renderer page of the
 * app (the main window and any window opened later), and URLs main hands to
 * the system browser — a sign-in here opens it through `shell.openExternal`,
 * which is wrapped right after launch to record the URL and resolve without
 * opening anything. (No `session.webRequest` listener: Electron keeps one per
 * event, so it would replace the app's own.)
 */
export async function recordOAuthRequests(
  app: ElectronApplication
): Promise<OAuthRecorder> {
  const rendererHits: string[] = [];
  app.context().on('request', (request) => {
    const url = request.url();
    if (isOAuthUrl(url)) rendererHits.push(url);
  });
  await app.evaluate(({ shell }) => {
    const g = globalThis as unknown as { __pfOpenedExternal?: string[] };
    g.__pfOpenedExternal = [];
    shell.openExternal = async (url: string) => {
      g.__pfOpenedExternal?.push(url);
    };
  });
  return {
    hits: async () => {
      const opened = await app.evaluate(
        () =>
          (globalThis as unknown as { __pfOpenedExternal?: string[] })
            .__pfOpenedExternal ?? []
      );
      return [...rendererHits, ...opened.filter(isOAuthUrl)];
    },
  };
}
