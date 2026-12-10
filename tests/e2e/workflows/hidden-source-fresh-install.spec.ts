// SPDX-License-Identifier: EUPL-1.2
/**
 * FR-L9 fresh-install walk (Story 89.6, AD-31).
 *
 * On a fresh profile (onboarding bypassed, one contact the user created) the
 * walk visits Settings (every tab), Suggestions (every status and every
 * filter menu), the activity center, the command palette, a contact page and
 * the graph. On each surface it asserts that no text, accessible name or
 * control names a hidden source, and that no busy indicator stays. Across
 * the whole walk it asserts that no error toast appeared and that the
 * renderer logged no error (a call to an unregistered hidden channel logs
 * one).
 *
 * The surfaces and their status are listed in the inventory
 * `docs/05-implementation/89-6-hidden-source-inventory/inventory.md`; the
 * upgraded-install half of the same walk is Story 94.6.
 *
 * One test with a step per surface and soft assertions, so one run reports
 * every leak at once.
 *
 * Tags: @regression @workflows @hidden-sources
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import {
  ContactDetailPage,
  ContactsListPage,
  SettingsPage,
  SidebarPage,
} from '../pages';
import { GraphModePage } from '../pages/GraphModePage';
import { createContactViaIpc } from '../helpers/seeders';
import {
  expectNoEndlessSpinner,
  expectNoHiddenSourceLeak,
  hiddenSourceLeaks,
  installErrorToastRecorder,
  recordedErrorToasts,
} from '../helpers/hiddenSourceWalk';
import { HIDDEN_SOURCES } from '../../../src/shared/hiddenSources';
import { hiddenSourcesNamedIn } from '../../helpers/hiddenSourceText';

const CONSOLE_IGNORE = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

/** The user's own contact: no LinkedIn URL, a neutral email domain. */
const CONTACT = {
  first_name: 'Walk',
  last_name: 'Fresh',
  email: 'walk.fresh@example.com',
  job_title: 'Engineer',
};

/**
 * DW-1180: the graph's company-mode empty state still names LinkedIn until
 * Story 90.8 (graph and contacts empty states) replaces its copy. Tolerated,
 * not required; delete this list once 90.8 is on dev.
 */
const GRAPH_EMPTY_STATE_DW_1180 = [
  'Add employer information to your contacts, or import them from LinkedIn, to see the company network.',
  'Import from LinkedIn',
] as const;

/** Open each Radix select under `scope`, check its options, close it. */
async function checkSelectMenus(
  page: Page,
  surface: string,
  scope: string
): Promise<void> {
  const triggers = page.locator(`${scope} [role="combobox"]`);
  const count = await triggers.count();
  for (let index = 0; index < count; index += 1) {
    await triggers.nth(index).click();
    const listbox = page.locator('[role="listbox"]');
    await expect(listbox).toBeVisible();
    await expectNoHiddenSourceLeak(page, `${surface} menu ${index + 1}`, {
      root: '[role="listbox"]',
    });
    await page.keyboard.press('Escape');
    await expect(listbox).toBeHidden();
  }
}

test.describe('Hidden sources on a fresh install @regression @workflows @hidden-sources', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(CONSOLE_IGNORE);
    logCapture.assertNoFatalErrors();
  });

  test('no surface offers, names or waits on a hidden source', async ({
    mainWindow,
  }) => {
    test.setTimeout(180_000);
    await installErrorToastRecorder(mainWindow);
    await createContactViaIpc(mainWindow, CONTACT);
    const sidebar = new SidebarPage(mainWindow);

    await test.step('Settings, every tab', async () => {
      const settings = new SettingsPage(mainWindow);
      await settings.navigate();
      await settings.assertLoaded();
      const tabs = mainWindow.locator('[data-testid^="page-settings-tab-"]');
      const tabIds = await tabs.evaluateAll((els) =>
        els.map((el) => el.getAttribute('data-testid') ?? '')
      );
      expect(tabIds.length).toBeGreaterThan(1);
      for (const tabId of tabIds) {
        const tab = tabId.replace('page-settings-tab-', '');
        await mainWindow.locator(`[data-testid="${tabId}"]`).click();
        await expect(
          mainWindow.locator(`[data-testid="page-settings-${tab}-panel"]`)
        ).toBeVisible();
        await expectNoEndlessSpinner(mainWindow, `Settings → ${tab}`);
        await expectNoHiddenSourceLeak(mainWindow, `Settings → ${tab}`);
      }
    });

    await test.step('Suggestions, every status and filter menu', async () => {
      await sidebar.navigateTo('suggestions');
      const toolbar = 'nav[aria-label]:has([role="combobox"])';
      await expect(mainWindow.locator(toolbar)).toBeVisible();
      await expectNoEndlessSpinner(mainWindow, 'Suggestions');
      await expectNoHiddenSourceLeak(mainWindow, 'Suggestions');
      await checkSelectMenus(mainWindow, 'Suggestions', toolbar);

      // Every status of the first menu: each shows its own empty state.
      const status = mainWindow.locator(`${toolbar} [role="combobox"]`).first();
      await status.click();
      const statusOptions = mainWindow.locator(
        '[role="listbox"] [role="option"]'
      );
      const optionCount = await statusOptions.count();
      expect(optionCount).toBeGreaterThan(1);
      await mainWindow.keyboard.press('Escape');
      for (let index = 0; index < optionCount; index += 1) {
        await status.click();
        await statusOptions.nth(index).click();
        await expectNoEndlessSpinner(
          mainWindow,
          `Suggestions status ${index + 1}`
        );
        await expectNoHiddenSourceLeak(
          mainWindow,
          `Suggestions status ${index + 1}`
        );
      }
    });

    await test.step('Activity center', async () => {
      await sidebar.pin();
      const footer = mainWindow.locator('[data-testid="sidebar-footer"]');
      await expect(footer).toBeVisible();
      await expectNoEndlessSpinner(mainWindow, 'Activity center');
      await expectNoHiddenSourceLeak(mainWindow, 'Activity center', {
        root: '[data-testid="sidebar-footer"]',
      });
      await sidebar.unpin();
    });

    await test.step('Command palette, default list and a query per source', async () => {
      const input = mainWindow.locator('[data-testid="command-palette-input"]');
      await mainWindow.keyboard.press(
        process.platform === 'darwin' ? 'Meta+k' : 'Control+k'
      );
      await expect(input).toBeFocused();
      const palette =
        '[role="dialog"]:has([data-testid="command-palette-input"])';
      await expectNoHiddenSourceLeak(mainWindow, 'Command palette', {
        root: palette,
      });
      for (const source of HIDDEN_SOURCES) {
        await input.fill(source);
        // Search is debounced: wait until the results answer this query (the
        // "Create \"…\"" row echoes it) before reading them.
        const results = mainWindow.locator(`${palette} [role="option"]`);
        await expect(
          results.filter({ hasText: `"${source}"` }).first()
        ).toBeVisible();
        // The query is the user's own text: only what the palette adds to it
        // is checked.
        const options = await results.allInnerTexts();
        const offered = options.filter(
          (option) =>
            hiddenSourcesNamedIn(option.replaceAll(`"${source}"`, '')).length >
            0
        );
        expect
          .soft(offered, `Command palette: results for "${source}"`)
          .toEqual([]);
      }
      await input.fill('');
      await mainWindow.keyboard.press('Escape');
      await expect(input).toBeHidden();
    });

    await test.step('Contact page', async () => {
      const contacts = new ContactsListPage(mainWindow);
      await contacts.navigate();
      await contacts.assertLoaded();
      await contacts.clickContact(`${CONTACT.first_name} ${CONTACT.last_name}`);
      const detail = new ContactDetailPage(mainWindow);
      await detail.assertLoaded();
      await expectNoEndlessSpinner(mainWindow, 'Contact page');
      await expectNoHiddenSourceLeak(mainWindow, 'Contact page');
      for (const tab of ['company', 'notes'] as const) {
        await detail.clickTab(tab);
        await expectNoEndlessSpinner(mainWindow, `Contact page → ${tab}`);
        await expectNoHiddenSourceLeak(mainWindow, `Contact page → ${tab}`);
      }
    });

    await test.step('Graph', async () => {
      const graph = new GraphModePage(mainWindow);
      await graph.enter();
      await expectNoEndlessSpinner(mainWindow, 'Graph');
      const allowed = GRAPH_EMPTY_STATE_DW_1180;
      await expectNoHiddenSourceLeak(mainWindow, 'Graph', { allowed });
      for (const mode of ['workRelationships', 'tagLinked'] as const) {
        await graph.selectViewMode(mode);
        await expectNoEndlessSpinner(mainWindow, `Graph → ${mode}`);
        await expectNoHiddenSourceLeak(mainWindow, `Graph → ${mode}`, {
          allowed,
        });
      }
      await graph.backToClassic();
    });

    await test.step('No error toast during the walk', async () => {
      expect(await recordedErrorToasts(mainWindow)).toEqual([]);
    });
  });
});

// Positive controls: the walk's checks are not vacuous on the real app. No
// console assertion here: the forced delete failure logs an error by design.
test.describe('Hidden-source walk checks @regression @workflows @hidden-sources', () => {
  test('catch hidden-source text and a real error toast', async ({
    electronApp,
    mainWindow,
  }) => {
    await installErrorToastRecorder(mainWindow);

    await test.step('a node naming a hidden source is reported', async () => {
      await mainWindow.evaluate(() => {
        const probe = document.createElement('div');
        probe.id = 'pf-hidden-source-probe';
        probe.textContent = 'Connect Gmail';
        document.body.appendChild(probe);
      });
      expect(await hiddenSourceLeaks(mainWindow)).toContainEqual({
        kind: 'text',
        text: 'Connect Gmail',
        sources: ['gmail'],
      });
      await mainWindow.evaluate(() =>
        document.getElementById('pf-hidden-source-probe')?.remove()
      );
    });

    await test.step('an error toast is recorded', async () => {
      await createContactViaIpc(mainWindow, CONTACT);
      const contacts = new ContactsListPage(mainWindow);
      await contacts.navigate();
      await contacts.clickContact(`${CONTACT.first_name} ${CONTACT.last_name}`);
      const detail = new ContactDetailPage(mainWindow);
      await detail.assertLoaded();
      // A refused delete shows the contact page's error toast.
      await electronApp.evaluate(({ ipcMain }) => {
        ipcMain.removeHandler('kg:entity:delete');
        ipcMain.handle('kg:entity:delete', async () => ({
          success: false,
          error: 'probe',
        }));
      });
      await detail.deleteContact();
      await expect.poll(() => recordedErrorToasts(mainWindow)).toHaveLength(1);
    });
  });
});
