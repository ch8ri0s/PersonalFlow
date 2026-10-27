/**
 * Sidebar Page Object
 * Handles sidebar navigation, pin/rail state, and route verification.
 *
 * Story 87.2 (AR18, UX-DR201/202): the sidebar root is always
 * `data-testid="sidebar"` and its state lives only in `data-state`
 * (`rail` | `pinned`; 87.6 adds `hover-expanded`). Nav links are
 * `sidebar-nav-link-<route>` in every state. Never target a state-specific
 * id — `tests/unit/architecture/e2e-legacy-sidebar-id-guard.test.ts` fails on
 * the old ones.
 *
 * The e2e window is 1200px, which resolves to `rail` with nothing stored:
 * anything that needs labels calls `pin()` first.
 */
import { Page, Locator, expect } from '@playwright/test';

/** The sidebar root's `data-state` values (87.6 adds `hover-expanded`). */
export type SidebarState = 'rail' | 'pinned';

/** The sidebar root, in Classic and Graph mode alike. */
export const SIDEBAR_ROOT = '[data-testid="sidebar"]';

/** Selector for the stable nav link of a route (first path segment). */
export const navLinkSelector = (route: string): string =>
  `[data-testid="sidebar-nav-link-${route}"]`;

export class SidebarPage {
  constructor(private readonly page: Page) {}

  /** The sidebar root element, whatever its state. */
  get root(): Locator {
    return this.page.locator(SIDEBAR_ROOT).first();
  }

  /** The sidebar root while it shows labels (pinned). */
  get expanded(): Locator {
    return this.page.locator(`${SIDEBAR_ROOT}[data-state="pinned"]`);
  }

  /** The sidebar root while it is the icon rail. */
  get collapsed(): Locator {
    return this.page.locator(`${SIDEBAR_ROOT}[data-state="rail"]`);
  }

  /** The toggle button. */
  get toggleButton(): Locator {
    return this.page.locator('[data-testid="sidebar-toggle-btn"]');
  }

  /**
   * Resolve a legacy (pre-87.2) test id to the element that now carries the
   * new id. Legacy ids survive one release as a hidden inert first child, so
   * the element a legacy lookup means is that child's parent.
   */
  legacy(testId: string): Locator {
    return this.page.locator(`[data-testid="${testId}"]`).first().locator('..');
  }

  /** The root's current `data-state`. */
  async state(): Promise<SidebarState> {
    await this.root.waitFor();
    const state = await this.root.getAttribute('data-state');
    if (state === null) {
      throw new Error('Sidebar root has no data-state attribute');
    }
    return state as SidebarState;
  }

  /** Check if the sidebar is currently pinned (labels visible). */
  async isExpanded(): Promise<boolean> {
    return (await this.state()) === 'pinned';
  }

  /** Toggle sidebar state and wait for `data-state` to change. */
  async toggle(): Promise<void> {
    const before = await this.state();
    await this.toggleButton.click();
    await expect(this.root).not.toHaveAttribute('data-state', before);
  }

  /** Pin the sidebar (labels visible); no-op when already pinned. */
  async pin(): Promise<void> {
    if ((await this.state()) !== 'pinned') {
      await this.toggleButton.click();
    }
    await expect(this.root).toHaveAttribute('data-state', 'pinned');
  }

  /** Return the sidebar to the rail; no-op when already on the rail. */
  async unpin(): Promise<void> {
    if ((await this.state()) === 'pinned') {
      await this.toggleButton.click();
    }
    await expect(this.root).toHaveAttribute('data-state', 'rail');
  }

  /** Navigate to a route via sidebar link. */
  async navigateTo(route: string): Promise<void> {
    await this.getNavLink(route).click();
    // See BasePage.clickNavLink — glob `**/#/...` can't match hash URLs.
    await this.page.waitForURL(new RegExp(`#/${route}(\\b|$)`), {
      timeout: 5000,
    });
  }

  /** Get nav link locator for a route — the same id in every state. */
  getNavLink(route: string): Locator {
    return this.page.locator(navLinkSelector(route)).first();
  }

  /** Assert the sidebar root is visible (in any state). */
  async assertVisible(): Promise<void> {
    await expect(this.root).toBeVisible();
  }
}
