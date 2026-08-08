/**
 * Screen Reader Compatibility Tests
 * Verifies ARIA labels, roles, and semantic HTML for screen reader users.
 *
 * Consolidation note: these five checks previously launched Electron five
 * times. Four probe the contacts page and one probes settings — all
 * read-only over the same running app, so we run them in ONE launch,
 * visiting contacts once and settings once. Independent verifications use
 * `expect.soft` so every failing probe is reported, not just the first.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage, SettingsPage } from '../pages';

test.describe('Screen Reader Compatibility @regression @a11y', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should expose accessible names, roles, and semantics to screen readers', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // ── Probe 1: ARIA labels on icon-only buttons (contacts) ────────
    const iconOnlyButtons = await mainWindow.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const violations: string[] = [];
      for (const button of buttons) {
        const textContent = button.textContent?.trim() ?? '';
        const hasOnlyIcons =
          textContent === '' ||
          (button.querySelector('svg') !== null && textContent.length <= 1);
        if (hasOnlyIcons) {
          const ariaLabel = button.getAttribute('aria-label');
          const ariaLabelledBy = button.getAttribute('aria-labelledby');
          const title = button.getAttribute('title');
          const srOnlyText = button.querySelector('.sr-only')?.textContent;
          if (!ariaLabel && !ariaLabelledBy && !title && !srOnlyText) {
            const testId = button.getAttribute('data-testid') ?? 'unknown';
            const classes = button.className.substring(0, 50);
            violations.push(
              `button[data-testid="${testId}"] (class: ${classes})`
            );
          }
        }
      }
      return violations;
    });
    if (iconOnlyButtons.length > 0) {
      console.warn(
        `[a11y] ${iconOnlyButtons.length} icon-only button(s) missing accessible names:\n  ${iconOnlyButtons.join('\n  ')}`
      );
    }
    // TODO(a11y): ratchet this budget to 0 — needs a local run to enumerate
    // the current offenders before it can be tightened without flaking CI.
    expect
      .soft(
        iconOnlyButtons.length,
        'too many icon-only buttons lack accessible names'
      )
      .toBeLessThan(10);

    // ── Probe 2: modal roles and descriptions (contacts) ────────────
    // The create button is always rendered (contacts/index.tsx:216).
    await expect(contactsPage.createButton).toBeVisible();
    await contactsPage.clickCreateContact();

    const dialog = mainWindow.locator('[role="dialog"]').first();
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('role', 'dialog');

    const dialogAttributes = await mainWindow.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      if (!dialog) return null;
      return {
        hasAriaLabel: dialog.hasAttribute('aria-label'),
        hasAriaLabelledBy: dialog.hasAttribute('aria-labelledby'),
        hasAriaDescribedBy: dialog.hasAttribute('aria-describedby'),
        hasTitle: dialog.querySelector('[role="heading"], h1, h2, h3') !== null,
      };
    });
    expect.soft(dialogAttributes, 'dialog should exist').not.toBeNull();
    const hasAccessibleName =
      !!dialogAttributes &&
      (dialogAttributes.hasAriaLabel ||
        dialogAttributes.hasAriaLabelledBy ||
        dialogAttributes.hasTitle);
    expect
      .soft(hasAccessibleName, 'dialog should have an accessible name')
      .toBe(true);

    // Close the modal before running the remaining page-level probes.
    await mainWindow.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});

    // ── Probe 3: heading hierarchy (contacts) ───────────────────────
    const headingIssues = await mainWindow.evaluate(() => {
      const headings = Array.from(
        document.querySelectorAll('h1, h2, h3, h4, h5, h6')
      );
      const issues: string[] = [];
      let lastLevel = 0;
      for (const heading of headings) {
        if ((heading as HTMLElement).offsetParent === null) continue;
        const level = parseInt(heading.tagName.charAt(1), 10);
        const text = heading.textContent?.trim().substring(0, 40) ?? '';
        if (lastLevel === 0 && level > 2) {
          issues.push(
            `First visible heading is <h${level}> ("${text}") — expected h1 or h2`
          );
        }
        if (lastLevel > 0 && level > lastLevel + 1) {
          issues.push(
            `Heading level skipped from <h${lastLevel}> to <h${level}> ("${text}")`
          );
        }
        lastLevel = level;
      }
      return issues;
    });
    if (headingIssues.length > 0) {
      console.warn(
        `[a11y] Heading hierarchy issues:\n  ${headingIssues.join('\n  ')}`
      );
    }
    // TODO(a11y): ratchet this budget to 0 — needs a local run to enumerate
    // the current offenders before it can be tightened without flaking CI.
    expect
      .soft(headingIssues.length, 'heading hierarchy has too many issues')
      .toBeLessThan(5);

    // ── Probe 4: alt text on images (contacts) ──────────────────────
    const imagesWithoutAlt = await mainWindow.evaluate(() => {
      const images = Array.from(document.querySelectorAll('img'));
      const violations: string[] = [];
      for (const img of images) {
        if ((img as HTMLElement).offsetParent === null) continue;
        const alt = img.getAttribute('alt');
        const role = img.getAttribute('role');
        if (alt === null && role !== 'presentation' && role !== 'none') {
          const src = img.getAttribute('src')?.substring(0, 60) ?? 'unknown';
          violations.push(`img[src="${src}"] — missing alt attribute`);
        }
      }
      return violations;
    });
    if (imagesWithoutAlt.length > 0) {
      console.warn(
        `[a11y] ${imagesWithoutAlt.length} image(s) missing alt text:\n  ${imagesWithoutAlt.join('\n  ')}`
      );
    }
    expect.soft(imagesWithoutAlt.length, 'images missing alt text').toBe(0);

    // ── Probe 5: descriptive labels for form fields (settings) ──────
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();

    const unlabeledFields = await mainWindow.evaluate(() => {
      const formElements = Array.from(
        document.querySelectorAll('input, select, textarea')
      );
      const violations: string[] = [];
      for (const element of formElements) {
        if (
          element.getAttribute('type') === 'hidden' ||
          (element as HTMLElement).offsetParent === null
        ) {
          continue;
        }
        const hasAriaLabel = element.getAttribute('aria-label') !== null;
        const hasAriaLabelledBy =
          element.getAttribute('aria-labelledby') !== null;
        // NOTE: placeholder is deliberately NOT accepted — it disappears on
        // input and is not a reliable accessible name (WCAG 2.5.3 / 3.3.2).
        const hasLabelFor =
          element.id !== '' &&
          document.querySelector(`label[for="${element.id}"]`) !== null;
        const insideLabel = element.closest('label') !== null;
        const hasLabel =
          hasAriaLabel || hasAriaLabelledBy || hasLabelFor || insideLabel;
        if (!hasLabel) {
          const testId = element.getAttribute('data-testid') ?? 'unknown';
          const tagName = element.tagName.toLowerCase();
          const type = element.getAttribute('type') ?? '';
          violations.push(
            `${tagName}[type="${type}"][data-testid="${testId}"]`
          );
        }
      }
      return violations;
    });
    // Every visible form field on the Settings page MUST have an accessible
    // name — no soft threshold; an unlabeled field is a hard failure.
    expect
      .soft(
        unlabeledFields,
        `Settings page has unlabeled form fields:\n  ${unlabeledFields.join('\n  ')}`
      )
      .toEqual([]);
  });
});
