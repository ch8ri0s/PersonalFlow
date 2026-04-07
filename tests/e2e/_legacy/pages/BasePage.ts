/**
 * Base Page Object Model
 * Common functionality for all pages in PersonalFlow
 */
import { Page, Locator, expect } from '@playwright/test';

export abstract class BasePage {
  protected readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  /**
   * Wait for the page to be fully loaded
   */
  async waitForLoad(timeout: number = 5000): Promise<void> {
    await this.page.waitForLoadState('domcontentloaded');
    await this.page.waitForTimeout(500);
  }

  /**
   * Take a screenshot
   */
  async screenshot(name: string): Promise<void> {
    await this.page.screenshot({
      path: `tests/e2e/screenshots/${name}.png`,
      fullPage: true,
    });
  }

  /**
   * Wait for an element to be visible
   */
  async waitForElement(
    selector: string,
    timeout: number = 5000
  ): Promise<void> {
    await this.page.locator(selector).waitFor({ state: 'visible', timeout });
  }

  /**
   * Click an element with retry logic
   */
  async clickElement(selector: string, timeout: number = 5000): Promise<void> {
    const element = this.page.locator(selector).first();
    await element.waitFor({ state: 'visible', timeout });
    await element.click();
  }

  /**
   * Fill a form field
   */
  async fillField(selector: string, value: string): Promise<void> {
    const element = this.page.locator(selector).first();
    await element.waitFor({ state: 'visible', timeout: 5000 });
    await element.clear();
    await element.fill(value);
  }

  /**
   * Get text content from an element
   */
  async getText(selector: string): Promise<string> {
    const element = this.page.locator(selector).first();
    await element.waitFor({ state: 'visible', timeout: 5000 });
    return (await element.textContent()) || '';
  }

  /**
   * Check if element is visible
   */
  async isVisible(selector: string, timeout: number = 5000): Promise<boolean> {
    try {
      await this.page
        .locator(selector)
        .first()
        .waitFor({ state: 'visible', timeout });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Wait for a toast/notification message
   */
  async waitForToast(
    expectedText?: string,
    timeout: number = 5000
  ): Promise<void> {
    const toastSelector = '[role="status"], .toast, [data-testid="toast"]';
    await this.page
      .locator(toastSelector)
      .waitFor({ state: 'visible', timeout });

    if (expectedText) {
      await expect(this.page.locator(toastSelector)).toContainText(
        expectedText
      );
    }
  }

  /**
   * Dismiss toast/notification
   */
  async dismissToast(): Promise<void> {
    const closeButton = this.page.locator(
      '[role="status"] button, .toast button[aria-label="Close"]'
    );
    if (await closeButton.isVisible()) {
      await closeButton.click();
    }
  }
}
