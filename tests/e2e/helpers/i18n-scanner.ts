// tests/e2e/helpers/i18n-scanner.ts

import { Page } from '@playwright/test';

/**
 * Detects raw i18n translation keys visible in the DOM.
 * A raw key looks like "contacts.create.title" or "sidebar.nav.companies"
 * -- 3+ dot-separated lowercase segments that were never translated.
 */

/**
 * Scan all visible text nodes on the current page for raw translation keys.
 * Returns an array of key strings found in the DOM.
 */
export async function scanForRawTranslationKeys(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT
    );
    const violations: string[] = [];
    const pattern = /^[a-z][a-zA-Z]*(\.[a-z_][a-zA-Z_]*){2,}$/;

    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim();
      if (text && pattern.test(text)) {
        violations.push(text);
      }
    }
    return [...new Set(violations)]; // deduplicate
  });
}

/**
 * Assert that no raw translation keys are visible on the page.
 * Call this after navigating to a route or opening a modal.
 */
export async function assertNoRawTranslationKeys(page: Page): Promise<void> {
  const keys = await scanForRawTranslationKeys(page);
  if (keys.length > 0) {
    throw new Error(
      `Found ${keys.length} raw i18n key(s) visible on page:\n  ${keys.join('\n  ')}`
    );
  }
}
