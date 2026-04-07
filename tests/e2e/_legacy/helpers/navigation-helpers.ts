/**
 * Navigation Helpers - Routing-Agnostic Navigation Utilities
 *
 * These helpers work with both HashRouter and BrowserRouter,
 * making tests resilient to routing strategy changes.
 *
 * PersonalFlow uses HashRouter for Electron compatibility.
 * See CLAUDE.md → Development Guides → Routing Architecture
 */

import { Page } from '@playwright/test';

/**
 * Navigation helpers that work regardless of routing strategy (Hash or Browser Router)
 * Uses data-testid attributes which are routing-agnostic
 */
export class NavigationHelpers {
  /**
   * Navigate to a route using sidebar navigation
   * Works with both HashRouter and BrowserRouter
   */
  static async navigateToRoute(
    page: Page,
    route:
      | 'dashboard'
      | 'contacts'
      | 'companies'
      | 'duplicates'
      | 'network'
      | 'settings'
  ): Promise<void> {
    // Use data-testid which is routing-agnostic
    // Note: The actual pattern is "sidebar-expanded-content-nav-link-{route}" or "sidebar-collapsed-content-nav-link-{route}"
    // because the Sidebar component passes "sidebar-expanded-content" as data-testid to ExpandedSidebar
    const expandedSelector = `[data-testid="sidebar-expanded-content-nav-link-${route}"]`;
    const collapsedSelector = `[data-testid="sidebar-collapsed-content-nav-link-${route}"]`;

    // Try expanded first, then collapsed
    const expandedLink = page.locator(expandedSelector);
    const collapsedLink = page.locator(collapsedSelector);

    if (await expandedLink.isVisible({ timeout: 2000 }).catch(() => false)) {
      await expandedLink.click();
    } else if (
      await collapsedLink.isVisible({ timeout: 2000 }).catch(() => false)
    ) {
      await collapsedLink.click();
    } else {
      // Fallback: Try finding link by accessible name if data-testid not found
      const linkByName = page.getByRole('link', {
        name: new RegExp(route, 'i'),
      });
      await linkByName.click();
    }

    // Wait for route to be active (hash or path-based)
    await page.waitForFunction(
      (expectedRoute) => {
        const currentPath =
          window.location.hash.slice(1) || window.location.pathname;
        return currentPath.startsWith(`/${expectedRoute}`);
      },
      route,
      { timeout: 5000 }
    );
  }

  /**
   * Check if currently on a specific route
   * Works with both HashRouter and BrowserRouter
   */
  static async isOnRoute(page: Page, route: string): Promise<boolean> {
    return page.evaluate((expectedRoute) => {
      const currentPath =
        window.location.hash.slice(1) || window.location.pathname;
      return currentPath.startsWith(`/${expectedRoute}`);
    }, route);
  }

  /**
   * Get current route path
   * Works with both HashRouter and BrowserRouter
   */
  static async getCurrentRoute(page: Page): Promise<string> {
    return page.evaluate(() => {
      return window.location.hash.slice(1) || window.location.pathname;
    });
  }

  /**
   * Navigate to Contacts page (most common operation)
   */
  static async navigateToContacts(page: Page): Promise<void> {
    await this.navigateToRoute(page, 'contacts');
  }

  /**
   * Navigate to Dashboard
   */
  static async navigateToDashboard(page: Page): Promise<void> {
    await this.navigateToRoute(page, 'dashboard');
  }

  /**
   * Navigate to Companies page
   */
  static async navigateToCompanies(page: Page): Promise<void> {
    await this.navigateToRoute(page, 'companies');
  }

  /**
   * Navigate to Settings page
   */
  static async navigateToSettings(page: Page): Promise<void> {
    await this.navigateToRoute(page, 'settings');
  }

  /**
   * Navigate to Network page
   */
  static async navigateToNetwork(page: Page): Promise<void> {
    await this.navigateToRoute(page, 'network');
  }

  /**
   * Navigate to Duplicates page
   */
  static async navigateToDuplicates(page: Page): Promise<void> {
    await this.navigateToRoute(page, 'duplicates');
  }

  /**
   * Wait for navigation to complete
   * Waits for the URL to change and DOM to be ready
   */
  static async waitForNavigation(
    page: Page,
    expectedRoute?: string
  ): Promise<void> {
    if (expectedRoute) {
      await page.waitForFunction(
        (route) => {
          const currentPath =
            window.location.hash.slice(1) || window.location.pathname;
          return currentPath.includes(route);
        },
        expectedRoute,
        { timeout: 10000 }
      );
    }

    // Wait for page to be stable
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(500); // Allow React to render
  }
}
