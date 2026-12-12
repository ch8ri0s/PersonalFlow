// SPDX-License-Identifier: EUPL-1.2
/**
 * First-run walkthrough and SM-L1 timing (Story 93.10).
 *
 * Every test launches its own app on a fresh profile (database and Chromium
 * profile, `launchFirstRun`) and lets it land on
 * `/welcome` by itself: no `bypassOnboarding`, no DB reset. That is why the
 * tests use Playwright's plain `test` instead of an app fixture (both
 * fixtures bypass onboarding).
 *
 * 1. SM-L1 walk (en): the clock starts before the launch; step 1
 *    imports a generated 500-contact CSV, the clock stops the first moment the
 *    graph pane is filled (legend 500, no caption, a canvas, no placeholder);
 *    then step 2 Skip and step 3. The time is recorded (stdout, `results.json`,
 *    a CI notice), not asserted, unless `PF_SM_L1_BUDGET_MS` is set. No
 *    request reaches an OAuth host.
 * 2. Axe (WCAG 2.1 A/AA, any impact) on every onboarding screen at 1024×716
 *    and at 200% zoom, with no horizontal scroll at 200%.
 * 3. fr walk: no raw key or English fallback on any screen, `<html lang="fr">`
 *    and French plural rules on the legend and the footer.
 *
 * Not `@slow`: the PR E2E gate must run it.
 */
import { test, expect, type Page } from '@playwright/test';
import {
  getMainWindow,
  waitForAppReady,
} from '../fixtures/electron-app.fixture';
import { scanForRawTranslationKeys } from '../helpers/i18n-scanner';
import {
  auditAtBothSizes,
  companyCount,
  CSV_HEADERS,
  contactsCsv,
  emitSmL1,
  englishFallbacks,
  englishOnlyStrings,
  filledPaneAt,
  importCsvThroughDialog,
  launchFirstRun,
  loadLocale,
  NARROW,
  recordOAuthRequests,
  sizeWindow,
  translate,
  watchFilledPane,
} from '../helpers/onboardingWalk';

const SM_L1_CONTACTS = 500;

/** `value` as a literal inside a RegExp. */
const escapeRegExp = (value: string): string =>
  value.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

/**
 * The CSV wizard's inner screens still render hardcoded English (Story 90.1's
 * components do not call `t()`): DW-1291. The fr walk records what it finds
 * there instead of failing; drop this once the wizard is translated.
 */
const KNOWN_GAP = 'known-gap DW-1291';
const WIZARD_GAP_SCREENS = new Set(['mapping', 'validation', 'options']);

/** The h1 of the current step or guide. */
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

/** A fresh profile lands on step 1 by itself. */
async function expectStep1(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/welcome/, { timeout: 30_000 });
  await expect(page.getByTestId('language-selector')).toBeVisible({
    timeout: 30_000,
  });
}

/** Step 2's footer: Skip until something was visited, then Continue. */
async function leaveStep2(page: Page): Promise<void> {
  const skip = page.getByTestId('onboarding-skip');
  const proceed = skip.or(page.getByTestId('onboarding-continue'));
  await proceed.first().click();
  await expect(page).toHaveURL(/\/onboarding\/complete/, { timeout: 15_000 });
}

test.describe('Onboarding first-run walkthrough @regression @workflows @onboarding', () => {
  test('SM-L1: first launch → import 500 contacts → filled graph → step 2 Skip → step 3', async ({}, testInfo) => {
    test.setTimeout(300_000);
    const en = loadLocale('en');

    const startedAt = Date.now();
    const { app, cleanup } = await launchFirstRun();
    try {
      const oauth = await recordOAuthRequests(app);
      const page = await getMainWindow(app);
      await waitForAppReady(page);
      await expectStep1(page);
      const welcomeAt = Date.now();
      await watchFilledPane(page, SM_L1_CONTACTS);

      await importCsvThroughDialog(page, {
        rowName: translate(en, 'onboarding.contacts.importFile.title'),
        file: contactsCsv(SM_L1_CONTACTS, 'sm-l1-500-contacts.csv'),
        expectAllPassed: SM_L1_CONTACTS,
      });

      const filledAt = await filledPaneAt(page);
      const pane = page.getByTestId('onboarding-graph-pane');
      const legend = pane.getByTestId('onboarding-graph-legend');
      await expect(legend).toContainText(/500\s*contacts/);
      await expect(legend).toContainText(
        new RegExp(`${companyCount(SM_L1_CONTACTS)}\\s*organisations`)
      );
      await expect(pane.getByTestId('onboarding-graph-caption')).toHaveCount(0);
      await expect(
        pane.locator('[data-testid="onboarding-graph-canvas"] canvas').first()
      ).toBeAttached();
      await expect(
        pane.getByTestId('onboarding-graph-placeholder')
      ).toHaveCount(0);
      // Recorded now, so a later failure does not lose the measurement.
      await emitSmL1(testInfo, {
        timeToFilledGraphMs: filledAt - startedAt,
        timeToWelcomeMs: welcomeAt - startedAt,
        contacts: SM_L1_CONTACTS,
      });

      // Step 1 → step 2 (Skip) → step 3.
      const proceed = page.getByTestId('onboarding-continue');
      await expect(proceed).toHaveText(
        `Continue with ${SM_L1_CONTACTS} contacts`
      );
      await proceed.click();
      await expect(page).toHaveURL(/\/onboarding\/ai/, { timeout: 15_000 });
      await page.getByTestId('onboarding-skip').click();
      await expect(page).toHaveURL(/\/onboarding\/complete/, {
        timeout: 15_000,
      });
      await expect(heading(page)).toContainText(
        translate(en, 'onboarding.summary.title')
      );

      // Step 3 (Story 93.9) reports what the walk did: 500 contacts from a
      // file, no assistant (step 2 was skipped), the privacy line.
      const contactsTile = page.getByTestId('summary-tile-contacts');
      await expect(contactsTile).toContainText(
        translate(en, 'onboarding.summary.contacts.count_other', {
          count: SM_L1_CONTACTS,
        }),
        { timeout: 15_000 }
      );
      await expect(contactsTile).toContainText(
        translate(en, 'onboarding.summary.status.done')
      );
      await expect(contactsTile).toContainText(
        translate(en, 'onboarding.summary.contacts.from.importFile')
      );
      await expect(page.getByTestId('summary-tile-assistant')).toContainText(
        translate(en, 'onboarding.summary.assistant.notSetUpTitle')
      );
      await expect(page.getByTestId('onboarding-privacy')).toHaveText(
        translate(en, 'onboarding.summary.privacy')
      );

      // "Open the graph" completes onboarding and lands on the graph, never
      // on /dashboard (DW-1205).
      await page
        .getByRole('button', {
          name: translate(en, 'onboarding.summary.openGraph'),
        })
        .click();
      await expect(page).toHaveURL(/\/network/, { timeout: 15_000 });
      await expect
        .poll(
          async () =>
            (
              await page.evaluate(async () =>
                globalThis.kg.user.getOnboarding()
              )
            ).data?.state,
          { timeout: 10_000 }
        )
        .toBe('completed');
      await expect(page).toHaveURL(/\/network/);

      expect(await oauth.hits()).toEqual([]);
    } finally {
      await cleanup();
    }
  });

  test('axe: every onboarding screen at 1024×716 and at 200% zoom', async () => {
    test.setTimeout(300_000);
    const en = loadLocale('en');
    const { app, cleanup } = await launchFirstRun();
    try {
      const page = await getMainWindow(app);
      await waitForAppReady(page);
      await expectStep1(page);
      await sizeWindow(app, page, { ...NARROW, zoom: 1 });

      await auditAtBothSizes(app, page, 'step 1 (empty)');

      // Step 1's in-step contact form (Story 93.6).
      await page
        .getByRole('button', {
          name: translate(en, 'onboarding.contacts.createContact.title'),
        })
        .click();
      await expect(page.getByTestId('create-contact-save')).toBeVisible();
      await auditAtBothSizes(app, page, 'contact form');
      await page
        .getByRole('button', {
          name: translate(
            en,
            'onboarding.contacts.createContact.backToChoices'
          ),
        })
        .click();

      await importCsvThroughDialog(page, {
        rowName: translate(en, 'onboarding.contacts.importFile.title'),
        file: contactsCsv(12, 'axe-contacts.csv'),
        expectAllPassed: 12,
        // A click on the row's face away from the title (its tile) opens it:
        // the button's stretched click area (Story 93.10's ChoiceRow fix).
        open: () =>
          page
            .getByTestId('way-in-importFile-title-face')
            .click({ position: { x: 30, y: 30 } }),
        onScreen: (screen) =>
          auditAtBothSizes(app, page, `import dialog: ${screen}`),
      });
      await expect(page.getByTestId('onboarding-continue')).toBeVisible();
      await auditAtBothSizes(app, page, 'step 1 (filled)');

      await page.getByTestId('onboarding-continue').click();
      await expect(page).toHaveURL(/\/onboarding\/ai/, { timeout: 15_000 });
      await auditAtBothSizes(app, page, 'step 2');

      await page
        .getByRole('button', {
          name: translate(en, 'onboarding.ai.rows.assistant.title'),
        })
        .click();
      await expect(page).toHaveURL(/\/onboarding\/assistant/);
      await expect(heading(page)).toBeFocused();
      await auditAtBothSizes(app, page, 'assistant guide');
      await page
        .getByRole('button', {
          name: translate(en, 'onboarding.steps.back'),
          exact: true,
        })
        .click();
      await expect(page).toHaveURL(/\/onboarding\/ai/);

      // The local AI row may be unavailable on this machine (OS or memory
      // floor); the guide is reached by its route either way.
      await page.evaluate(() => {
        globalThis.location.hash = '/onboarding/local-ai';
      });
      await expect(page).toHaveURL(/\/onboarding\/local-ai/);
      await expect(heading(page)).toContainText(
        translate(en, 'onboarding.localAi.title')
      );
      await auditAtBothSizes(app, page, 'local AI guide');
      await page
        .getByRole('button', {
          name: translate(en, 'onboarding.steps.back'),
          exact: true,
        })
        .click();
      await expect(page).toHaveURL(/\/onboarding\/ai/);

      await leaveStep2(page);
      await expect(heading(page)).toContainText(
        translate(en, 'onboarding.summary.title')
      );
      await auditAtBothSizes(app, page, 'step 3');
    } finally {
      await cleanup();
    }
  });

  test('fr: every screen in French, French plural rules, no raw key or English fallback', async ({}, testInfo) => {
    test.setTimeout(240_000);
    const fr = loadLocale('fr');
    const englishOnly = englishOnlyStrings();
    const { app, cleanup } = await launchFirstRun();
    try {
      const oauth = await recordOAuthRequests(app);
      const page = await getMainWindow(app);
      await waitForAppReady(page);
      await expectStep1(page);

      /** No raw key and no English-only string on the current screen. */
      /**
       * No raw key and no English-only string on the current screen. On a
       * `knownGap` screen the English found is recorded as an annotation
       * instead of failing (DW-1291).
       */
      const expectFrench = async (
        screen: string,
        options: { knownGap?: boolean } = {}
      ) => {
        expect
          .soft(await scanForRawTranslationKeys(page), `${screen}: raw keys`)
          .toEqual([]);
        const english = await englishFallbacks(
          page,
          englishOnly,
          new Set(CSV_HEADERS)
        );
        if (options.knownGap) {
          if (english.length > 0) {
            testInfo.annotations.push({
              type: KNOWN_GAP,
              description: `${screen}: ${english.join(' | ')}`,
            });
          }
          return;
        }
        expect.soft(english, `${screen}: English text`).toEqual([]);
      };

      await page.getByTestId('language-selector').selectOption('fr');
      await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
      await expect(heading(page)).toContainText(
        translate(fr, 'onboarding.steps.welcome.title')
      );
      const legend = page.getByTestId('onboarding-graph-legend').first();
      // French: 0 is singular.
      await expect(legend).toContainText(/(?<!\d)0\s*contact(?!s)/);
      await expect(legend).toContainText(/(?<!\d)0\s*organisation(?!s)/);
      await expectFrench('step 1 (empty)');

      // Create one contact through the in-step form.
      await page
        .getByRole('button', {
          name: translate(fr, 'onboarding.contacts.createContact.title'),
        })
        .click();
      const field = (key: string) =>
        page.getByLabel(
          new RegExp(
            `^${escapeRegExp(
              translate(fr, `onboarding.contacts.createContact.fields.${key}`)
            )}`
          )
        );
      await expect(field('firstName')).toBeFocused();
      await expectFrench('contact form');
      await field('firstName').fill('Élise');
      await field('lastName').fill('Marchand');
      await page.getByTestId('create-contact-save').click();
      await expect(page.getByTestId('create-contact-saved-line')).toBeFocused({
        timeout: 15_000,
      });
      await expect(legend).toContainText(/(?<!\d)1\s*contact(?!s)/, {
        timeout: 15_000,
      });
      const proceed = page.getByTestId('onboarding-continue');
      await expect(proceed).toHaveText('Continuer avec 1 contact');
      await expectFrench('contact saved');
      await page
        .getByRole('button', {
          name: translate(
            fr,
            'onboarding.contacts.createContact.backToChoices'
          ),
        })
        .click();

      // Then a small file: the counts turn plural.
      await importCsvThroughDialog(page, {
        rowName: translate(fr, 'onboarding.contacts.importFile.title'),
        file: contactsCsv(5, 'contacts-fr.csv'),
        onScreen: (screen) =>
          expectFrench(`import dialog: ${screen}`, {
            knownGap: WIZARD_GAP_SCREENS.has(screen),
          }),
      });
      await expect(legend).toContainText(/(?<!\d)6\s*contacts/, {
        timeout: 15_000,
      });
      await expect(proceed).toHaveText('Continuer avec 6 contacts');
      await expectFrench('step 1 (filled)');

      await proceed.click();
      await expect(page).toHaveURL(/\/onboarding\/ai/, { timeout: 15_000 });
      await expect(heading(page)).toContainText(
        translate(fr, 'onboarding.ai.title')
      );
      await expectFrench('step 2');

      await page
        .getByRole('button', {
          name: translate(fr, 'onboarding.ai.rows.assistant.title'),
        })
        .click();
      await expect(page).toHaveURL(/\/onboarding\/assistant/);
      await expectFrench('assistant guide');
      await page
        .getByRole('button', {
          name: translate(fr, 'onboarding.steps.back'),
          exact: true,
        })
        .click();
      await expect(page).toHaveURL(/\/onboarding\/ai/);

      await page.evaluate(() => {
        globalThis.location.hash = '/onboarding/local-ai';
      });
      await expect(heading(page)).toContainText(
        translate(fr, 'onboarding.localAi.title')
      );
      await expectFrench('local AI guide');
      await page
        .getByRole('button', {
          name: translate(fr, 'onboarding.steps.back'),
          exact: true,
        })
        .click();
      await expect(page).toHaveURL(/\/onboarding\/ai/);

      await leaveStep2(page);
      await expect(heading(page)).toContainText(
        translate(fr, 'onboarding.summary.title')
      );
      await expect(page).toHaveTitle(
        new RegExp(
          `${escapeRegExp(translate(fr, 'onboarding.summary.title'))} — PersonalFLOW$`
        )
      );
      // The contacts tile counts both ways in, in French plural form.
      const contactsTile = page.getByTestId('summary-tile-contacts');
      await expect(contactsTile).toContainText(
        translate(fr, 'onboarding.summary.contacts.count_other', { count: 6 }),
        { timeout: 15_000 }
      );
      await expect(contactsTile).toContainText(
        translate(fr, 'onboarding.summary.status.done')
      );
      await expectFrench('step 3');

      // "Ouvrir les contacts" completes onboarding on /contacts (DW-1205).
      await page
        .getByRole('button', {
          name: translate(fr, 'onboarding.summary.openContacts'),
        })
        .click();
      await expect(page).toHaveURL(/\/contacts/, { timeout: 15_000 });
      await expect
        .poll(
          async () =>
            (
              await page.evaluate(async () =>
                globalThis.kg.user.getOnboarding()
              )
            ).data?.state,
          { timeout: 10_000 }
        )
        .toBe('completed');
      await expect(page).not.toHaveURL(/\/dashboard/);

      expect(await oauth.hits()).toEqual([]);
    } finally {
      await cleanup();
    }
  });
});
