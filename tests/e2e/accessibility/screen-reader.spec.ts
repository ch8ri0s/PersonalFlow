/**
 * Screen Reader Compatibility Tests
 * Verifies ARIA labels, roles, and semantic HTML for screen reader users.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import {
  ContactsListPage,
  CompaniesListPage,
  SettingsPage,
  SidebarPage,
} from '../pages';

test.describe('Screen Reader Compatibility @regression @a11y', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should have proper ARIA labels on icon buttons', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Find all buttons that only contain SVG/icon (no text content)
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

    // No more than a few missing labels is acceptable as a warning
    // Fail if a large number of icon buttons lack labels
    expect(iconOnlyButtons.length).toBeLessThan(10);
  });

  test('should have descriptive labels for form fields', async ({
    mainWindow,
  }) => {
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();

    // Check all input/select/textarea elements for associated labels.
    //
    // NOTE (2026-04-08): the previous version of this block had an
    // operator-precedence bug where `A || B || C || id ? label : false`
    // parsed as `(A || B || C || id) ? label : false`, which meant
    // `aria-label` alone was NEVER considered sufficient — the test
    // would flag every field that had an aria-label but no
    // `<label for>`. This version evaluates each accessibility hook
    // independently and uses an explicit parenthesised label-for check.
    const unlabeledFields = await mainWindow.evaluate(() => {
      const formElements = Array.from(
        document.querySelectorAll('input, select, textarea')
      );
      const violations: string[] = [];

      for (const element of formElements) {
        // Skip hidden inputs
        if (
          element.getAttribute('type') === 'hidden' ||
          (element as HTMLElement).offsetParent === null
        ) {
          continue;
        }

        const hasAriaLabel = element.getAttribute('aria-label') !== null;
        const hasAriaLabelledBy =
          element.getAttribute('aria-labelledby') !== null;
        const hasPlaceholder = element.getAttribute('placeholder') !== null;
        const hasLabelFor =
          element.id !== '' &&
          document.querySelector(`label[for="${element.id}"]`) !== null;
        const insideLabel = element.closest('label') !== null;

        const hasLabel =
          hasAriaLabel ||
          hasAriaLabelledBy ||
          hasPlaceholder ||
          hasLabelFor ||
          insideLabel;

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

    // Every visible form field on the Settings page MUST have an
    // accessible name. The previous soft threshold of `<15` was a smell
    // — the test would silently tolerate up to 14 unlabeled fields.
    expect(
      unlabeledFields,
      `Settings page has unlabeled form fields:\n  ${unlabeledFields.join('\n  ')}`
    ).toEqual([]);
  });

  test('should have modal roles and descriptions', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Open a modal. The create button is always rendered on the
    // contacts page (contacts/index.tsx:216, exercised by
    // contact-create.spec.ts), so assert it with an auto-waiting expect
    // rather than a zero-wait isVisible() snapshot — the snapshot races
    // React's render and would silently test.skip() this modal-a11y
    // coverage on a slow/CI run.
    await expect(contactsPage.createButton).toBeVisible();

    await contactsPage.clickCreateContact();

    // Verify modal has proper ARIA attributes
    const dialog = mainWindow.locator('[role="dialog"]').first();
    await expect(dialog).toBeVisible();

    // Dialog should have a role of "dialog"
    await expect(dialog).toHaveAttribute('role', 'dialog');

    // Dialog should have an accessible name (aria-label or aria-labelledby)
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

    expect(dialogAttributes).not.toBeNull();

    // Dialog should have an accessible name via aria-label or aria-labelledby
    const hasAccessibleName =
      dialogAttributes!.hasAriaLabel ||
      dialogAttributes!.hasAriaLabelledBy ||
      dialogAttributes!.hasTitle;
    expect(hasAccessibleName).toBe(true);

    // Clean up
    await mainWindow.keyboard.press('Escape');
  });

  test('should have proper heading hierarchy', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Check heading hierarchy: h1 > h2 > h3 (no skipping levels)
    const headingIssues = await mainWindow.evaluate(() => {
      const headings = Array.from(
        document.querySelectorAll('h1, h2, h3, h4, h5, h6')
      );
      const issues: string[] = [];
      let lastLevel = 0;

      for (const heading of headings) {
        // Only check visible headings
        if ((heading as HTMLElement).offsetParent === null) continue;

        const level = parseInt(heading.tagName.charAt(1), 10);
        const text = heading.textContent?.trim().substring(0, 40) ?? '';

        // First heading should ideally be h1
        if (lastLevel === 0 && level > 2) {
          issues.push(
            `First visible heading is <h${level}> ("${text}") — expected h1 or h2`
          );
        }

        // Heading level should not skip more than one level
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

    // Soft check: heading hierarchy issues are warnings, not hard failures
    // unless there are many issues
    expect(headingIssues.length).toBeLessThan(5);
  });

  test('should have alt text on images', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Check all visible images for alt text
    const imagesWithoutAlt = await mainWindow.evaluate(() => {
      const images = Array.from(document.querySelectorAll('img'));
      const violations: string[] = [];

      for (const img of images) {
        // Skip invisible images
        if ((img as HTMLElement).offsetParent === null) continue;

        const alt = img.getAttribute('alt');
        const role = img.getAttribute('role');

        // Decorative images should have alt="" or role="presentation"
        // Informative images should have descriptive alt text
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

    // All images should have alt text (or role="presentation" for decorative)
    expect(imagesWithoutAlt.length).toBe(0);
  });
});
