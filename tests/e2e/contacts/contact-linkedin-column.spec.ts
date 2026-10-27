/**
 * LinkedIn column beside the contact (Story 87.5)
 *
 * "Enrich" opens an in-flow right-hand column on `/contacts/:id` that
 * replaced the LinkedIn tab. At 1024px with the sidebar on the rail and at
 * 1440px pinned, the column and the contact details never overlap and the
 * shell grows no horizontal scroll. (A stored `pinned` withheld below 1400px
 * is asserted by Story 87.6, which lands the column-priority rule.)
 * @tags @regression @contact @detail
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { ContactsListPage, ContactDetailPage, SidebarPage } from '../pages';
import { submitMultiStepModal } from '../helpers';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

async function createAndOpenContact(
  mainWindow: Page
): Promise<ContactDetailPage> {
  const contactsPage = new ContactsListPage(mainWindow);
  await contactsPage.navigate();
  await contactsPage.assertLoaded();

  const suffix = Date.now().toString().slice(-6);
  const firstName = `Enrich${suffix}`;
  const lastName = `Column${suffix}`;
  await contactsPage.clickCreateContact();
  const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
  await expect(modal).toBeVisible();
  await modal.locator('#firstName').first().fill(firstName);
  await modal.locator('#lastName').first().fill(lastName);
  await submitMultiStepModal(mainWindow, modal);
  await contactsPage.clickContact(`${firstName} ${lastName}`);

  const detailPage = new ContactDetailPage(mainWindow);
  await detailPage.assertLoaded();
  return detailPage;
}

async function settleLayout(mainWindow: Page): Promise<void> {
  await mainWindow.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      })
  );
}

async function assertBesideWithoutOverlap(
  mainWindow: Page,
  detailPage: ContactDetailPage
): Promise<void> {
  const pane = await detailPage.detailsPane.boundingBox();
  const column = await detailPage.linkedInColumn.boundingBox();
  expect(pane).not.toBeNull();
  expect(column).not.toBeNull();
  // Beside, not over: the column starts where the details pane ends.
  expect(column!.x).toBeGreaterThanOrEqual(pane!.x + pane!.width - 1);

  const overflow = await mainWindow.evaluate(() => {
    const main = document.getElementById('shell-main');
    const pane = document.querySelector<HTMLElement>(
      '[data-testid="contact-detail-pane"]'
    );
    return {
      main: main ? main.scrollWidth - main.clientWidth : 0,
      pane: pane ? pane.scrollWidth - pane.clientWidth : 0,
      document:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    };
  });
  expect(overflow.main).toBeLessThanOrEqual(0);
  expect(overflow.pane).toBeLessThanOrEqual(0);
  expect(overflow.document).toBeLessThanOrEqual(0);
}

test.describe('LinkedIn column @regression @contact', () => {
  test.afterEach(async ({ mainWindow, consoleMonitor, logCapture }) => {
    // The app is worker-scoped: restore the default 1200x800 window.
    await mainWindow.setViewportSize({ width: 1200, height: 800 });
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('the tab bar has no LinkedIn tab; Enrich opens and closes the column', async ({
    mainWindow,
  }) => {
    const detailPage = await createAndOpenContact(mainWindow);
    await expect(
      mainWindow.locator('[data-testid="contact-tab-linkedin"]')
    ).toHaveCount(0);
    await expect(detailPage.enrichButton).toHaveAttribute(
      'aria-expanded',
      'false'
    );

    await detailPage.openLinkedInColumn();
    await expect(detailPage.enrichButton).toHaveAttribute(
      'aria-controls',
      'linkedin-column'
    );
    await expect(
      mainWindow.getByRole('complementary', { name: 'LinkedIn' })
    ).toBeVisible();

    // The column stays while the details switch tabs.
    await detailPage.clickTab('company');
    await expect(detailPage.linkedInColumn).toBeVisible();

    await detailPage.closeLinkedInColumn();
    await expect(detailPage.enrichButton).toBeFocused();
    await expect(detailPage.enrichButton).not.toHaveAttribute('aria-controls');
  });

  test('at 1024px on the rail the column sits beside the details', async ({
    mainWindow,
  }) => {
    await mainWindow.setViewportSize({ width: 1024, height: 768 });
    await settleLayout(mainWindow);
    await new SidebarPage(mainWindow).unpin();
    const stored = await mainWindow.evaluate(() =>
      localStorage.getItem('personalflow:sidebarMode')
    );
    expect(stored).toBe('rail');

    const detailPage = await createAndOpenContact(mainWindow);
    await detailPage.openLinkedInColumn();
    await settleLayout(mainWindow);

    const column = await detailPage.linkedInColumn.boundingBox();
    expect(Math.round(column!.width)).toBe(350);
    await assertBesideWithoutOverlap(mainWindow, detailPage);
    // The details pane is narrower than 760px: header actions go icon-only.
    await expect(detailPage.enrichButton).toHaveAttribute('data-icon-only', '');
    await expect(detailPage.enrichButton).toHaveAccessibleName(
      'Enrich from LinkedIn'
    );
  });

  test('at 1440px pinned the column sits beside the details', async ({
    mainWindow,
  }) => {
    await mainWindow.setViewportSize({ width: 1440, height: 900 });
    await settleLayout(mainWindow);
    await new SidebarPage(mainWindow).pin();

    const detailPage = await createAndOpenContact(mainWindow);
    await detailPage.openLinkedInColumn();
    await settleLayout(mainWindow);

    const column = await detailPage.linkedInColumn.boundingBox();
    expect(Math.round(column!.width)).toBe(380);
    await assertBesideWithoutOverlap(mainWindow, detailPage);
    const inset = await mainWindow.evaluate(() =>
      document.documentElement.style.getPropertyValue('--linkedin-column-inset')
    );
    expect(Number.parseInt(inset, 10)).toBeGreaterThanOrEqual(380);

    await detailPage.closeLinkedInColumn();
    const insetAfter = await mainWindow.evaluate(() =>
      document.documentElement.style.getPropertyValue('--linkedin-column-inset')
    );
    expect(insetAfter).toBe('0px');
  });
});
