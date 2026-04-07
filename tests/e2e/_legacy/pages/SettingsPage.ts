/**
 * Settings Page Object Model
 * Handles all settings-related interactions
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export type SettingsTab =
  | 'general'
  | 'privacy'
  | 'integrations'
  | 'ai'
  | 'advanced';

export class SettingsPage extends BasePage {
  // Tab locators
  readonly generalTab: Locator;
  readonly privacyTab: Locator;
  readonly integrationsTab: Locator;
  readonly aiTab: Locator;
  readonly advancedTab: Locator;

  constructor(page: Page) {
    super(page);

    // Initialize tab locators
    this.generalTab = page
      .locator(
        '[data-testid="settings-tab-general"], button:has-text("General")'
      )
      .first();
    this.privacyTab = page
      .locator(
        '[data-testid="settings-tab-privacy"], button:has-text("Privacy")'
      )
      .first();
    this.integrationsTab = page
      .locator(
        '[data-testid="settings-tab-integrations"], button:has-text("Integrations")'
      )
      .first();
    this.aiTab = page
      .locator('[data-testid="settings-tab-ai"], button:has-text("AI")')
      .first();
    this.advancedTab = page
      .locator(
        '[data-testid="settings-tab-advanced"], button:has-text("Advanced")'
      )
      .first();
  }

  /**
   * Navigate to specific settings tab
   */
  async navigateToTab(tab: SettingsTab): Promise<void> {
    const tabMap: Record<SettingsTab, Locator> = {
      general: this.generalTab,
      privacy: this.privacyTab,
      integrations: this.integrationsTab,
      ai: this.aiTab,
      advanced: this.advancedTab,
    };

    const tabLocator = tabMap[tab];
    if (await tabLocator.isVisible({ timeout: 2000 }).catch(() => false)) {
      await tabLocator.click();
      await this.page.waitForTimeout(500);
    }
  }

  /**
   * Update theme setting
   */
  async updateTheme(theme: 'light' | 'dark' | 'system'): Promise<void> {
    await this.navigateToTab('general');

    const themeSelect = this.page
      .locator('select[name="theme"], [data-testid="theme-select"]')
      .first();
    if (await themeSelect.isVisible({ timeout: 2000 }).catch(() => false)) {
      await themeSelect.selectOption(theme);
      await this.page.waitForTimeout(500);
    }
  }

  /**
   * Update language setting
   */
  async updateLanguage(language: string): Promise<void> {
    await this.navigateToTab('general');

    const languageSelect = this.page
      .locator('select[name="language"], [data-testid="language-select"]')
      .first();
    if (await languageSelect.isVisible({ timeout: 2000 }).catch(() => false)) {
      await languageSelect.selectOption(language);
      await this.page.waitForTimeout(500);
    }
  }

  /**
   * Toggle privacy setting
   */
  async togglePrivacySetting(
    settingName: string,
    enabled: boolean
  ): Promise<void> {
    await this.navigateToTab('privacy');

    const toggle = this.page
      .locator(
        `[data-testid="privacy-${settingName}"], input[name="${settingName}"]`
      )
      .first();

    if (await toggle.isVisible({ timeout: 2000 }).catch(() => false)) {
      const isChecked = await toggle.isChecked();
      if (isChecked !== enabled) {
        await toggle.click();
        await this.page.waitForTimeout(300);
      }
    }
  }

  /**
   * Delete all data (dangerous operation)
   */
  async deleteAllData(confirmText: string = 'DELETE'): Promise<void> {
    await this.navigateToTab('privacy');

    const deleteButton = this.page
      .locator('button:has-text("Delete All Data")')
      .first();
    if (await deleteButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await deleteButton.click();

      // Wait for confirmation dialog
      const confirmDialog = this.page.locator('[role="dialog"]').last();
      await expect(confirmDialog).toBeVisible({ timeout: 3000 });

      // Type confirmation text
      const confirmInput = this.page
        .locator('input[placeholder*="DELETE" i]')
        .first();
      await confirmInput.fill(confirmText);

      // Click final confirm button
      const confirmButton = this.page
        .locator('button:has-text("Delete All")')
        .last();
      await confirmButton.click();

      await expect(confirmDialog).not.toBeVisible({ timeout: 5000 });
    }
  }

  /**
   * Configure integration (LinkedIn, Gmail, PostHog, etc.)
   */
  async configureIntegration(
    integration: 'linkedin' | 'gmail' | 'posthog' | 'opik',
    action: 'connect' | 'disconnect'
  ): Promise<void> {
    await this.navigateToTab('integrations');

    const integrationSection = this.page
      .locator(`[data-testid="integration-${integration}"]`)
      .first();

    if (
      await integrationSection.isVisible({ timeout: 2000 }).catch(() => false)
    ) {
      const actionButton = integrationSection
        .locator(
          `button:has-text("${action === 'connect' ? 'Connect' : 'Disconnect'}")`
        )
        .first();

      if (await actionButton.isVisible()) {
        await actionButton.click();

        if (action === 'disconnect') {
          // Handle disconnect confirmation
          const confirmDialog = this.page.locator('[role="dialog"]').last();
          if (
            await confirmDialog.isVisible({ timeout: 2000 }).catch(() => false)
          ) {
            await this.page
              .locator('button:has-text("Disconnect")')
              .last()
              .click();
          }
        }
      }
    }
  }

  /**
   * Update AI prompt template
   */
  async updateAIPrompt(promptName: string, promptText: string): Promise<void> {
    await this.navigateToTab('ai');

    const promptSelect = this.page
      .locator(`select[data-testid="prompt-select"], select[name="prompt"]`)
      .first();
    if (await promptSelect.isVisible({ timeout: 2000 }).catch(() => false)) {
      await promptSelect.selectOption({ label: promptName });
      await this.page.waitForTimeout(300);
    }

    const promptTextarea = this.page
      .locator(
        'textarea[data-testid="prompt-text"], textarea[name="promptText"]'
      )
      .first();
    if (await promptTextarea.isVisible({ timeout: 2000 }).catch(() => false)) {
      await promptTextarea.clear();
      await promptTextarea.fill(promptText);

      const saveButton = this.page.locator('button:has-text("Save")').first();
      await saveButton.click();
      await this.page.waitForTimeout(500);
    }
  }

  /**
   * Verify setting value
   */
  async verifySettingValue(
    settingName: string,
    expectedValue: string
  ): Promise<void> {
    const settingElement = this.page
      .locator(
        `[data-testid="setting-${settingName}"], [name="${settingName}"]`
      )
      .first();
    await expect(settingElement).toHaveValue(expectedValue);
  }

  /**
   * Verify integration status
   */
  async verifyIntegrationStatus(
    integration: string,
    connected: boolean
  ): Promise<void> {
    await this.navigateToTab('integrations');

    const integrationSection = this.page
      .locator(`[data-testid="integration-${integration}"]`)
      .first();
    const statusText = connected ? 'Connected' : 'Disconnected';

    await expect(
      integrationSection.locator(`text=${statusText}`)
    ).toBeVisible();
  }

  /**
   * Save settings (if there's a global save button)
   */
  async saveSettings(): Promise<void> {
    const saveButton = this.page
      .locator(
        'button:has-text("Save Settings"), button:has-text("Save Changes")'
      )
      .first();
    if (await saveButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await saveButton.click();
      await this.waitForToast('Settings saved');
    }
  }
}
