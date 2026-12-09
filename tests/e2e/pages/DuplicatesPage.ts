/**
 * Duplicates Page Object
 * Handles the duplicate detection and merge history views.
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

export class DuplicatesPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }

  /** Navigate to duplicates page. */
  async navigate(): Promise<void> {
    await this.clickNavLink('duplicates');
    await this.waitForLoaded('duplicates-page-container');
  }

  /** The page container. */
  get container(): Locator {
    return this.page.locator('[data-testid="duplicates-page-container"]');
  }

  /** The duplicates tab. */
  get duplicatesTab(): Locator {
    return this.page.locator('[data-testid="duplicates-tab"]');
  }

  /** The merge history tab. */
  get historyTab(): Locator {
    return this.page.locator('[data-testid="history-tab"]');
  }

  /** Duplicates tab content. */
  get duplicatesContent(): Locator {
    return this.page.locator('[data-testid="duplicates-tab-content"]');
  }

  /** History tab content. */
  get historyContent(): Locator {
    return this.page.locator('[data-testid="history-tab-content"]');
  }

  /** Click the duplicates tab. */
  async clickDuplicatesTab(): Promise<void> {
    await this.duplicatesTab.click();
    await expect(this.duplicatesContent).toBeVisible({ timeout: 3000 });
  }

  /** Click the history tab. */
  async clickHistoryTab(): Promise<void> {
    await this.historyTab.click();
    await expect(this.historyContent).toBeVisible({ timeout: 3000 });
  }

  /** Assert the page loaded. */
  async assertLoaded(): Promise<void> {
    await expect(this.container).toBeVisible();
  }

  // ── Duplicate list ──────────────────────────────────────────────

  /**
   * One group's card. Exact testid — `[data-testid^="duplicate-card-"]`
   * also matches the card's child testids (`duplicate-card-title`, …).
   */
  groupCard(groupId: string): Locator {
    return this.page.locator(`[data-testid="duplicate-card-${groupId}"]`);
  }

  /**
   * A card's status badge. The list's status filter defaults to "all", so a
   * resolved group stays listed — its badge is what changes.
   */
  groupStatusBadge(
    groupId: string,
    status: 'pending' | 'reviewed' | 'merged' | 'dismissed'
  ): Locator {
    return this.groupCard(groupId).locator(
      `[data-testid="status-badge-${status}"]`
    );
  }

  /** Every group card in the list (group ids start with `dup_`). */
  get groupCards(): Locator {
    return this.page.locator('[data-testid^="duplicate-card-dup_"]');
  }

  /** "No duplicates" empty state of the list. */
  get emptyState(): Locator {
    return this.page.locator('[data-testid="duplicates-list-empty-state"]');
  }

  /** Click a group's card and wait for its review screen. */
  async openGroup(groupId: string): Promise<void> {
    await this.groupCard(groupId).click();
    await expect(
      this.page
        .locator(
          '[data-testid="duplicates-comparison-container"], [data-testid="nway-merge-view"]'
        )
        .first()
    ).toBeVisible();
  }

  // ── Two-record review (Review Match panel + side-by-side view) ──

  /** "Confirm & Merge" in the Review Match panel. */
  get reviewPanelConfirmButton(): Locator {
    return this.page.locator('[data-testid="merge-review-confirm-button"]');
  }

  /** The side-by-side card of record A (the survivor) or B (merged away). */
  comparisonEntityId(side: 'a' | 'b'): Locator {
    return this.page.locator(
      `[data-testid="duplicates-comparison-entity-${side}-id"]`
    );
  }

  /** Conflict marker on a field row of the side-by-side table. */
  diffIndicator(field: string): Locator {
    return this.page.locator(
      `[data-testid="duplicates-diff-indicator-${field}"]`
    );
  }

  /** The selectable value cell of a field on one side (role=radio). */
  fieldChoice(field: string, side: 'left' | 'right'): Locator {
    return this.page.locator(
      `[data-testid="duplicates-field-select-${field}-${side}"]`
    );
  }

  /** "Not a Duplicate" in the side-by-side view. */
  get notDuplicateButton(): Locator {
    return this.page.locator(
      '[data-testid="duplicates-comparison-dismiss-button"]'
    );
  }

  /** "Review & Merge" in the side-by-side view (opens the preview). */
  get reviewAndMergeButton(): Locator {
    return this.page.locator(
      '[data-testid="duplicates-comparison-merge-button"]'
    );
  }

  get mergePreview(): Locator {
    return this.page.locator('[data-testid="merge-preview-panel"]');
  }

  mergePreviewField(field: string): Locator {
    return this.page.locator(`[data-testid="merge-preview-field-${field}"]`);
  }

  get mergePreviewCancelButton(): Locator {
    return this.page.locator('[data-testid="merge-preview-cancel-button"]');
  }

  /** "Back" from the side-by-side review to the list. */
  get comparisonBackButton(): Locator {
    return this.page.locator(
      '[data-testid="duplicates-comparison-back-button"]'
    );
  }

  get mergePreviewConfirmButton(): Locator {
    return this.page.locator('[data-testid="merge-preview-confirm-button"]');
  }

  // ── Merge history / undo ────────────────────────────────────────

  /** Every merge row of the history list. */
  get historyItems(): Locator {
    return this.page.locator('[data-testid^="merge-history-item-"]');
  }

  historyUndoButton(mergeId: string): Locator {
    return this.page.locator(
      `[data-testid="merge-history-undo-button-${mergeId}"]`
    );
  }

  historyUndoneBadge(mergeId: string): Locator {
    return this.page.locator(
      `[data-testid="merge-history-undone-badge-${mergeId}"]`
    );
  }

  get undoDialog(): Locator {
    return this.page.locator('[data-testid="undo-confirmation-dialog"]');
  }

  get undoDialogConfirmButton(): Locator {
    return this.page.locator('[data-testid="undo-dialog-confirm-button"]');
  }

  /** The merge id of the single (newest) history row. */
  async firstHistoryMergeId(): Promise<string> {
    const testId = await this.historyItems.first().getAttribute('data-testid');
    return (testId ?? '').replace('merge-history-item-', '');
  }
}
