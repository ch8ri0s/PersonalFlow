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

  // --- Integrations tab helpers (IntegrationCard / IntegrationDetailDialog) ---

  /** Disconnected integration card (id: gmail | linkedin | macContacts | calendar). */
  getIntegrationCard(id: string): Locator {
    return this.page.locator(`[data-testid="${id}-integration-card"]`);
  }

  /** Connect button on a disconnected integration card. */
  getConnectButton(id: string): Locator {
    return this.page.locator(`[data-testid="${id}-connect-button"]`);
  }

  /** Connected-state card trigger that opens the detail dialog. */
  getViewDetailsTrigger(id: string): Locator {
    return this.page.locator(`[data-testid="${id}-view-details-trigger"]`);
  }

  /** Open the integration detail dialog for a connected integration. */
  async openIntegrationDetail(id: string): Promise<Locator> {
    await this.getViewDetailsTrigger(id).click();
    const dialog = this.page.locator(
      '[data-testid="integration-detail-dialog"]'
    );
    await expect(dialog).toBeVisible({ timeout: 5000 });
    return dialog;
  }
}
