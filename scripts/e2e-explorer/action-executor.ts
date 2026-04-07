/**
 * Executes agent actions against the Playwright Page.
 */
import { Page } from '@playwright/test';
import type { AgentAction } from './types';

/**
 * Execute a single agent action on the page.
 * Returns a description of what happened.
 */
export async function executeAction(
  page: Page,
  action: AgentAction
): Promise<string> {
  const timeout = 5000;

  switch (action.type) {
    case 'click': {
      if (!action.selector) throw new Error('click requires a selector');
      const el = page.locator(action.selector).first();
      await el.waitFor({ state: 'visible', timeout });
      await el.click();
      await page.waitForTimeout(500);
      return `Clicked: ${action.selector}`;
    }

    case 'fill': {
      if (!action.selector) throw new Error('fill requires a selector');
      if (action.value === undefined) throw new Error('fill requires a value');
      const el = page.locator(action.selector).first();
      await el.waitFor({ state: 'visible', timeout });
      await el.clear();
      await el.fill(action.value);
      return `Filled "${action.selector}" with "${action.value}"`;
    }

    case 'navigate': {
      if (!action.route) throw new Error('navigate requires a route');
      // Use sidebar navigation
      const link = page
        .locator(
          `[data-testid="sidebar-expanded-nav-link-${action.route}"], [data-testid="sidebar-collapsed-nav-link-${action.route}"]`
        )
        .first();
      await link.click();
      await page.waitForURL(`**/#/${action.route}**`, { timeout: 5000 });
      await page.waitForTimeout(500);
      return `Navigated to: ${action.route}`;
    }

    case 'keyboard': {
      if (!action.key) throw new Error('keyboard requires a key');
      await page.keyboard.press(action.key);
      await page.waitForTimeout(300);
      return `Pressed key: ${action.key}`;
    }

    case 'scroll': {
      const direction = action.direction ?? 'down';
      const delta = direction === 'down' ? 300 : -300;
      await page.mouse.wheel(0, delta);
      await page.waitForTimeout(300);
      return `Scrolled ${direction}`;
    }

    case 'assert': {
      return `Assertion noted: ${action.assertion ?? 'none'}`;
    }

    case 'screenshot': {
      return 'Screenshot requested';
    }

    case 'done': {
      return 'Agent signaled done';
    }

    default:
      throw new Error(`Unknown action type: ${action.type}`);
  }
}
