/**
 * Contact Modal Page Object Model
 *
 * Encapsulates the 3-step contact creation wizard:
 * - Step 1: Contact Information (first name, last name, emails, phones)
 * - Step 2: Duplicate Check (shows potential duplicates, user can skip or merge)
 * - Step 3: Company & Employment (company association, job title)
 *
 * Uses ONLY data-testid selectors for stability and maintainability.
 */
import { Page, Locator, expect } from '@playwright/test';
import { BasePage } from './BasePage';

/**
 * Contact form data for Step 1 (Information Step)
 */
export interface ContactFormData {
  /** First name (required) */
  firstName: string;
  /** Last name (required) */
  lastName: string;
  /** Job title (optional) */
  jobTitle?: string;
  /** Company name for quick entry (optional) */
  companyName?: string;
  /** Email addresses (at least one required) */
  emails?: EmailEntry[];
  /** Phone numbers (optional) */
  phones?: PhoneEntry[];
  /** Additional notes (optional) */
  notes?: string;
}

/**
 * Email entry for contact methods
 */
export interface EmailEntry {
  /** Email address value */
  value: string;
  /** Whether this is the primary email (first email is auto-primary) */
  isPrimary?: boolean;
}

/**
 * Phone entry for contact methods
 */
export interface PhoneEntry {
  /** Phone number value */
  value: string;
  /** Whether this is the primary phone (first phone is auto-primary) */
  isPrimary?: boolean;
}

/**
 * Company form data for Step 3 (Company Step)
 */
export interface CompanyFormData {
  /** Company name */
  companyName: string;
  /** Job title at this company (optional) */
  jobTitle?: string;
  /** Employment start date (optional, format: YYYY-MM-DD) */
  startDate?: string;
  /** Employment end date (optional, format: YYYY-MM-DD) */
  endDate?: string;
  /** Whether currently employed at this company (default: true) */
  isCurrent?: boolean;
}

/**
 * Duplicate check result from Step 2
 */
export interface DuplicateCheckResult {
  /** Whether duplicates were found */
  hasDuplicates: boolean;
  /** Confidence percentage (0-100) */
  confidence?: number;
  /** List of potential duplicate contacts */
  possibleDuplicates?: Array<{
    id: string;
    firstName: string;
    lastName: string;
    email?: string;
    company?: string;
  }>;
}

/**
 * Actions available during duplicate check step
 */
export type DuplicateAction = 'skip' | 'merge' | 'create_new';

/**
 * Wizard step numbers (1-indexed for user-facing API)
 */
export type WizardStep = 1 | 2 | 3;

/**
 * Contact Modal Page Object Model
 *
 * Provides a clean API for interacting with the 3-step contact creation wizard.
 *
 * @example
 * ```typescript
 * const modal = new ContactModal(page);
 * await modal.waitForOpen();
 *
 * // Step 1: Fill contact info
 * await modal.fillContactInfo({
 *   firstName: 'John',
 *   lastName: 'Doe',
 *   emails: [{ value: 'john@example.com' }]
 * });
 * await modal.proceedToDuplicateCheck();
 *
 * // Step 2: Handle duplicates
 * await modal.waitForDuplicateCheckComplete();
 * await modal.handleDuplicateCheck('skip');
 *
 * // Step 3: Add company (optional)
 * await modal.fillCompanyInfo({ companyName: 'Acme Corp' });
 * await modal.submitContact();
 * ```
 */
export class ContactModal extends BasePage {
  // ============================================================================
  // Modal Container Locators
  // ============================================================================

  /** Main modal dialog container */
  readonly dialog: Locator;

  /** Modal footer containing navigation buttons */
  readonly footer: Locator;

  /** Step indicator container */
  readonly stepIndicator: Locator;

  // ============================================================================
  // Navigation Button Locators
  // ============================================================================

  /** Back button in footer */
  readonly backButton: Locator;

  /** Cancel button in footer */
  readonly cancelButton: Locator;

  /** Primary submit/next button in footer */
  readonly submitButton: Locator;

  // ============================================================================
  // Step 1: Information Step Locators
  // ============================================================================

  /** First name input field */
  readonly firstNameInput: Locator;

  /** Last name input field */
  readonly lastNameInput: Locator;

  /** Job title input field */
  readonly jobTitleInput: Locator;

  /** Company name input field (in basic info section) */
  readonly companyNameInput: Locator;

  /** Contact methods manager container */
  readonly contactMethodsManager: Locator;

  /** Add email button */
  readonly addEmailButton: Locator;

  /** Add phone button */
  readonly addPhoneButton: Locator;

  // ============================================================================
  // Step 2: Deduplication Step Locators
  // ============================================================================

  /** Spinner shown during duplicate check */
  readonly duplicateCheckSpinner: Locator;

  /** Success message when no duplicates found */
  readonly noDuplicatesSuccess: Locator;

  /** Merge details view (shown when user chooses to merge) */
  readonly mergeDetailsView: Locator;

  /** Cancel merge button */
  readonly cancelMergeButton: Locator;

  /** Confirm merge button */
  readonly confirmMergeButton: Locator;

  // ============================================================================
  // Constructor
  // ============================================================================

  constructor(page: Page) {
    super(page);

    // Modal container
    this.dialog = page.locator('[data-testid="contact-modal-dialog"]');
    this.footer = page.locator('[data-testid="contact-modal-footer"]');
    this.stepIndicator = page.locator(
      '[data-testid="step-indicator-container"]'
    );

    // Navigation buttons
    this.backButton = page.locator('[data-testid="contact-modal-back-button"]');
    this.cancelButton = page.locator(
      '[data-testid="contact-modal-cancel-button"]'
    );
    this.submitButton = page.locator(
      '[data-testid="contact-modal-submit-button"]'
    );

    // Step 1: Information inputs
    this.firstNameInput = page.locator(
      '[data-testid="basic-info-section-first-name-input"]'
    );
    this.lastNameInput = page.locator(
      '[data-testid="basic-info-section-last-name-input"]'
    );
    this.jobTitleInput = page.locator(
      '[data-testid="basic-info-section-job-title-input"]'
    );
    this.companyNameInput = page.locator(
      '[data-testid="basic-info-section-company-input"]'
    );

    // Contact methods
    this.contactMethodsManager = page.locator(
      '[data-testid="contact-methods-manager"]'
    );
    this.addEmailButton = page.locator(
      '[data-testid="contact-methods-manager-add-email-button"]'
    );
    this.addPhoneButton = page.locator(
      '[data-testid="contact-methods-manager-add-phone-button"]'
    );

    // Step 2: Deduplication
    this.duplicateCheckSpinner = page.locator(
      '[data-testid="duplicate-check-spinner"]'
    );
    this.noDuplicatesSuccess = page.locator(
      '[data-testid="no-duplicates-success"]'
    );
    this.mergeDetailsView = page.locator('[data-testid="merge-details-view"]');
    this.cancelMergeButton = page.locator(
      '[data-testid="cancel-merge-button"]'
    );
    this.confirmMergeButton = page.locator(
      '[data-testid="confirm-merge-button"]'
    );
  }

  // ============================================================================
  // Modal Lifecycle Methods
  // ============================================================================

  /**
   * Wait for the modal to be open and visible
   *
   * @param timeout - Maximum time to wait in milliseconds (default: 5000)
   */
  async waitForOpen(timeout: number = 5000): Promise<void> {
    await expect(this.dialog).toBeVisible({ timeout });
  }

  /**
   * Wait for the modal to be closed
   *
   * @param timeout - Maximum time to wait in milliseconds (default: 10000)
   */
  async waitForClose(timeout: number = 10000): Promise<void> {
    await expect(this.dialog).not.toBeVisible({ timeout });
  }

  /**
   * Check if the modal is currently open
   *
   * @returns True if modal is visible
   */
  async isOpen(): Promise<boolean> {
    return await this.dialog.isVisible();
  }

  /**
   * Close the modal by clicking the cancel button
   */
  async cancel(): Promise<void> {
    await this.cancelButton.click();
    await this.waitForClose();
  }

  // ============================================================================
  // Step Navigation Methods
  // ============================================================================

  /**
   * Get the current step number (1, 2, or 3)
   *
   * @returns Current step number based on active step indicator
   */
  async getCurrentStep(): Promise<WizardStep> {
    // Check step indicators for active state
    for (let step = 0; step < 3; step++) {
      const stepElement = this.page.locator(
        `[data-testid="step-indicator-step-${step}"]`
      );
      const stepState = await stepElement.getAttribute('data-step-state');

      if (stepState === 'active') {
        return (step + 1) as WizardStep;
      }
    }

    // Default to step 1 if no active indicator found
    return 1;
  }

  /**
   * Verify the modal is on a specific step
   *
   * @param step - Expected step number (1, 2, or 3)
   * @returns True if on the expected step
   */
  async isOnStep(step: WizardStep): Promise<boolean> {
    const currentStep = await this.getCurrentStep();
    return currentStep === step;
  }

  /**
   * Assert the modal is on a specific step
   *
   * @param step - Expected step number (1, 2, or 3)
   * @param timeout - Maximum time to wait (default: 5000)
   */
  async expectOnStep(step: WizardStep, timeout: number = 5000): Promise<void> {
    const stepIndex = step - 1;
    const activeIndicator = this.page.locator(
      `[data-testid="step-indicator-step-${stepIndex}"][data-step-state="active"]`
    );
    await expect(activeIndicator).toBeVisible({ timeout });
  }

  /**
   * Get the step indicator locator for a specific step
   *
   * @param step - Step number (1, 2, or 3)
   */
  getStepIndicator(step: WizardStep): Locator {
    return this.page.locator(`[data-testid="step-indicator-step-${step - 1}"]`);
  }

  /**
   * Check if a step is completed
   *
   * @param step - Step number to check
   * @returns True if step is completed
   */
  async isStepCompleted(step: WizardStep): Promise<boolean> {
    const stepElement = this.getStepIndicator(step);
    const stepState = await stepElement.getAttribute('data-step-state');
    return stepState === 'completed';
  }

  // ============================================================================
  // Step 1: Contact Information Methods
  // ============================================================================

  /**
   * Fill the contact information form (Step 1)
   *
   * @param data - Contact form data to fill
   *
   * @example
   * ```typescript
   * await modal.fillContactInfo({
   *   firstName: 'John',
   *   lastName: 'Doe',
   *   emails: [{ value: 'john@example.com' }],
   *   phones: [{ value: '+1-555-0123' }]
   * });
   * ```
   */
  async fillContactInfo(data: ContactFormData): Promise<void> {
    // Required fields
    await this.firstNameInput.clear();
    await this.firstNameInput.fill(data.firstName);

    await this.lastNameInput.clear();
    await this.lastNameInput.fill(data.lastName);

    // Optional job title
    if (data.jobTitle !== undefined) {
      await this.jobTitleInput.clear();
      await this.jobTitleInput.fill(data.jobTitle);
    }

    // Optional company name
    if (data.companyName !== undefined) {
      await this.companyNameInput.clear();
      await this.companyNameInput.fill(data.companyName);
    }

    // Handle emails
    if (data.emails && data.emails.length > 0) {
      await this.fillEmails(data.emails);
    }

    // Handle phones
    if (data.phones && data.phones.length > 0) {
      await this.fillPhones(data.phones);
    }
  }

  /**
   * Fill email addresses in the contact methods manager
   *
   * @param emails - Array of email entries to fill
   */
  async fillEmails(emails: EmailEntry[]): Promise<void> {
    // Fill the first email (which exists by default)
    if (emails.length > 0) {
      const firstEmailInput = this.getEmailInput(0);
      await firstEmailInput.clear();
      await firstEmailInput.fill(emails[0].value);
    }

    // Add and fill additional emails
    for (let i = 1; i < emails.length; i++) {
      await this.addEmailButton.click();
      await this.page.waitForTimeout(200); // Wait for animation

      const emailInput = this.getEmailInput(i);
      await emailInput.fill(emails[i].value);
    }
  }

  /**
   * Fill phone numbers in the contact methods manager
   *
   * @param phones - Array of phone entries to fill
   */
  async fillPhones(phones: PhoneEntry[]): Promise<void> {
    for (let i = 0; i < phones.length; i++) {
      // Add phone button click (phones start empty unlike emails)
      if (i === 0) {
        // Check if we need to add the first phone or if one exists
        const existingPhoneInput = this.getPhoneInput(0);
        const exists = await existingPhoneInput.isVisible().catch(() => false);

        if (!exists) {
          await this.addPhoneButton.click();
          await this.page.waitForTimeout(200);
        }
      } else {
        await this.addPhoneButton.click();
        await this.page.waitForTimeout(200);
      }

      const phoneInput = this.getPhoneInput(i);
      await phoneInput.fill(phones[i].value);
    }
  }

  /**
   * Get email input locator by index
   *
   * @param index - Zero-based index of the email input
   */
  getEmailInput(index: number): Locator {
    return this.page.locator(
      `[data-testid="contact-methods-manager-email-input-${index}"]`
    );
  }

  /**
   * Get phone input locator by index
   *
   * @param index - Zero-based index of the phone input
   */
  getPhoneInput(index: number): Locator {
    return this.page.locator(
      `[data-testid="contact-methods-manager-phone-input-${index}"]`
    );
  }

  /**
   * Get remove email button locator by index
   *
   * @param index - Zero-based index of the email to remove
   */
  getRemoveEmailButton(index: number): Locator {
    return this.page.locator(
      `[data-testid="contact-methods-manager-remove-email-${index}"]`
    );
  }

  /**
   * Get remove phone button locator by index
   *
   * @param index - Zero-based index of the phone to remove
   */
  getRemovePhoneButton(index: number): Locator {
    return this.page.locator(
      `[data-testid="contact-methods-manager-remove-phone-${index}"]`
    );
  }

  /**
   * Proceed from Step 1 to Step 2 (Duplicate Check)
   *
   * Clicks the "Next: Duplicate Check" button and waits for step transition.
   *
   * @param timeout - Maximum time to wait for transition (default: 5000)
   */
  async proceedToDuplicateCheck(timeout: number = 5000): Promise<void> {
    await this.submitButton.click();

    // Wait for step 2 to become active
    await this.expectOnStep(2, timeout);
  }

  // ============================================================================
  // Step 2: Duplicate Check Methods
  // ============================================================================

  /**
   * Wait for the duplicate check to complete
   *
   * Waits for the spinner to disappear and result to show.
   *
   * @param timeout - Maximum time to wait in milliseconds (default: 15000)
   */
  async waitForDuplicateCheckComplete(timeout: number = 15000): Promise<void> {
    // First wait for spinner to appear (check is starting)
    try {
      await expect(this.duplicateCheckSpinner).toBeVisible({ timeout: 5000 });
    } catch {
      // Spinner might have already disappeared if check was very fast
    }

    // Wait for spinner to disappear (check is complete)
    await expect(this.duplicateCheckSpinner).not.toBeVisible({ timeout });

    // Wait a moment for UI to settle
    await this.page.waitForTimeout(300);
  }

  /**
   * Check if duplicates were found
   *
   * @returns True if duplicates were found, false if no duplicates
   */
  async hasDuplicatesFound(): Promise<boolean> {
    const noDuplicatesVisible = await this.noDuplicatesSuccess.isVisible();
    return !noDuplicatesVisible;
  }

  /**
   * Handle the duplicate check step
   *
   * @param action - Action to take:
   *   - 'skip': Create as new contact (skip duplicate handling)
   *   - 'merge': Merge with existing duplicate
   *   - 'create_new': Same as skip, explicitly create new
   */
  async handleDuplicateCheck(action: DuplicateAction): Promise<void> {
    await this.waitForDuplicateCheckComplete();

    const hasDuplicates = await this.hasDuplicatesFound();

    if (!hasDuplicates || action === 'skip' || action === 'create_new') {
      // Proceed to next step (Company & Employment)
      await this.proceedToCompanyStep();
    } else if (action === 'merge') {
      // Click merge button and handle merge flow
      await this.selectMergeOption();
    }
  }

  /**
   * Select a duplicate contact to merge with (if duplicates found)
   *
   * @param index - Index of the duplicate to select (default: 0 for first)
   */
  async selectMergeOption(index: number = 0): Promise<void> {
    // Click the "Merge Contacts" button
    const mergeButton = this.page.locator('button:has-text("Merge Contacts")');
    await mergeButton.click();

    // Wait for merge details view to appear
    await expect(this.mergeDetailsView).toBeVisible({ timeout: 5000 });
  }

  /**
   * Confirm the merge operation
   *
   * Should be called after selectMergeOption and configuring merge selections.
   */
  async confirmMerge(): Promise<void> {
    await expect(this.confirmMergeButton).toBeVisible();
    await this.confirmMergeButton.click();
  }

  /**
   * Cancel the merge operation and return to duplicate list
   */
  async cancelMerge(): Promise<void> {
    await expect(this.cancelMergeButton).toBeVisible();
    await this.cancelMergeButton.click();

    // Wait for merge details view to disappear
    await expect(this.mergeDetailsView).not.toBeVisible({ timeout: 3000 });
  }

  /**
   * Proceed from Step 2 to Step 3 (Company & Employment)
   *
   * @param timeout - Maximum time to wait for transition (default: 5000)
   */
  async proceedToCompanyStep(timeout: number = 5000): Promise<void> {
    await this.submitButton.click();

    // Wait for step 3 to become active
    await this.expectOnStep(3, timeout);
  }

  // ============================================================================
  // Step 3: Company & Employment Methods
  // ============================================================================

  /**
   * Fill the company information form (Step 3)
   *
   * @param data - Company form data to fill
   *
   * @example
   * ```typescript
   * await modal.fillCompanyInfo({
   *   companyName: 'Acme Corporation',
   *   jobTitle: 'Software Engineer',
   *   isCurrent: true
   * });
   * ```
   */
  async fillCompanyInfo(data: CompanyFormData): Promise<void> {
    // Company name using the autocomplete component
    // Note: CompanyAutocomplete component uses a custom input
    const companyInput = this.page
      .locator('#companyName, [data-testid="company-autocomplete-input"]')
      .first();
    await companyInput.clear();
    await companyInput.fill(data.companyName);

    // Toggle employment details if job title or dates provided
    if (data.jobTitle || data.startDate || data.endDate) {
      await this.expandEmploymentDetails();

      if (data.jobTitle) {
        const jobTitleInput = this.page.locator('#jobTitle').first();
        await jobTitleInput.clear();
        await jobTitleInput.fill(data.jobTitle);
      }

      if (data.startDate) {
        const startDateInput = this.page.locator('#startDate');
        await startDateInput.fill(data.startDate);
      }

      if (data.endDate && !data.isCurrent) {
        // Uncheck "Currently working here" checkbox
        const isCurrentCheckbox = this.page.locator('#isCurrent');
        const isChecked = await isCurrentCheckbox.isChecked();
        if (isChecked) {
          await isCurrentCheckbox.click();
        }

        const endDateInput = this.page.locator('#endDate');
        await endDateInput.fill(data.endDate);
      }
    }
  }

  /**
   * Expand the optional employment details section
   */
  async expandEmploymentDetails(): Promise<void> {
    // Look for the collapsed employment history header button
    const employmentHeader = this.page
      .locator('button')
      .filter({ hasText: 'Employment History' });

    // Check if already expanded by looking for visible job title input
    const jobTitleVisible = await this.page
      .locator('#jobTitle')
      .first()
      .isVisible();

    if (!jobTitleVisible) {
      await employmentHeader.click();
      await this.page.waitForTimeout(300); // Wait for animation
    }
  }

  /**
   * Skip the company step (proceed without company)
   */
  async skipCompanyStep(): Promise<void> {
    await this.submitButton.click();
  }

  /**
   * Submit the contact form (final step)
   *
   * Clicks the "Create Contact" button and waits for modal to close.
   *
   * @param waitForClose - Whether to wait for modal to close (default: true)
   * @param timeout - Maximum time to wait for submission (default: 15000)
   */
  async submitContact(
    waitForClose: boolean = true,
    timeout: number = 15000
  ): Promise<void> {
    await this.submitButton.click();

    if (waitForClose) {
      await this.waitForClose(timeout);
    }
  }

  // ============================================================================
  // Validation Methods
  // ============================================================================

  /**
   * Get all validation error messages currently displayed
   *
   * @returns Array of error message strings
   */
  async getValidationErrors(): Promise<string[]> {
    const errors: string[] = [];

    // Look for error messages in various locations
    // Form field errors (typically shown with role="alert")
    const alertElements = await this.page.locator('[role="alert"]').all();
    for (const alert of alertElements) {
      const text = await alert.textContent();
      if (text) {
        errors.push(text.trim());
      }
    }

    // Error messages styled with red text
    const errorTexts = await this.page
      .locator('.text-error-600, .text-destructive')
      .all();
    for (const errorEl of errorTexts) {
      const text = await errorEl.textContent();
      if (text && !errors.includes(text.trim())) {
        errors.push(text.trim());
      }
    }

    return errors;
  }

  /**
   * Check if a specific field has a validation error
   *
   * @param field - Field name to check
   * @returns True if the field has an error
   */
  async hasFieldError(
    field: 'firstName' | 'lastName' | 'emails' | 'phones'
  ): Promise<boolean> {
    const errorLocator = this.page.locator(
      `#${field}-error, [id="${field}-error"]`
    );
    return await errorLocator.isVisible();
  }

  /**
   * Get the error message for a specific field
   *
   * @param field - Field name to get error for
   * @returns Error message or null if no error
   */
  async getFieldError(
    field: 'firstName' | 'lastName' | 'emails' | 'phones'
  ): Promise<string | null> {
    const errorLocator = this.page.locator(
      `#${field}-error, [id="${field}-error"]`
    );
    const isVisible = await errorLocator.isVisible();

    if (isVisible) {
      return await errorLocator.textContent();
    }

    return null;
  }

  // ============================================================================
  // Complete Workflow Methods
  // ============================================================================

  /**
   * Complete the entire contact creation workflow
   *
   * Convenience method that handles all three steps.
   *
   * @param contactData - Contact information for Step 1
   * @param duplicateAction - How to handle duplicates in Step 2 (default: 'skip')
   * @param companyData - Optional company data for Step 3
   *
   * @example
   * ```typescript
   * await modal.completeWorkflow(
   *   { firstName: 'John', lastName: 'Doe', emails: [{ value: 'john@example.com' }] },
   *   'skip',
   *   { companyName: 'Acme Corp' }
   * );
   * ```
   */
  async completeWorkflow(
    contactData: ContactFormData,
    duplicateAction: DuplicateAction = 'skip',
    companyData?: CompanyFormData
  ): Promise<void> {
    // Step 1: Fill contact info
    await this.fillContactInfo(contactData);
    await this.proceedToDuplicateCheck();

    // Step 2: Handle duplicates
    await this.handleDuplicateCheck(duplicateAction);

    // Step 3: Fill company info (optional) and submit
    if (companyData) {
      await this.fillCompanyInfo(companyData);
    }

    await this.submitContact();
  }

  /**
   * Navigate back to the previous step
   *
   * @param timeout - Maximum time to wait for transition (default: 3000)
   */
  async goBack(timeout: number = 3000): Promise<void> {
    const currentStep = await this.getCurrentStep();

    if (currentStep === 1) {
      throw new Error('Cannot go back from Step 1');
    }

    await expect(this.backButton).toBeVisible();
    await this.backButton.click();

    // Wait for step to change
    const previousStep = (currentStep - 1) as WizardStep;
    await this.expectOnStep(previousStep, timeout);
  }

  // ============================================================================
  // State Query Methods
  // ============================================================================

  /**
   * Check if the form is currently submitting
   *
   * @returns True if the submit button shows loading state
   */
  async isSubmitting(): Promise<boolean> {
    // Check for "Creating..." or "Validating..." text on submit button
    const buttonText = await this.submitButton.textContent();
    return (
      buttonText?.includes('Creating') ||
      buttonText?.includes('Validating') ||
      buttonText?.includes('Saving') ||
      false
    );
  }

  /**
   * Wait for submission to complete
   *
   * @param timeout - Maximum time to wait (default: 15000)
   */
  async waitForSubmissionComplete(timeout: number = 15000): Promise<void> {
    // Wait for button to not show loading state
    await expect(this.submitButton).not.toContainText('Creating', { timeout });
    await expect(this.submitButton).not.toContainText('Validating', {
      timeout,
    });
  }

  /**
   * Get the current submit button text
   *
   * @returns Button text (e.g., "Next: Duplicate Check", "Create Contact")
   */
  async getSubmitButtonText(): Promise<string> {
    return (await this.submitButton.textContent()) || '';
  }
}
