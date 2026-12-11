/**
 * Onboarding Manual Path — full create-contact happy path E2E
 *
 * Companion to `onboarding-manual-path.spec.ts`, which only covers the SKIP
 * escape path. This spec drives the FULL flow: Welcome → "Create a
 * contact" → fill the form → Save Contact → success step → "Continue to App"
 * → step 1 "Continue with 1 contact" → step 2 Skip → step 3 "Setup complete"
 * → "Open contacts" → main app shell. Then
 * asserts the contact actually persisted to the
 * Knowledge Graph by querying it back over IPC.
 *
 * What's exercised end-to-end (real, not mocked):
 *   - Step 1's ways in (Story 93.3)
 *   - Routing from `/welcome` → `/onboarding/manual`
 *   - ManualOnboarding form (first-name/last-name/email + optional fields)
 *   - The streamlined contact-create IPC pipeline
 *     (`contact:streamlined:validate` → `contact:streamlined:create`)
 *   - Success step rendering with the saved-contact summary
 *   - completeOnboarding() side effect (sidebar + dashboard render)
 *   - Knowledge Graph entity persistence (we re-query the contact by name)
 *
 * Anti-OAuth assertion: the same one as the skip-path test — no requests
 * to OAuth hosts during the entire flow.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';

test.describe('Onboarding manual create-contact full path @regression @workflows @onboarding @manual @contact', () => {
  test('Welcome → manual → fill form → save → success → main app shell + contact persisted', async ({
    mainWindow,
  }) => {
    // ── Anti-OAuth monitor ──────────────────────────────────────────────
    const oauthHosts = ['accounts.google.com', 'www.linkedin.com/oauth'];
    const oauthRequests: string[] = [];
    mainWindow.on('request', (req) => {
      const url = req.url();
      if (oauthHosts.some((host) => url.includes(host))) {
        oauthRequests.push(url);
      }
    });

    // ── Reset onboarding state ──────────────────────────────────────────
    // Same dance as the other Welcome-bound specs: DB + localStorage + reload.
    await mainWindow.evaluate(async () => {
      await globalThis.kg.user.updateOnboarding(0, false);
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
    });
    await mainWindow.reload();
    await mainWindow.waitForLoadState('domcontentloaded');
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });

    // ── Welcome screen renders ─────────────────────────────────────────
    await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 5_000 });
    await expect(
      mainWindow.locator('[data-testid="language-selector"]')
    ).toBeVisible({ timeout: 15_000 });

    // ── Activate the "Create a contact" way in (Story 93.3) ────────────
    // Until Story 93.6 it opens the existing manual form.
    await mainWindow.getByRole('button', { name: 'Create a contact' }).click();
    await expect(mainWindow).toHaveURL(/\/onboarding\/manual/, {
      timeout: 10_000,
    });

    // ── Form is rendered with the required first-name field ────────────
    await expect(mainWindow.locator('#onboarding-firstName')).toBeVisible({
      timeout: 5_000,
    });

    // ── Fill the form ──────────────────────────────────────────────────
    // Use a uniquely identifiable name so the post-save KG query is
    // unambiguous even if the test run reuses an existing user-data dir.
    const uniqueSuffix = Date.now().toString(36);
    const firstName = 'Olivia';
    const lastName = `E2eTest${uniqueSuffix}`;
    const email = `olivia.${uniqueSuffix}@example.com`;
    const company = 'PersonalFLOW QA';
    const jobTitle = 'Senior Test Engineer';

    await mainWindow.locator('#onboarding-firstName').fill(firstName);
    await mainWindow.locator('#onboarding-lastName').fill(lastName);
    await mainWindow.locator('#onboarding-email').fill(email);
    await mainWindow.locator('#onboarding-company').fill(company);
    await mainWindow.locator('#onboarding-jobTitle').fill(jobTitle);

    // ── Submit ─────────────────────────────────────────────────────────
    await mainWindow.getByRole('button', { name: /Save Contact/i }).click();

    // ── Success step: "Add Another Contact" + "Continue to App" ────────
    // The component re-renders into the success branch (lines 188-211 of
    // ManualOnboarding.tsx). Either button name proves the create
    // succeeded — assert one explicitly so a failure points at the right
    // moment in the flow.
    const continueButton = mainWindow.getByRole('button', {
      name: /Continue to App/i,
    });
    await expect(continueButton).toBeVisible({ timeout: 15_000 });
    await expect(
      mainWindow.getByRole('button', { name: /Add Another Contact/i })
    ).toBeVisible();

    // ── Click Continue → back to step 1 (Story 93.3) ──────────────────
    // The interim "Create a contact" way in returns to step 1, whose footer
    // now offers "Continue with 1 contact" (the count refetches on
    // kg:change). Continue → step 2; Skip → step 3 "Setup complete".
    await continueButton.click();
    await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 15_000 });
    const continueWithCount = mainWindow.locator(
      '[data-testid="onboarding-continue"]'
    );
    await expect(continueWithCount).toHaveText('Continue with 1 contact', {
      timeout: 15_000,
    });
    await continueWithCount.click();
    await expect(mainWindow).toHaveURL(/\/onboarding\/ai/, {
      timeout: 15_000,
    });
    await mainWindow.getByRole('button', { name: 'Skip' }).click();
    await expect(mainWindow).toHaveURL(/\/onboarding\/complete/, {
      timeout: 15_000,
    });
    await expect(
      mainWindow.getByRole('heading', { level: 1, name: /Setup complete/ })
    ).toBeVisible({ timeout: 15_000 });
    // Story 93.9: the contacts tile reports the stored count.
    const contactsTile = mainWindow.locator(
      '[data-testid="summary-tile-contacts"]'
    );
    await expect(contactsTile).toContainText(/\d+ contacts?/, {
      timeout: 15_000,
    });
    await expect(contactsTile).toContainText('Done');
    await expect(
      mainWindow.getByRole('button', { name: 'Open the graph' })
    ).toBeVisible();
    await mainWindow.getByRole('button', { name: 'Open contacts' }).click();

    // ── Main app shell ─────────────────────────────────────────────────
    // DW-1205: the exit navigates first and completes once step 3 has
    // unmounted, so the URL must settle on /contacts, never /dashboard.
    await expect(mainWindow).toHaveURL(/\/contacts/, { timeout: 15_000 });
    const sidebar = mainWindow.locator('[data-testid="sidebar"]');
    await expect(sidebar.first()).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(
        async () =>
          (
            await mainWindow.evaluate(async () =>
              globalThis.kg.user.getOnboarding()
            )
          ).data?.state,
        { timeout: 10_000 }
      )
      .toBe('completed');
    const status = await mainWindow.evaluate(async () =>
      globalThis.kg.user.getOnboarding()
    );
    expect(status.data?.completed).toBe(true);
    await expect(mainWindow).toHaveURL(/\/contacts/);
    await expect(mainWindow).not.toHaveURL(/\/dashboard/);

    // ── KG persistence check: list contacts and match the unique suffix ─
    // Confirms the streamlined create pipeline actually wrote the entity
    // (not just that the success UI rendered). We list all Contact
    // entities and match by our unique last-name suffix — that's both
    // false-positive-proof and independent of which search index is used.
    const matched = await mainWindow.evaluate(async (suffix) => {
      const result = await globalThis.kg.invoke('kg:entity:getByType', {
        type: 'Contact',
        limit: 200,
        lightweight: false,
      });
      const entities =
        (result?.data as { entities?: unknown[] } | undefined)?.entities ??
        (result?.data as unknown[]);
      const list = Array.isArray(entities) ? entities : [];
      // The handler returns flattened camelCase entities (firstName /
      // lastName / email at top level, NOT nested under `properties`).
      return list.find((e) => {
        const last = String((e as { lastName?: string }).lastName ?? '');
        return last.includes(suffix);
      }) as
        | {
            firstName?: string;
            lastName?: string;
            email?: string;
            company?: string;
            jobTitle?: string;
          }
        | undefined;
    }, uniqueSuffix);

    expect(matched).toBeTruthy();
    expect(matched?.firstName).toBe(firstName);
    expect(matched?.lastName).toBe(lastName);
    expect(matched?.email).toBe(email);
    expect(matched?.company).toBe(company);
    expect(matched?.jobTitle).toBe(jobTitle);

    // ── No OAuth side effects ──────────────────────────────────────────
    expect(oauthRequests).toHaveLength(0);
  });
});
