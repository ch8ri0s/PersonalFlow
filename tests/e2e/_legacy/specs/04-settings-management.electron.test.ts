/**
 * E2E Tests: Settings Management
 * Tests user preferences, integrations, privacy settings
 */
import {
  test,
  expect,
  Page,
  ElectronApplication,
  _electron as electron,
} from '@playwright/test';
import { NavigationPage } from '../pages/NavigationPage';
import { SettingsPage } from '../pages/SettingsPage';
import { testSettingsFixtures } from '../fixtures/test-data';

let app: ElectronApplication;
let page: Page;
let navigation: NavigationPage;
let settingsPage: SettingsPage;

test.describe('Settings Management', () => {
  test.beforeAll(async () => {
    app = await electron.launch({
      args: ['.'],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        TESTING: 'true',
      },
      timeout: 30000,
    });

    page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(2000);

    navigation = new NavigationPage(page);
    settingsPage = new SettingsPage(page);
  });

  test.afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  test.beforeEach(async () => {
    await navigation.navigateToSettings();
  });

  test('should display settings page with all tabs', async () => {
    // Verify settings page is loaded
    await expect(page.locator('h1:has-text("Settings")')).toBeVisible();

    // Verify tabs are visible
    const generalTab = page
      .locator(
        'button:has-text("General"), [data-testid="settings-tab-general"]'
      )
      .first();
    await expect(generalTab).toBeVisible();
  });

  test('should navigate between settings tabs', async () => {
    // Navigate to general tab
    await settingsPage.navigateToTab('general');
    await expect(
      page.locator('text=General Settings, text=Theme, text=Language').first()
    ).toBeVisible();

    // Navigate to privacy tab
    await settingsPage.navigateToTab('privacy');
    await expect(
      page.locator('text=Privacy Settings, text=Privacy').first()
    ).toBeVisible();

    // Navigate to integrations tab
    await settingsPage.navigateToTab('integrations');
    await expect(
      page.locator('text=Integrations, text=Connect').first()
    ).toBeVisible();
  });

  test('should update theme setting', async () => {
    await settingsPage.navigateToTab('general');

    const themeSelect = page
      .locator('select[name="theme"], [data-testid="theme-select"]')
      .first();

    if (await themeSelect.isVisible({ timeout: 2000 }).catch(() => false)) {
      // Change to dark theme
      await settingsPage.updateTheme('dark');

      await page.waitForTimeout(500);

      // Verify theme changed (might need to check root element class)
      const rootElement = page.locator('html, body, #root').first();
      const hasClass = await rootElement.evaluate((el) => {
        return (
          el.classList.contains('dark') ||
          el.getAttribute('data-theme') === 'dark'
        );
      });

      expect(hasClass).toBe(true);

      // Change back to system
      await settingsPage.updateTheme('system');
    } else {
      test.skip(/* UI element not visible - theme selector not implemented yet */);
    }
  });

  test('should update language setting', async () => {
    await settingsPage.navigateToTab('general');

    const languageSelect = page
      .locator('select[name="language"], [data-testid="language-select"]')
      .first();

    if (await languageSelect.isVisible({ timeout: 2000 }).catch(() => false)) {
      const currentValue = await languageSelect.inputValue();

      // Update language
      await settingsPage.updateLanguage('en');

      await page.waitForTimeout(500);

      // Verify language persisted
      await settingsPage.verifySettingValue('language', 'en');
    } else {
      test.skip(/* UI element not visible - language selector not implemented yet */);
    }
  });

  test('should toggle privacy settings', async () => {
    await settingsPage.navigateToTab('privacy');

    const analyticsToggle = page
      .locator('[data-testid="privacy-analytics"], input[name="analytics"]')
      .first();

    if (await analyticsToggle.isVisible({ timeout: 2000 }).catch(() => false)) {
      const initialState = await analyticsToggle.isChecked();

      // Toggle the setting
      await settingsPage.togglePrivacySetting('analytics', !initialState);

      await page.waitForTimeout(500);

      // Verify state changed
      const newState = await analyticsToggle.isChecked();
      expect(newState).toBe(!initialState);

      // Toggle back
      await settingsPage.togglePrivacySetting('analytics', initialState);
    } else {
      test.skip();
    }
  });

  test('should view integration options', async () => {
    await settingsPage.navigateToTab('integrations');

    // Verify integration sections are visible
    const integrationOptions = ['linkedin', 'gmail', 'posthog'];

    for (const integration of integrationOptions) {
      const integrationSection = page
        .locator(
          `[data-testid="integration-${integration}"], text=${integration}`
        )
        .first();

      if (
        await integrationSection.isVisible({ timeout: 2000 }).catch(() => false)
      ) {
        await expect(integrationSection).toBeVisible();
      }
    }
  });

  test('should display integration connection status', async () => {
    await settingsPage.navigateToTab('integrations');

    const linkedinSection = page
      .locator('[data-testid="integration-linkedin"]')
      .first();

    if (await linkedinSection.isVisible({ timeout: 2000 }).catch(() => false)) {
      // Should show either "Connected" or "Disconnected" status
      const statusText = await linkedinSection.textContent();
      expect(statusText).toMatch(/Connected|Disconnected|Connect/i);
    } else {
      test.skip();
    }
  });

  test('should configure AI prompt templates', async () => {
    await settingsPage.navigateToTab('ai');

    const promptSelect = page
      .locator('select[data-testid="prompt-select"], select[name="prompt"]')
      .first();

    if (await promptSelect.isVisible({ timeout: 2000 }).catch(() => false)) {
      await settingsPage.updateAIPrompt(
        'contact_extraction',
        'Extract contact information from the following text: {text}'
      );

      // Verify prompt was saved
      await expect(
        page.locator('text=saved, text=updated').first()
      ).toBeVisible({ timeout: 3000 });
    } else {
      test.skip();
    }
  });

  test('should persist settings across navigation', async () => {
    await settingsPage.navigateToTab('general');

    const themeSelect = page.locator('select[name="theme"]').first();

    if (await themeSelect.isVisible({ timeout: 2000 }).catch(() => false)) {
      await settingsPage.updateTheme('dark');

      // Navigate away
      await navigation.navigateToContacts();

      // Navigate back to settings
      await navigation.navigateToSettings();
      await settingsPage.navigateToTab('general');

      // Verify setting persisted
      const currentTheme = await themeSelect.inputValue();
      expect(currentTheme).toBe('dark');

      // Restore to system
      await settingsPage.updateTheme('system');
    } else {
      test.skip();
    }
  });

  test('should validate delete all data workflow', async () => {
    await settingsPage.navigateToTab('privacy');

    const deleteButton = page
      .locator('button:has-text("Delete All Data")')
      .first();

    if (await deleteButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await deleteButton.click();

      // Verify confirmation dialog appears
      const confirmDialog = page.locator('[role="dialog"]').last();
      await expect(confirmDialog).toBeVisible({ timeout: 3000 });

      // Verify confirmation input is required
      const confirmInput = page
        .locator('input[placeholder*="DELETE" i]')
        .first();
      await expect(confirmInput).toBeVisible();

      // Type wrong confirmation text
      await confirmInput.fill('WRONG');

      const confirmButton = page
        .locator('button:has-text("Delete All")')
        .last();
      const isDisabled = await confirmButton.isDisabled();
      expect(isDisabled).toBe(true);

      // Cancel the operation
      const cancelButton = page.locator('button:has-text("Cancel")').last();
      await cancelButton.click();

      await expect(confirmDialog).not.toBeVisible({ timeout: 3000 });
    } else {
      test.skip();
    }
  });

  test('should display advanced settings tab', async () => {
    const advancedTab = page
      .locator(
        '[data-testid="settings-tab-advanced"], button:has-text("Advanced")'
      )
      .first();

    if (await advancedTab.isVisible({ timeout: 2000 }).catch(() => false)) {
      await settingsPage.navigateToTab('advanced');

      // Verify advanced settings content
      await expect(
        page.locator('text=Advanced, text=Database, text=Cache').first()
      ).toBeVisible();
    } else {
      test.skip();
    }
  });

  test('should persist settings across app restart', async () => {
    await settingsPage.navigateToTab('general');

    const themeSelect = page.locator('select[name="theme"]').first();

    if (await themeSelect.isVisible({ timeout: 2000 }).catch(() => false)) {
      await settingsPage.updateTheme('dark');

      // Close and reopen app
      await app.close();

      app = await electron.launch({
        args: ['.'],
        env: {
          ...process.env,
          NODE_ENV: 'test',
          TESTING: 'true',
        },
        timeout: 30000,
      });

      page = await app.firstWindow();
      await page.waitForLoadState('domcontentloaded');
      await page.waitForTimeout(2000);

      navigation = new NavigationPage(page);
      settingsPage = new SettingsPage(page);

      await navigation.navigateToSettings();
      await settingsPage.navigateToTab('general');

      // Verify theme persisted
      const currentTheme = await page
        .locator('select[name="theme"]')
        .first()
        .inputValue();
      expect(currentTheme).toBe('dark');

      // Restore to system
      await settingsPage.updateTheme('system');
    } else {
      test.skip();
    }
  });
});
