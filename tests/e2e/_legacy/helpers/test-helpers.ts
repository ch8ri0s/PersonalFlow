/**
 * Test Helper Functions for Playwright E2E Tests
 *
 * This file contains reusable helper functions for common testing patterns
 * across the PersonalFlow CRM application.
 *
 * @see /docs/04-specification/patterns/testing-conventions.md
 */

import { Page, expect } from '@playwright/test';

/**
 * Contact Management Test Helpers
 *
 * Helpers for creating, editing, deleting, and searching contacts
 */
export class ContactTestHelpers {
  /**
   * Create a new contact via the UI
   */
  static async createContact(
    page: Page,
    contact: {
      firstName: string;
      lastName: string;
      email?: string;
      phone?: string;
      company?: string;
      bio?: string;
    }
  ) {
    await page.getByTestId('contacts-table-add-button').click();
    await expect(
      page.getByTestId('modal-contact-create-container')
    ).toBeVisible();

    await page
      .getByTestId('modal-contact-create-firstname-input')
      .fill(contact.firstName);
    await page
      .getByTestId('modal-contact-create-lastname-input')
      .fill(contact.lastName);

    if (contact.email) {
      await page
        .getByTestId('modal-contact-create-email-input')
        .fill(contact.email);
    }

    if (contact.phone) {
      await page
        .getByTestId('modal-contact-create-phone-input')
        .fill(contact.phone);
    }

    if (contact.company) {
      await page
        .getByTestId('modal-contact-create-company-input')
        .fill(contact.company);
    }

    if (contact.bio) {
      await page
        .getByTestId('modal-contact-create-bio-input')
        .fill(contact.bio);
    }

    await page.getByTestId('modal-contact-create-submit-button').click();
    await expect(page.getByText('Contact created successfully')).toBeVisible();
  }

  /**
   * Edit an existing contact
   */
  static async editContact(
    page: Page,
    index: number,
    updates: {
      firstName?: string;
      lastName?: string;
      email?: string;
    }
  ) {
    await page
      .getByTestId(`contacts-table-row-${index}`)
      .getByTestId('contacts-table-actions-menu')
      .click();
    await page.getByTestId('contacts-table-edit-button').click();

    await expect(
      page.getByTestId('modal-contact-detail-container')
    ).toBeVisible();

    if (updates.firstName) {
      await page.getByTestId('modal-contact-detail-firstname-input').clear();
      await page
        .getByTestId('modal-contact-detail-firstname-input')
        .fill(updates.firstName);
    }

    if (updates.lastName) {
      await page.getByTestId('modal-contact-detail-lastname-input').clear();
      await page
        .getByTestId('modal-contact-detail-lastname-input')
        .fill(updates.lastName);
    }

    if (updates.email) {
      await page.getByTestId('modal-contact-detail-email-input').clear();
      await page
        .getByTestId('modal-contact-detail-email-input')
        .fill(updates.email);
    }

    await page.getByTestId('modal-contact-detail-save-button').click();
    await expect(page.getByText('Contact updated successfully')).toBeVisible();
  }

  /**
   * Delete a contact by row index
   */
  static async deleteContact(page: Page, index: number) {
    await page
      .getByTestId(`contacts-table-row-${index}`)
      .getByTestId('contacts-table-actions-menu')
      .click();
    await page.getByTestId('contacts-table-delete-button').click();
    await page.getByTestId('modal-confirm-delete-button').click();
    await expect(page.getByText('Contact deleted successfully')).toBeVisible();
  }

  /**
   * Search for contacts
   */
  static async searchContact(page: Page, query: string) {
    await page.getByTestId('contacts-table-search-input').fill(query);
    // Wait for debounce
    await page.waitForTimeout(500);
  }

  /**
   * Open contact detail view
   */
  static async openContactDetail(page: Page, index: number) {
    await page.getByTestId(`contacts-table-row-${index}`).click();
    await expect(
      page.getByTestId('modal-contact-detail-container')
    ).toBeVisible();
  }

  /**
   * Verify contact appears in table
   */
  static async expectContactInTable(
    page: Page,
    contact: {
      firstName: string;
      lastName: string;
      email?: string;
    }
  ) {
    const fullName = `${contact.firstName} ${contact.lastName}`;
    await expect(page.getByTestId('contacts-table-container')).toContainText(
      fullName
    );

    if (contact.email) {
      await expect(page.getByTestId('contacts-table-container')).toContainText(
        contact.email
      );
    }
  }
}

/**
 * Table Test Helpers
 *
 * Helpers for interacting with virtualized tables
 */
export class TableTestHelpers {
  /**
   * Wait for table to finish loading
   */
  static async waitForTableLoad(page: Page, testId: string) {
    // Wait for spinner to disappear
    await expect(page.getByTestId(`${testId}-spinner`)).not.toBeVisible({
      timeout: 10000,
    });

    // Wait for table container to be visible
    await expect(page.getByTestId(`${testId}-container`)).toBeVisible();
  }

  /**
   * Get the number of rows in the table
   */
  static async getRowCount(page: Page, testId: string): Promise<number> {
    const rows = await page.locator(`[data-testid^="${testId}-row-"]`).count();
    return rows;
  }

  /**
   * Sort table by column
   */
  static async sortByColumn(page: Page, testId: string, columnId: string) {
    await page.getByTestId(`${testId}-header-cell-${columnId}`).click();
    // Wait for sort to complete
    await page.waitForTimeout(300);
  }

  /**
   * Navigate to a specific page in paginated table
   */
  static async goToPage(page: Page, testId: string, pageNumber: number) {
    await page
      .getByTestId(`${testId}-pagination-page-input`)
      .fill(String(pageNumber));
    await page.keyboard.press('Enter');
    await this.waitForTableLoad(page, testId);
  }

  /**
   * Go to next page
   */
  static async goToNextPage(page: Page, testId: string) {
    await page.getByTestId(`${testId}-pagination-next-button`).click();
    await this.waitForTableLoad(page, testId);
  }

  /**
   * Go to previous page
   */
  static async goToPreviousPage(page: Page, testId: string) {
    await page.getByTestId(`${testId}-pagination-previous-button`).click();
    await this.waitForTableLoad(page, testId);
  }

  /**
   * Get cell value from table
   */
  static async getCellValue(
    page: Page,
    testId: string,
    rowIndex: number,
    columnId: string
  ): Promise<string> {
    const cell = page.getByTestId(`${testId}-cell-${columnId}-${rowIndex}`);
    return (await cell.textContent()) || '';
  }

  /**
   * Select all rows in table
   */
  static async selectAllRows(page: Page, testId: string) {
    await page.getByTestId(`${testId}-header-checkbox`).click();
  }

  /**
   * Select specific row
   */
  static async selectRow(page: Page, testId: string, rowIndex: number) {
    await page.getByTestId(`${testId}-row-${rowIndex}-checkbox`).click();
  }

  /**
   * Get selected row count
   */
  static async getSelectedRowCount(
    page: Page,
    testId: string
  ): Promise<number> {
    const checkedBoxes = await page
      .locator(
        `[data-testid^="${testId}-row-"][data-testid$="-checkbox"][aria-checked="true"]`
      )
      .count();
    return checkedBoxes;
  }
}

/**
 * Modal Test Helpers
 *
 * Helpers for interacting with modal dialogs
 */
export class ModalTestHelpers {
  /**
   * Wait for modal to open
   */
  static async waitForModalOpen(page: Page, testId: string) {
    await expect(page.getByTestId(`modal-${testId}-container`)).toBeVisible({
      timeout: 5000,
    });
  }

  /**
   * Wait for modal to close
   */
  static async waitForModalClose(page: Page, testId: string) {
    await expect(page.getByTestId(`modal-${testId}-container`)).not.toBeVisible(
      {
        timeout: 5000,
      }
    );
  }

  /**
   * Close modal via close button
   */
  static async closeModal(page: Page, testId: string) {
    await page.getByTestId(`modal-${testId}-close-button`).click();
    await this.waitForModalClose(page, testId);
  }

  /**
   * Close modal via cancel button
   */
  static async cancelModal(page: Page, testId: string) {
    await page.getByTestId(`modal-${testId}-cancel-button`).click();
    await this.waitForModalClose(page, testId);
  }

  /**
   * Submit modal form
   */
  static async submitModal(page: Page, testId: string) {
    await page.getByTestId(`modal-${testId}-submit-button`).click();
  }

  /**
   * Close modal by clicking overlay
   */
  static async closeViaOverlay(page: Page) {
    // Click overlay in top-left corner (away from modal)
    await page
      .locator('[data-radix-dialog-overlay]')
      .click({ position: { x: 0, y: 0 } });
  }

  /**
   * Close modal via Escape key
   */
  static async closeViaEscape(page: Page, testId: string) {
    await page.keyboard.press('Escape');
    await this.waitForModalClose(page, testId);
  }

  /**
   * Get modal title
   */
  static async getModalTitle(page: Page, testId: string): Promise<string> {
    const title = page.getByTestId(`modal-${testId}-title`);
    return (await title.textContent()) || '';
  }
}

/**
 * Navigation Test Helpers
 *
 * Helpers for navigating the application
 */
export class NavigationTestHelpers {
  /**
   * Navigate to a route via sidebar
   */
  static async navigateTo(page: Page, route: string) {
    await page.getByTestId(`nav-sidebar-${route}-link`).click();
    await expect(page).toHaveURL(new RegExp(`/${route}`));
  }

  /**
   * Toggle sidebar expanded/collapsed
   */
  static async toggleSidebar(page: Page) {
    await page.getByTestId('nav-sidebar-toggle-button').click();
  }

  /**
   * Verify current route
   */
  static async expectCurrentRoute(page: Page, route: string) {
    await expect(page).toHaveURL(new RegExp(`/${route}`));
  }

  /**
   * Navigate back
   */
  static async goBack(page: Page) {
    await page.goBack();
  }

  /**
   * Navigate forward
   */
  static async goForward(page: Page) {
    await page.goForward();
  }

  /**
   * Reload page
   */
  static async reload(page: Page) {
    await page.reload();
  }
}

/**
 * Form Test Helpers
 *
 * Helpers for interacting with forms
 */
export class FormTestHelpers {
  /**
   * Fill multiple form fields at once
   */
  static async fillForm(
    page: Page,
    formTestId: string,
    fields: Record<string, string>
  ) {
    for (const [fieldName, value] of Object.entries(fields)) {
      const input = page.getByTestId(`${formTestId}-${fieldName}-input`);
      await input.clear();
      await input.fill(value);
    }
  }

  /**
   * Submit form
   */
  static async submitForm(page: Page, formTestId: string) {
    await page.getByTestId(`${formTestId}-submit-button`).click();
  }

  /**
   * Reset form
   */
  static async resetForm(page: Page, formTestId: string) {
    await page.getByTestId(`${formTestId}-reset-button`).click();
  }

  /**
   * Expect validation error message
   */
  static async expectValidationError(page: Page, message: string) {
    await expect(page.getByText(message)).toBeVisible();
  }

  /**
   * Fill and submit form
   */
  static async fillAndSubmitForm(
    page: Page,
    formTestId: string,
    fields: Record<string, string>
  ) {
    await this.fillForm(page, formTestId, fields);
    await this.submitForm(page, formTestId);
  }

  /**
   * Get form field value
   */
  static async getFieldValue(
    page: Page,
    formTestId: string,
    fieldName: string
  ): Promise<string> {
    const input = page.getByTestId(`${formTestId}-${fieldName}-input`);
    return (await input.inputValue()) || '';
  }

  /**
   * Check if form field has error
   */
  static async expectFieldError(
    page: Page,
    formTestId: string,
    fieldName: string
  ) {
    const errorMessage = page.getByTestId(`${formTestId}-${fieldName}-error`);
    await expect(errorMessage).toBeVisible();
  }

  /**
   * Select option from dropdown
   */
  static async selectOption(
    page: Page,
    formTestId: string,
    fieldName: string,
    value: string
  ) {
    await page.getByTestId(`${formTestId}-${fieldName}-select`).click();
    await page.getByRole('option', { name: value }).click();
  }

  /**
   * Check checkbox
   */
  static async checkCheckbox(
    page: Page,
    formTestId: string,
    fieldName: string
  ) {
    const checkbox = page.getByTestId(`${formTestId}-${fieldName}-checkbox`);
    if (!(await checkbox.isChecked())) {
      await checkbox.click();
    }
  }

  /**
   * Uncheck checkbox
   */
  static async uncheckCheckbox(
    page: Page,
    formTestId: string,
    fieldName: string
  ) {
    const checkbox = page.getByTestId(`${formTestId}-${fieldName}-checkbox`);
    if (await checkbox.isChecked()) {
      await checkbox.click();
    }
  }
}

/**
 * Async Test Helpers
 *
 * Helpers for handling async operations, loading states, and IPC communication
 */
export class AsyncTestHelpers {
  /**
   * Wait for IPC call to complete
   */
  static async waitForIPC(page: Page, channel: string, timeout = 5000) {
    return page.waitForEvent(
      'console',
      {
        predicate: (msg) => msg.text().includes(`IPC: ${channel}`),
        timeout,
      }
      // Use timeout as context timeout as well
    );
  }

  /**
   * Wait for loading spinner to disappear
   */
  static async waitForLoadingComplete(page: Page, testId: string) {
    await expect(page.getByTestId(`${testId}-spinner`)).not.toBeVisible({
      timeout: 10000,
    });
  }

  /**
   * Wait for toast notification
   */
  static async waitForToast(page: Page, message: string) {
    await expect(page.getByTestId('toast-notification')).toContainText(message);
  }

  /**
   * Wait for success toast
   */
  static async waitForSuccessToast(page: Page) {
    await expect(page.getByTestId('toast-notification')).toBeVisible();
    await expect(page.getByTestId('toast-notification')).toHaveAttribute(
      'data-type',
      'success'
    );
  }

  /**
   * Wait for error toast
   */
  static async waitForErrorToast(page: Page) {
    await expect(page.getByTestId('toast-notification')).toBeVisible();
    await expect(page.getByTestId('toast-notification')).toHaveAttribute(
      'data-type',
      'error'
    );
  }

  /**
   * Wait for element to appear
   */
  static async waitForElement(page: Page, testId: string, timeout = 5000) {
    await expect(page.getByTestId(testId)).toBeVisible({ timeout });
  }

  /**
   * Wait for element to disappear
   */
  static async waitForElementToDisappear(
    page: Page,
    testId: string,
    timeout = 5000
  ) {
    await expect(page.getByTestId(testId)).not.toBeVisible({ timeout });
  }

  /**
   * Wait for network idle
   */
  static async waitForNetworkIdle(page: Page) {
    await page.waitForLoadState('networkidle');
  }

  /**
   * Mock IPC response
   */
  static async mockIPCResponse(page: Page, channel: string, response: unknown) {
    await page.evaluate(
      ([ch, res]) => {
        // @ts-expect-error - window.kg is added by preload
        const originalHandler = window.kg[ch.split(':')[0]][ch.split(':')[1]];
        // @ts-expect-error - window.kg is added by preload
        window.kg[ch.split(':')[0]][ch.split(':')[1]] = async () => res;
        return originalHandler;
      },
      [channel, response]
    );
  }

  /**
   * Mock IPC error
   */
  static async mockIPCError(page: Page, channel: string, errorMessage: string) {
    await page.evaluate(
      ([ch, msg]) => {
        // @ts-expect-error - window.kg is added by preload
        window.kg[ch.split(':')[0]][ch.split(':')[1]] = async () => {
          throw new Error(msg as string);
        };
      },
      [channel, errorMessage]
    );
  }
}

/**
 * Duplicate Management Test Helpers
 *
 * Helpers for duplicate detection and merge workflows
 */
export class DuplicateTestHelpers {
  /**
   * Navigate to duplicates page
   */
  static async navigateToDuplicates(page: Page) {
    await NavigationTestHelpers.navigateTo(page, 'duplicates');
    await TableTestHelpers.waitForTableLoad(page, 'duplicates-list');
  }

  /**
   * Review duplicate group
   */
  static async reviewDuplicateGroup(page: Page, groupIndex: number) {
    await page
      .getByTestId(`duplicates-list-group-${groupIndex}-review-button`)
      .click();
    await ModalTestHelpers.waitForModalOpen(page, 'duplicate-merge');
  }

  /**
   * Merge duplicates
   */
  static async mergeDuplicates(
    page: Page,
    fieldSelections: Record<string, 'source' | 'target'>
  ) {
    for (const [fieldName, selection] of Object.entries(fieldSelections)) {
      await page
        .getByTestId(`modal-duplicate-merge-field-${fieldName}-select`)
        .click();
      await page.getByRole('option', { name: selection }).click();
    }

    await page.getByTestId('modal-duplicate-merge-confirm-button').click();
    await AsyncTestHelpers.waitForSuccessToast(page);
  }

  /**
   * Dismiss duplicate group
   */
  static async dismissDuplicateGroup(page: Page, groupIndex: number) {
    await page
      .getByTestId(`duplicates-list-group-${groupIndex}-dismiss-button`)
      .click();
    await page.getByTestId('modal-confirm-dismiss-button').click();
    await AsyncTestHelpers.waitForSuccessToast(page);
  }

  /**
   * Filter duplicates by confidence
   */
  static async filterByConfidence(
    page: Page,
    confidence: 'high' | 'medium' | 'low'
  ) {
    await page.getByTestId('duplicates-list-confidence-filter-select').click();
    await page.getByRole('option', { name: confidence }).click();
    await TableTestHelpers.waitForTableLoad(page, 'duplicates-list');
  }
}

/**
 * Company Intelligence Test Helpers
 *
 * Helpers for company management and AI insights
 */
export class CompanyTestHelpers {
  /**
   * Create a new company
   */
  static async createCompany(
    page: Page,
    company: {
      name: string;
      domain?: string;
      industry?: string;
    }
  ) {
    await page.getByTestId('companies-table-add-button').click();
    await expect(
      page.getByTestId('modal-company-create-container')
    ).toBeVisible();

    await page
      .getByTestId('modal-company-create-name-input')
      .fill(company.name);

    if (company.domain) {
      await page
        .getByTestId('modal-company-create-domain-input')
        .fill(company.domain);
    }

    if (company.industry) {
      await page
        .getByTestId('modal-company-create-industry-input')
        .fill(company.industry);
    }

    await page.getByTestId('modal-company-create-submit-button').click();
    await AsyncTestHelpers.waitForSuccessToast(page);
  }

  /**
   * Open company detail view
   */
  static async openCompanyDetail(page: Page, index: number) {
    await page.getByTestId(`companies-table-row-${index}`).click();
    await expect(page.getByTestId('companies-detail-container')).toBeVisible();
  }

  /**
   * Navigate to company contacts tab
   */
  static async goToContactsTab(page: Page) {
    await page.getByTestId('companies-detail-contacts-tab').click();
    await TableTestHelpers.waitForTableLoad(
      page,
      'companies-detail-contacts-table'
    );
  }

  /**
   * Add contact to company
   */
  static async addContactToCompany(page: Page, contactName: string) {
    await page.getByTestId('companies-detail-add-contact-button').click();
    await page.getByTestId('modal-add-contact-search-input').fill(contactName);
    await page.waitForTimeout(500); // Debounce
    await page.getByTestId('modal-add-contact-result-0').click();
    await page.getByTestId('modal-add-contact-confirm-button').click();
    await AsyncTestHelpers.waitForSuccessToast(page);
  }
}

/**
 * Settings Test Helpers
 *
 * Helpers for application settings
 */
export class SettingsTestHelpers {
  /**
   * Navigate to settings page
   */
  static async navigateToSettings(page: Page) {
    await NavigationTestHelpers.navigateTo(page, 'settings');
  }

  /**
   * Navigate to specific settings tab
   */
  static async navigateToTab(
    page: Page,
    tab: 'general' | 'ai' | 'privacy' | 'integrations'
  ) {
    await page.getByTestId(`settings-nav-${tab}-tab`).click();
  }

  /**
   * Update AI provider
   */
  static async updateAIProvider(
    page: Page,
    provider: 'ollama' | 'transformers'
  ) {
    await this.navigateToTab(page, 'ai');
    await page.getByTestId('settings-ai-provider-select').click();
    await page.getByRole('option', { name: provider }).click();
    await page.getByTestId('settings-ai-save-button').click();
    await AsyncTestHelpers.waitForSuccessToast(page);
  }

  /**
   * Test AI connection
   */
  static async testAIConnection(page: Page) {
    await this.navigateToTab(page, 'ai');
    await page.getByTestId('settings-ai-test-connection-button').click();
    await AsyncTestHelpers.waitForToast(page, 'Connection successful');
  }

  /**
   * Update privacy consent
   */
  static async updatePrivacyConsent(page: Page, consent: boolean) {
    await this.navigateToTab(page, 'privacy');
    const checkbox = page.getByTestId('settings-privacy-consent-checkbox');

    if (consent) {
      await FormTestHelpers.checkCheckbox(page, 'settings-privacy', 'consent');
    } else {
      await FormTestHelpers.uncheckCheckbox(
        page,
        'settings-privacy',
        'consent'
      );
    }

    await page.getByTestId('settings-privacy-save-button').click();
    await AsyncTestHelpers.waitForSuccessToast(page);
  }
}

/**
 * Bulk Import Test Helpers
 *
 * Helpers for CSV import workflows
 */
export class BulkImportTestHelpers {
  /**
   * Upload CSV file
   */
  static async uploadCSV(page: Page, filePath: string) {
    await page
      .getByTestId('bulk-import-wizard-file-input')
      .setInputFiles(filePath);
    await AsyncTestHelpers.waitForLoadingComplete(page, 'bulk-import-wizard');
  }

  /**
   * Map CSV column to entity field
   */
  static async mapColumn(page: Page, columnIndex: number, fieldName: string) {
    await page
      .getByTestId(`bulk-import-wizard-mapping-field-${columnIndex}-select`)
      .click();
    await page.getByRole('option', { name: fieldName }).click();
  }

  /**
   * Preview import
   */
  static async previewImport(page: Page) {
    await page.getByTestId('bulk-import-wizard-preview-button').click();
    await TableTestHelpers.waitForTableLoad(
      page,
      'bulk-import-wizard-preview-table'
    );
  }

  /**
   * Execute import
   */
  static async executeImport(page: Page) {
    await page.getByTestId('bulk-import-wizard-import-button').click();
    await AsyncTestHelpers.waitForSuccessToast(page);
  }
}

/**
 * Network Graph Test Helpers
 *
 * Helpers for network graph visualization
 */
export class NetworkGraphTestHelpers {
  /**
   * Navigate to network graph page
   */
  static async navigateToNetworkGraph(page: Page) {
    await NavigationTestHelpers.navigateTo(page, 'network');
    await AsyncTestHelpers.waitForElement(page, 'network-graph-container');
  }

  /**
   * Zoom in on graph
   */
  static async zoomIn(page: Page) {
    await page.getByTestId('network-graph-zoom-in-button').click();
  }

  /**
   * Zoom out on graph
   */
  static async zoomOut(page: Page) {
    await page.getByTestId('network-graph-zoom-out-button').click();
  }

  /**
   * Reset graph view
   */
  static async resetView(page: Page) {
    await page.getByTestId('network-graph-reset-button').click();
  }

  /**
   * Filter by entity type
   */
  static async filterByEntityType(page: Page, entityType: string) {
    await page.getByTestId('network-graph-filter-entity-type-select').click();
    await page.getByRole('option', { name: entityType }).click();
  }

  /**
   * Click on graph node
   */
  static async clickNode(page: Page, entityId: string) {
    await page.getByTestId(`network-graph-node-${entityId}`).click();
  }
}
