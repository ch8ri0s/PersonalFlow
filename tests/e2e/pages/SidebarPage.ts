/**
 * Sidebar Page Object
 * Handles sidebar navigation, expansion/collapse, and route verification.
 */
import { Page, Locator, expect } from '@playwright/test';

export class SidebarPage {
  constructor(private readonly page: Page) {}

  /** The expanded sidebar container. */
  get expanded(): Locator {
    return this.page.locator('[data-testid="sidebar-expanded"]');
  }

  /** The collapsed sidebar container. */
  get collapsed(): Locator {
    return this.page.locator('[data-testid="sidebar-collapsed"]');
  }

  /** The toggle button. */
  get toggleButton(): Locator {
    return this.page.locator('[data-testid="sidebar-toggle-btn"]');
  }

  /** Check if sidebar is currently expanded. */
  async isExpanded(): Promise<boolean> {
    return this.expanded.isVisible();
  }

  /** Toggle sidebar state. */
  async toggle(): Promise<void> {
    await this.toggleButton.click();
    await this.page.waitForTimeout(300); // animation
  }

  /** Navigate to a route via sidebar link. */
  async navigateTo(route: string): Promise<void> {
    const isExp = await this.isExpanded();
    // Nav link testids live under the `-content` child of the
    // top-level sidebar container — see Sidebar/index.tsx.
    const prefix = isExp
      ? 'sidebar-expanded-content'
      : 'sidebar-collapsed-content';
    const link = this.page.locator(
      `[data-testid="${prefix}-nav-link-${route}"]`
    );
    await link.click();
    // See BasePage.clickNavLink — glob `**/#/...` can't match hash URLs.
    await this.page.waitForURL(new RegExp(`#/${route}(\\b|$)`), {
      timeout: 5000,
    });
  }

  /** Get nav link locator for a route. */
  getNavLink(route: string): Locator {
    return this.page
      .locator(
        `[data-testid="sidebar-expanded-content-nav-link-${route}"], [data-testid="sidebar-collapsed-content-nav-link-${route}"]`
      )
      .first();
  }

  /** Assert sidebar is visible (either expanded or collapsed). */
  async assertVisible(): Promise<void> {
    const sidebar = this.page
      .locator(
        '[data-testid="sidebar-expanded"], [data-testid="sidebar-collapsed"]'
      )
      .first();
    await expect(sidebar).toBeVisible();
  }
}
