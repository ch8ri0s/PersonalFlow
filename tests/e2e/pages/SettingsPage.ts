/**
 * Settings Page Object
 * Handles settings with tab-based navigation.
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export type SettingsTab =
  | 'general'
  | 'profile'
  | 'privacy'
  | 'integrations'
  | 'ai'
  | 'aiProviders';

export class SettingsPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  /** Navigate to settings page. */
  async navigate(): Promise<void> {
    await this.clickNavLink('settings');
    await this.waitForLoaded('settings-page');
  }

  /** The settings page container. */
  get container(): Locator {
    return this.page.locator('[data-testid="settings-page"]');
  }

  /** Get a tab button by name. */
  getTab(tab: SettingsTab): Locator {
    return this.page.locator(`[data-testid="page-settings-tab-${tab}"]`);
  }

  /** Get a tab panel by name. */
  getPanel(tab: SettingsTab): Locator {
    return this.page.locator(`[data-testid="page-settings-${tab}-panel"]`);
  }

  /** Click a settings tab. */
  async clickTab(tab: SettingsTab): Promise<void> {
    await this.getTab(tab).click();
    await expect(this.getPanel(tab)).toBeVisible({ timeout: 3000 });
  }

  /** Assert the settings page loaded. */
  async assertLoaded(): Promise<void> {
    await expect(this.container).toBeVisible();
  }

  /** Assert a specific tab is active (panel visible). */
  async assertTabActive(tab: SettingsTab): Promise<void> {
    await expect(this.getPanel(tab)).toBeVisible();
  }
}
