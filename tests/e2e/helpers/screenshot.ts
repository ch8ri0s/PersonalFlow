// tests/e2e/helpers/screenshot.ts

import { Page } from '@playwright/test';
import * as path from 'path';
import * as fs from 'fs';

const REPORTS_DIR = path.join(process.cwd(), 'tests/e2e-reports');
const SCREENSHOTS_DIR = path.join(REPORTS_DIR, 'screenshots');
const SNAPSHOTS_DIR = path.join(REPORTS_DIR, 'snapshots');

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/**
 * Take a named screenshot and save to the reports directory.
 * Returns the relative path from the reports dir.
 */
export async function takeScreenshot(
  page: Page,
  name: string
): Promise<string> {
  ensureDir(SCREENSHOTS_DIR);
  const filename = `${name}.png`;
  const filepath = path.join(SCREENSHOTS_DIR, filename);
  await page.screenshot({ path: filepath, fullPage: true });
  return `screenshots/${filename}`;
}

/**
 * Save a DOM snapshot (full HTML) for a defect.
 * Returns the relative path from the reports dir.
 */
export async function saveDomSnapshot(
  page: Page,
  name: string
): Promise<string> {
  ensureDir(SNAPSHOTS_DIR);
  const filename = `${name}.html`;
  const filepath = path.join(SNAPSHOTS_DIR, filename);
  const html = await page.content();
  fs.writeFileSync(filepath, html, 'utf-8');
  return `snapshots/${filename}`;
}

/**
 * Take a screenshot only if the page URL/state has changed
 * since the last call. Uses URL comparison.
 */
export class StateChangeScreenshotter {
  private lastUrl = '';
  private lastModalCount = 0;
  private counter = 0;

  constructor(private readonly page: Page) {}

  async captureIfChanged(prefix: string): Promise<string | null> {
    const currentUrl = this.page.url();
    const modalCount = await this.page
      .locator('[role="dialog"]')
      .count()
      .catch(() => 0);

    if (currentUrl !== this.lastUrl || modalCount !== this.lastModalCount) {
      this.lastUrl = currentUrl;
      this.lastModalCount = modalCount;
      this.counter++;
      return takeScreenshot(
        this.page,
        `${prefix}-${String(this.counter).padStart(3, '0')}`
      );
    }
    return null;
  }
}
