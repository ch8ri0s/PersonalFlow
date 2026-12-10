// SPDX-License-Identifier: EUPL-1.2
/**
 * Checks for the FR-L9 hidden-source walk (Story 89.6, AD-31).
 *
 * Shared by the fresh-install walk (`workflows/hidden-source-fresh-install.spec.ts`)
 * and, later, the upgraded-install walk (Story 94.6): both run the same
 * checks on the same surfaces, only the profile differs.
 *
 * - `hiddenSourceLeaks` reads what the user can see or hear on the page
 *   (visible text, accessible names, titles, placeholders, alt text) and the
 *   test ids of visible controls, and runs the one matcher from
 *   `tests/helpers/hiddenSourceText.ts` over them. No second word list: the
 *   matcher is keyed by `HIDDEN_SOURCES`, so un-hiding a source narrows the
 *   walk by itself.
 * - `installErrorToastRecorder` / `recordedErrorToasts` catch an error toast
 *   at any point of the walk, even one that has already gone (toasts last
 *   a few seconds).
 * - `expectNoEndlessSpinner` waits a bounded time for every visible busy
 *   indicator to go away.
 */
import { expect, type Page } from '@playwright/test';
import { hiddenSourcesNamedIn } from '../../helpers/hiddenSourceText';
import type { HiddenSource } from '../../../src/shared/hiddenSources';

/** One piece of on-screen text that names a hidden source. */
export interface HiddenSourceLeak {
  /** Where the text came from: `text`, `aria-label`, `title`, `placeholder`, `alt` or `testid`. */
  kind: string;
  text: string;
  sources: HiddenSource[];
}

interface ScreenText {
  kind: string;
  text: string;
}

/** Visible text and accessible names under `rootSelector` (default: the whole page). */
async function readScreenText(
  page: Page,
  rootSelector: string
): Promise<ScreenText[]> {
  return page.evaluate((selector) => {
    const roots = Array.from(document.querySelectorAll<HTMLElement>(selector));
    const out: { kind: string; text: string }[] = [];
    const isVisible = (el: Element): boolean => {
      const html = el as HTMLElement;
      if (html.closest('[hidden], [inert], [aria-hidden="true"]')) {
        // Screen-reader-only text is not `aria-hidden`; only skip what no
        // one can perceive.
        return false;
      }
      const style = getComputedStyle(html);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }
      const rect = html.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0 || style.position === 'fixed';
    };
    for (const root of roots) {
      // `innerText` already drops `display: none` text and keeps sr-only text
      // (clipped, still rendered), which a screen reader announces.
      out.push({ kind: 'text', text: root.innerText });
      for (const el of Array.from(root.querySelectorAll('*'))) {
        if (!isVisible(el)) continue;
        for (const attr of ['aria-label', 'title', 'placeholder', 'alt']) {
          const value = el.getAttribute(attr);
          if (value) out.push({ kind: attr, text: value });
        }
        const testId = el.getAttribute('data-testid');
        if (testId) out.push({ kind: 'testid', text: testId });
      }
    }
    return out;
  }, rootSelector);
}

/** Every visible piece of text under `rootSelector` that names a hidden source. */
export async function hiddenSourceLeaks(
  page: Page,
  rootSelector = 'body'
): Promise<HiddenSourceLeak[]> {
  const seen = new Set<string>();
  const leaks: HiddenSourceLeak[] = [];
  for (const { kind, text } of await readScreenText(page, rootSelector)) {
    // Report each offending line once, not the whole page.
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      const key = `${kind}:${trimmed}`;
      if (!trimmed || seen.has(key)) continue;
      seen.add(key);
      const sources = hiddenSourcesNamedIn(trimmed);
      if (sources.length > 0) leaks.push({ kind, text: trimmed, sources });
    }
  }
  return leaks;
}

export interface LeakCheckOptions {
  /** Only read under this selector (default: the whole page). */
  root?: string;
  /**
   * Exact texts tolerated on this surface, each tied to an open DW entry
   * owned by another story. Tolerated, not required: the check still passes
   * once that story removes them. Every other leak still fails.
   */
  allowed?: readonly string[];
}

/** Soft-assert that the surface named `surface` shows nothing hidden. */
export async function expectNoHiddenSourceLeak(
  page: Page,
  surface: string,
  { root = 'body', allowed = [] }: LeakCheckOptions = {}
): Promise<void> {
  // A drifted selector would read nothing and pass: the root must exist.
  await expect(
    page.locator(root).first(),
    `${surface}: ${root}`
  ).toBeAttached();
  const leaks = (await hiddenSourceLeaks(page, root)).filter(
    (leak) => !allowed.includes(leak.text)
  );
  expect.soft(leaks, `${surface}: hidden-source text`).toEqual([]);
}

/**
 * Two kinds of error toast, both inside the Toaster (`.toast-container`):
 * - the app's own toasts (`useToast` → `ToastWithProgress`) render an error
 *   as `role="alert"`, every other variant as `role="status"`;
 * - a plain react-hot-toast `toast.error` renders `role="status"` next to an
 *   icon painted with the error theme colour (`config/toastConfig.ts`:
 *   `error.iconTheme.primary` `#ef4444`).
 */
const ERROR_ICON_BACKGROUND = 'rgb(239, 68, 68)';

/**
 * Records the text of every error toast from now on, in the page. Install it
 * after the fixture's reload (an init script would miss the launch window,
 * and a reload clears page state).
 */
export async function installErrorToastRecorder(page: Page): Promise<void> {
  await page.evaluate((errorBackground) => {
    const w = window as unknown as {
      __pfErrorToasts?: string[];
      __pfErrorToastObserver?: MutationObserver;
    };
    w.__pfErrorToasts = [];
    w.__pfErrorToastObserver?.disconnect();
    const isPlainError = (status: HTMLElement): boolean =>
      Array.from(status.parentElement?.querySelectorAll('*') ?? []).some(
        (el) => getComputedStyle(el).backgroundColor === errorBackground
      );
    const scan = (): void => {
      for (const toast of Array.from(
        document.querySelectorAll<HTMLElement>(
          '.toast-container [role="alert"], .toast-container [role="status"]'
        )
      )) {
        if (toast.dataset.pfToastSeen === 'true') continue;
        toast.dataset.pfToastSeen = 'true';
        const isError =
          toast.getAttribute('role') === 'alert' || isPlainError(toast);
        if (isError) w.__pfErrorToasts!.push(toast.innerText.trim());
      }
    };
    const observer = new MutationObserver(scan);
    observer.observe(document.body, { childList: true, subtree: true });
    w.__pfErrorToastObserver = observer;
    scan();
  }, ERROR_ICON_BACKGROUND);
}

/**
 * Error toasts seen since `installErrorToastRecorder`. Throws when the
 * recorder is gone (a reload cleared it), so a lost recorder never reads as
 * "no error toast".
 */
export async function recordedErrorToasts(page: Page): Promise<string[]> {
  const toasts = await page.evaluate(
    () => (window as unknown as { __pfErrorToasts?: string[] }).__pfErrorToasts
  );
  if (!toasts) {
    throw new Error('The error-toast recorder is not installed in this page');
  }
  return toasts;
}

/** Busy indicators: a spinning icon, an `aria-busy` region, a `*-loading` test id. */
const BUSY_SELECTOR =
  '.animate-spin, [aria-busy="true"], [data-testid$="-loading"]';

/** Soft-assert that every visible busy indicator goes away within `timeout`. */
export async function expectNoEndlessSpinner(
  page: Page,
  surface: string,
  timeout = 15_000
): Promise<void> {
  await expect
    .soft(
      page.locator(BUSY_SELECTOR).filter({ visible: true }),
      `${surface}: a busy indicator is still showing`
    )
    .toHaveCount(0, { timeout });
}
