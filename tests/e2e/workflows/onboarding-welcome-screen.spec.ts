/**
 * Onboarding Welcome Screen Tests
 *
 * Verifies that step 1 renders on first launch and offers only the supported
 * ways in (Story 93.3): Apple Contacts (macOS only), Import a file, Create a
 * contact, and names no hidden source (AD-31). The hidden Gmail / LinkedIn
 * onboarding routes redirect to step 1.
 *
 * Note: The default mainWindow fixture bypasses onboarding automatically.
 * This spec uses the mainWindow fixture, resets onboarding state (both
 * the DB via IPC and the localStorage cache), then reloads to force the
 * Welcome screen to appear.
 *
 * Selectors:
 *  - Welcome screen detection: data-testid="language-selector" (visible only
 *    on the Welcome page) + URL containing "/welcome"
 *  - Ways in: the choice rows' primary buttons, by accessible name (the title)
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { HIDDEN_SOURCES } from '../../../src/shared/hiddenSources';

/** Reset onboarding (DB + localStorage cache) and reload onto step 1. */
async function openStep1(mainWindow: Page): Promise<void> {
  // The mainWindow fixture has already bypassed onboarding (step=2, done=true).
  // We must:
  //   1. Reset the DB via IPC (step=0, done=false)
  //   2. Clear the localStorage cache — useOnboarding stores completed status
  //      in localStorage and reads it back on reload before the IPC call
  //      resolves, which would bypass the DB reset and show the dashboard.
  // Then hard-reload so the module-level in-memory cache is cleared too.
  await mainWindow.evaluate(async () => {
    await globalThis.kg.user.updateOnboarding(0, false);
    globalThis.localStorage.removeItem('personalflow:onboarding_status');
  });
  await mainWindow.reload();
  await mainWindow.waitForLoadState('domcontentloaded');
  await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
  await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 15_000 });
  await expect(
    mainWindow.locator('[data-testid="language-selector"]')
  ).toBeVisible({ timeout: 15_000 });
}

/**
 * Whether local AI cannot run on this machine, asked from the main process.
 * Not read from the row: it is idle (enabled) until the status answers, each
 * time step 2 mounts, so a single early read says "available" on any machine.
 */
async function isLocalAiUnavailable(mainWindow: Page): Promise<boolean> {
  const result = await mainWindow.evaluate(() =>
    globalThis.kg.invoke('ai:getLocalAIStatus', {})
  );
  expect(result.success).toBe(true);
  return ['os_unsupported', 'below_memory_floor'].includes(result.data.state);
}

test.describe('Onboarding Welcome screen @regression @workflows @onboarding', () => {
  test('step 1 offers only the supported ways in and names no hidden source (Story 93.3)', async ({
    mainWindow,
  }) => {
    await openStep1(mainWindow);

    const mac = process.platform === 'darwin';
    const list = mainWindow.getByRole('list', {
      name: /Bring your contacts in/,
    });
    const expected = mac
      ? ['Apple Contacts', 'Import a file', 'Create a contact']
      : ['Import a file', 'Create a contact'];
    await expect(list.getByRole('listitem')).toHaveCount(expected.length);
    for (const title of expected) {
      const row = list.getByRole('button', { name: title });
      await expect(row).toBeVisible();
      await expect(row).not.toHaveAttribute('aria-disabled', 'true');
    }
    if (!mac) {
      await expect(list.getByText('Apple Contacts')).toHaveCount(0);
      await expect(
        list.getByText(/Export your contacts as a CSV or vCard file/)
      ).toBeVisible();
    }

    // A fresh profile has no contacts: Skip, no Continue.
    await expect(
      mainWindow.locator('[data-testid="onboarding-skip"]')
    ).toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="onboarding-continue"]')
    ).toHaveCount(0);

    const text = (await mainWindow.locator('body').innerText()).toLowerCase();
    for (const source of HIDDEN_SOURCES) {
      expect(text).not.toContain(source);
    }
  });

  test('the hidden Gmail and LinkedIn onboarding routes redirect to step 1 (AD-31)', async ({
    mainWindow,
  }) => {
    await openStep1(mainWindow);

    for (const path of ['/onboarding/gmail', '/onboarding/linkedin']) {
      await mainWindow.evaluate((route) => {
        // A fragment navigation fires popstate, which HashRouter follows.
        globalThis.location.hash = route;
      }, path);
      await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 5_000 });
      await expect(mainWindow.getByRole('heading', { level: 1 })).toHaveText(
        /^Step 1 of 3:/
      );
    }
  });

  test('welcome renders as step 1 of 3 in the onboarding frame and Skip goes to step 2 (Story 93.1)', async ({
    mainWindow,
  }) => {
    await openStep1(mainWindow);

    // Outside the shell: one onboarding pane, no sidebar
    await expect(mainWindow.locator('[data-onboarding-pane]')).toHaveCount(1);
    await expect(mainWindow.locator('[data-testid="sidebar"]')).toHaveCount(0);

    const heading = mainWindow.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText(/^Step 1 of 3:/);
    await expect(heading).toBeFocused();
    await expect(mainWindow).toHaveTitle(/^Step 1 of 3: .+ — PersonalFLOW$/);
    await expect(
      mainWindow.locator('[data-testid="onboarding-privacy"]')
    ).toBeVisible();

    // Entering step 1 records it: a fresh install is now in progress
    await expect
      .poll(async () =>
        mainWindow.evaluate(async () => {
          const result = await globalThis.kg.user.getOnboarding();
          return result.data?.state;
        })
      )
      .toBe('in_progress');

    // Skip on step 1 → step 2, onboarding not completed
    await mainWindow.getByRole('button', { name: 'Skip' }).click();
    await expect(mainWindow).toHaveURL(/\/onboarding\/ai/, { timeout: 5_000 });
    await expect(heading).toHaveText(/^Step 2 of 3:/);
    await expect(heading).toBeFocused();
    await expect(
      mainWindow.locator('[data-testid="onboarding-privacy"]')
    ).toHaveCount(0);

    // A relaunch resumes at step 2
    await expect
      .poll(async () =>
        mainWindow.evaluate(async () => {
          const result = await globalThis.kg.user.getOnboarding();
          return [result.data?.state, result.data?.step];
        })
      )
      .toEqual(['in_progress', 2]);
    // Relaunch at the root route (HashRouter): only the `/` → resume-step
    // redirect can bring the app back to step 2.
    await mainWindow.evaluate(() => {
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
      globalThis.history.replaceState(null, '', '#/');
    });
    await mainWindow.reload();
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
    await expect(mainWindow).toHaveURL(/\/onboarding\/ai/, { timeout: 15_000 });
  });
  test('step 2 shows the two rows, opens each guide in the frame and Back returns (Story 93.7)', async ({
    mainWindow,
  }) => {
    await openStep1(mainWindow);
    await mainWindow.getByRole('button', { name: 'Skip' }).click();
    await expect(mainWindow).toHaveURL(/\/onboarding\/ai/, { timeout: 5_000 });

    const heading = mainWindow.getByRole('heading', { level: 1 });
    const list = mainWindow.getByRole('list', { name: /Ask your contacts/ });
    await expect(list.getByRole('listitem')).toHaveCount(2);
    const assistant = list.getByRole('button', {
      name: 'An assistant you already have',
    });
    await expect(assistant).toBeVisible();
    await expect(
      list.getByRole('button', { name: 'Fully local with Ollama' })
    ).toBeVisible();
    // Nothing visited yet: Skip renders straight away.
    await expect(
      mainWindow.locator('[data-testid="onboarding-skip"]')
    ).toBeVisible();

    await assistant.click();
    await expect(mainWindow).toHaveURL(/\/onboarding\/assistant/);
    await expect(heading).toHaveText(/^Step 2 of 3:.*Connect an assistant/);
    await expect(heading).toBeFocused();
    await mainWindow.getByRole('button', { name: 'Back' }).click();
    await expect(mainWindow).toHaveURL(/\/onboarding\/ai/);

    // A runner below the memory floor (or an unsupported OS) shows the row
    // unavailable with its reason instead: it does not open the guide.
    const localAi = list.getByRole('button', {
      name: 'Fully local with Ollama',
    });
    if (await isLocalAiUnavailable(mainWindow)) {
      await expect(localAi).toHaveAttribute('aria-disabled', 'true');
      await expect(
        list.getByText(
          /Local AI (is not available on this operating system|needs more memory than this computer has)\./
        )
      ).toBeVisible();
      // Reported in the run, not silent: the guide half needs local AI available.
      test.info().annotations.push({
        type: 'partial',
        description:
          'Local AI is unavailable on this machine (OS or memory floor): the local AI guide half did not run',
      });
      return;
    }
    await localAi.click();
    await expect(mainWindow).toHaveURL(/\/onboarding\/local-ai/);
    await expect(heading).toHaveText(/^Step 2 of 3:.*Set up local AI/);
    await expect(heading).toBeFocused();
    await mainWindow.getByRole('button', { name: 'Back' }).click();
    await expect(mainWindow).toHaveURL(/\/onboarding\/ai/);
  });
});
