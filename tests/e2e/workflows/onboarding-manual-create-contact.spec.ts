/**
 * Onboarding create-a-contact path — full happy path E2E (Story 93.6)
 *
 * Drives step 1's in-step contact form end to end: Welcome → "Create a
 * contact" (the form replaces the choices, URL stays /welcome) → Save blank
 * (an error under each name, focus on First name) → fill → Save → the focused
 * "added" line, the footer "Continue with 1 contact", the graph pane legend
 * counting the contact and its organisation → "Back to choices" (the row
 * reads Done, with focus) → Continue → step 2 Skip → step 3 "Open contacts"
 * → main app shell. Then asserts the contact persisted to the Knowledge
 * Graph by querying it back over IPC.
 *
 * Real, not mocked: the step-1 form, the existing create writer
 * (`kg:workflow:createContact`, which also creates the organisation and the
 * `works_at` link), `kg:change` refetches of the footer count and the graph
 * pane, and onboarding completion.
 *
 * Anti-OAuth assertion: no requests to OAuth hosts during the entire flow.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';

test.describe('Onboarding create-a-contact path @regression @workflows @onboarding @manual @contact', () => {
  test('Welcome → Create a contact in step 1 → save → graph + Continue → main app shell + contact persisted', async ({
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

    // ── Activate the "Create a contact" way in (Story 93.6) ────────────
    // The form replaces the choices inside step 1: no navigation.
    await mainWindow.getByRole('button', { name: 'Create a contact' }).click();
    const firstNameInput = mainWindow.getByLabel(/^First name/);
    await expect(firstNameInput).toBeFocused({ timeout: 5_000 });
    await expect(mainWindow).toHaveURL(/\/welcome/);
    await expect(
      mainWindow.getByRole('list', { name: /Bring your contacts in/ })
    ).toHaveCount(0);

    // ── Save blank: a message under each name, focus on the first ──────
    await mainWindow.getByTestId('create-contact-save').click();
    await expect(firstNameInput).toBeFocused();
    await expect(firstNameInput).toHaveAttribute('aria-invalid', 'true');
    await expect(mainWindow.getByText('Enter a first name.')).toBeVisible();
    await expect(mainWindow.getByText('Enter a last name.')).toBeVisible();

    // ── Fill the form ──────────────────────────────────────────────────
    // A uniquely identifiable name so the post-save KG query is
    // unambiguous even if the test run reuses an existing user-data dir.
    const uniqueSuffix = Date.now().toString(36);
    const firstName = 'Olivia';
    const lastName = `E2eTest${uniqueSuffix}`;
    const email = `olivia.${uniqueSuffix}@example.com`;
    const company = 'PersonalFLOW QA';
    const jobTitle = 'Senior Test Engineer';

    await firstNameInput.fill(firstName);
    await mainWindow.getByLabel(/^Last name/).fill(lastName);
    await mainWindow.getByLabel(/^Email/).fill(email);
    await mainWindow.getByLabel(/^Company/).fill(company);
    await mainWindow.getByLabel(/^Job title/).fill(jobTitle);
    await mainWindow.getByTestId('create-contact-save').click();

    // ── Saved: a focused line, Add another, Back to choices ────────────
    const savedLine = mainWindow.getByTestId('create-contact-saved-line');
    await expect(savedLine).toBeFocused({ timeout: 15_000 });
    await expect(savedLine).toContainText(
      `${firstName} ${lastName} was added.`
    );
    await expect(
      mainWindow.getByRole('button', { name: 'Add another' })
    ).toBeVisible();

    // ── Footer Continue with the count; the graph shows the contact and
    // its organisation (both refetch on kg:change) ─────────────────────
    const continueWithCount = mainWindow.locator(
      '[data-testid="onboarding-continue"]'
    );
    await expect(continueWithCount).toHaveText('Continue with 1 contact', {
      timeout: 15_000,
    });
    const legend = mainWindow.getByTestId('onboarding-graph-legend').first();
    await expect(legend).toContainText(/1\s*contact/, { timeout: 15_000 });
    await expect(legend).toContainText(/1\s*organisation/, {
      timeout: 15_000,
    });

    // ── Back to choices: the row reads Done and has focus ──────────────
    await mainWindow.getByRole('button', { name: 'Back to choices' }).click();
    const createRow = mainWindow.getByRole('button', {
      name: 'Create a contact',
    });
    await expect(createRow).toBeFocused({ timeout: 5_000 });
    await expect(mainWindow.locator('li', { has: createRow })).toContainText(
      'Done: 1 contact added'
    );

    // ── Continue → step 2; Skip → step 3 "Setup complete" ──────────────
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
    // Confirms the create workflow actually wrote the entity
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
