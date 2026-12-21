/**
 * Shared modal helpers for E2E specs.
 *
 * Multi-step create/edit modals (Contact, Company, …) were historically driven
 * by a copy-pasted loop that clicked the primary button and then slept a fixed
 * 1s per step plus 500ms after close. That fixed timing is both slow and flaky.
 * `submitMultiStepModal` replaces it with condition-based waits: after each
 * click it waits until the modal either closes or its content changes (i.e. the
 * next step actually rendered), then finally asserts the modal is gone.
 */
import { Page, Locator, expect } from '@playwright/test';

const PRIMARY_BUTTON_SELECTOR =
  'button[type="submit"], button:has-text("Next"), button:has-text("Create"), button:has-text("Save")';

/**
 * Upper bound on a single auto-waiting read (`textContent`, `isEnabled`)
 * inside a poll. Short on purpose: a read that cannot complete this fast
 * means the element is detached (or mid-remount), which the poll handles by
 * re-checking visibility rather than by waiting. It must stay well under the
 * poll's own timeout.
 */
const DETACH_PROBE_MS = 1_000;

/**
 * Advance a multi-step modal to completion by repeatedly clicking its primary
 * action button. No fixed sleeps: each click is followed by a poll that
 * resolves once the modal closes or its rendered content changes (next step),
 * so a step that never advances surfaces as a timeout instead of being masked.
 */
export async function submitMultiStepModal(
  page: Page,
  modal: Locator,
  options: { maxSteps?: number; timeout?: number } = {}
): Promise<void> {
  const { maxSteps = 5, timeout = 15_000 } = options;

  for (let step = 0; step < maxSteps; step++) {
    if (!(await modal.isVisible().catch(() => false))) break;
    const btn = modal.locator(PRIMARY_BUTTON_SELECTOR).first();
    if (!(await btn.isVisible().catch(() => false))) break;

    // Wait until the primary action is enabled. Validation / async field
    // formatting can leave it disabled briefly after fill; clicking while
    // disabled times out instead of advancing the wizard. If the modal
    // closes or the button detaches meanwhile, treat that as progress.
    // Initialised through `as` so TypeScript keeps the full union: the only
    // writes happen inside the poll callback, which control-flow analysis
    // does not track, so a plain initialiser narrows it to 'disabled'.
    let buttonState = 'disabled' as 'ready' | 'closed' | 'gone' | 'disabled';
    await expect
      .poll(
        async () => {
          if (!(await modal.isVisible().catch(() => false))) {
            buttonState = 'closed';
            return buttonState;
          }
          if (!(await btn.isVisible().catch(() => false))) {
            buttonState = 'gone';
            return buttonState;
          }
          // Unlike `isVisible()`, `isEnabled()` waits for the element to
          // attach. The final step's submit unmounts the dialog in the gap
          // between the visibility check above and this read, so an
          // unbounded read pends on the detached button. That pend is
          // capped at the Electron page default (30 s, since the fixture's
          // `_electron.launch()` page does not inherit the config's
          // `actionTimeout`), which outlives this whole poll. The poll then
          // fails after 15 s reporting 'disabled' for a modal that already
          // closed. Bound the read and re-check visibility instead.
          const enabled = await btn
            .isEnabled({ timeout: DETACH_PROBE_MS })
            .catch(() => null);
          if (enabled === null) {
            buttonState = (await modal.isVisible().catch(() => false))
              ? 'disabled'
              : 'closed';
            return buttonState;
          }
          buttonState = enabled ? 'ready' : 'disabled';
          return buttonState;
        },
        { timeout, intervals: [50, 100, 200] }
      )
      .toMatch(/ready|closed|gone/);
    if (buttonState !== 'ready') break;

    const before = (await modal.textContent().catch(() => '')) ?? '';
    await btn.click();

    // Wait until the modal closes or its content changes (next step rendered).
    await expect
      .poll(
        async () => {
          if (!(await modal.isVisible().catch(() => false))) return true;
          // The modal can unmount between the check above and this read — which
          // is exactly what a successful final step looks like. `textContent()`
          // auto-waits for the element to re-attach, so with no explicit
          // timeout it swallows the whole poll budget and reports a 15s
          // timeout for a step that actually succeeded. `.catch()` does not
          // help: it never rejects, it waits. Bound the read and re-check
          // visibility instead of assuming the content is unchanged.
          const now = await modal
            .textContent({ timeout: DETACH_PROBE_MS })
            .catch(() => null);
          if (now === null) {
            return !(await modal.isVisible().catch(() => false));
          }
          return now !== before;
        },
        { timeout, intervals: [100, 200, 400] }
      )
      .toBe(true);
  }

  await expect(modal).not.toBeVisible({ timeout });
}
