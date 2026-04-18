/**
 * Extracts compact page state for the AI agent.
 * Focuses on interactive elements, data-testid elements, and headings.
 */
import { Page } from '@playwright/test';
import type { PageState, InteractiveElement } from './types';

/**
 * Extract the current page state for the AI to reason about.
 */
export async function extractPageState(page: Page): Promise<PageState> {
  const url = page.url();
  const hash = new URL(url).hash;
  const route = hash.replace(/^#\/?/, '').split('/')[0] || 'dashboard';
  const title = await page.title();

  const { elements, headings, hasModal, modalTitle, visibleText } =
    await page.evaluate(() => {
      const elements: Array<{
        role: string;
        testId?: string;
        label?: string;
        text?: string;
        type?: string;
        value?: string;
        disabled?: boolean;
        expanded?: boolean;
        selected?: boolean;
        selector: string;
      }> = [];

      // Collect interactive elements
      const interactive = document.querySelectorAll(
        'button, a, input, select, textarea, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [data-testid]'
      );

      for (const el of interactive) {
        const htmlEl = el as HTMLElement;
        if (!htmlEl.offsetParent && htmlEl.style.display !== 'contents')
          continue; // not visible

        const testId = htmlEl.getAttribute('data-testid');
        const role =
          htmlEl.getAttribute('role') ?? htmlEl.tagName.toLowerCase();
        const label =
          htmlEl.getAttribute('aria-label') ??
          htmlEl.getAttribute('title') ??
          undefined;
        const text = htmlEl.textContent?.trim().slice(0, 80) || undefined;
        const type = (htmlEl as HTMLInputElement).type || undefined;
        const value = (htmlEl as HTMLInputElement).value || undefined;
        const disabled =
          htmlEl.hasAttribute('disabled') ||
          htmlEl.getAttribute('aria-disabled') === 'true';
        const expanded =
          htmlEl.getAttribute('aria-expanded') === 'true'
            ? true
            : htmlEl.getAttribute('aria-expanded') === 'false'
              ? false
              : undefined;
        const selected =
          htmlEl.getAttribute('aria-selected') === 'true' ? true : undefined;

        // Build a selector
        let selector: string;
        if (testId) {
          selector = `[data-testid="${testId}"]`;
        } else if (htmlEl.id) {
          selector = `#${htmlEl.id}`;
        } else if (label) {
          selector = `${role}[aria-label="${label}"]`;
        } else {
          selector = `${htmlEl.tagName.toLowerCase()}:has-text("${(text ?? '').slice(0, 30)}")`;
        }

        elements.push({
          role,
          testId: testId ?? undefined,
          label,
          text,
          type,
          value,
          disabled: disabled || undefined,
          expanded,
          selected,
          selector,
        });
      }

      // Collect headings
      const headingEls = document.querySelectorAll('h1, h2, h3');
      const headings = Array.from(headingEls)
        .map((h) => h.textContent?.trim() ?? '')
        .filter(Boolean)
        .slice(0, 10);

      // Check for modals
      const dialogs = document.querySelectorAll('[role="dialog"]');
      const hasModal = dialogs.length > 0;
      let modalTitle: string | undefined;
      if (hasModal) {
        const titleEl = dialogs[0].querySelector('h2, h3, [role="heading"]');
        modalTitle = titleEl?.textContent?.trim();
      }

      // Visible text summary (first 500 chars)
      const bodyText = document.body.innerText.slice(0, 500);

      return {
        elements: elements.slice(0, 100), // cap at 100 elements
        headings,
        hasModal,
        modalTitle,
        visibleText: bodyText,
      };
    });

  return {
    url,
    route,
    title,
    interactiveElements: elements,
    headings,
    hasModal,
    modalTitle,
    visibleText,
  };
}
