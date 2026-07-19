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

    const before = (await modal.textContent().catch(() => '')) ?? '';
    await btn.click();

    // Wait until the modal closes or its content changes (next step rendered).
    await expect
      .poll(
        async () => {
          if (!(await modal.isVisible().catch(() => false))) return true;
          const now = (await modal.textContent().catch(() => before)) ?? before;
          return now !== before;
        },
        { timeout, intervals: [100, 200, 400] }
      )
      .toBe(true);
  }

  await expect(modal).not.toBeVisible({ timeout });
}
