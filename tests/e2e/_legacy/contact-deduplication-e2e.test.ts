/**
 * End-to-End test for complete contact deduplication workflow
 * Tests the Roger Fedrer -> Roger Federer scenario and full user journey
 */

import { test, expect } from '@playwright/test';
import { Page } from '@playwright/test';

// Test data
const existingContact = {
  firstName: 'Roger',
  lastName: 'Federer',
  email: 'roger@federer.com',
  phone: '+1234567890',
  company: 'Tennis Pro',
};

const duplicateContact = {
  firstName: 'Roger',
  lastName: 'Fedrer', // Typo: missing 'e' - should be caught as duplicate
  email: 'roger.fedrer@test.com',
  phone: '+1234567891',
  company: 'Tennis Academy',
};

/**
 * Helper to create a contact through the UI
 */
async function createContactThroughUI(
  page: Page,
  contactData: typeof existingContact
) {
  console.log(
    `Creating contact: ${contactData.firstName} ${contactData.lastName}`
  );

  // Click the "Add Contact" button
  await page.click('[data-testid="add-contact-button"]');

  // Wait for the contact modal to appear
  await page.waitForSelector('[data-testid="contact-modal"]', {
    state: 'visible',
  });

  // Fill in the contact form
  await page.fill('[data-testid="first-name-input"]', contactData.firstName);
  await page.fill('[data-testid="last-name-input"]', contactData.lastName);

  if (contactData.email) {
    await page.fill('[data-testid="email-input"]', contactData.email);
  }

  if (contactData.phone) {
    await page.fill('[data-testid="phone-input"]', contactData.phone);
  }

  if (contactData.company) {
    await page.fill('[data-testid="company-input"]', contactData.company);
  }

  // Submit the form
  await page.click('[data-testid="save-contact-button"]');
}

/**
 * Helper to wait for and verify duplicate detection modal
 */
async function verifyDuplicateDetection(
  page: Page,
  expectedDuplicate: string,
  expectedConfidence: number
) {
  console.log(`Verifying duplicate detection for: ${expectedDuplicate}`);

  // Wait for duplicate detection modal to appear
  await page.waitForSelector('[data-testid="duplicate-detection-modal"]', {
    state: 'visible',
    timeout: 10000,
  });

  // Verify the duplicate is shown
  const duplicatesList = page.locator(
    '[data-testid="possible-duplicates-list"]'
  );
  await expect(duplicatesList).toBeVisible();

  // Check that the expected duplicate is in the list
  const duplicateItem = duplicatesList.locator(`text="${expectedDuplicate}"`);
  await expect(duplicateItem).toBeVisible();

  // Verify confidence level is displayed and meets threshold
  const confidenceText = page.locator('[data-testid="duplicate-confidence"]');
  await expect(confidenceText).toBeVisible();

  const confidenceValue = await confidenceText.textContent();
  const confidence = parseInt(confidenceValue?.match(/(\d+)%/)?.[1] || '0');
  expect(confidence).toBeGreaterThanOrEqual(expectedConfidence);

  console.log(
    `✅ Duplicate detected with ${confidence}% confidence (expected: ≥${expectedConfidence}%)`
  );
}

/**
 * Helper to handle duplicate detection decision
 */
async function handleDuplicateDecision(
  page: Page,
  action: 'merge' | 'skip' | 'proceed'
) {
  console.log(`Handling duplicate decision: ${action}`);

  switch (action) {
    case 'merge':
      await page.click('[data-testid="merge-duplicate-button"]');
      break;
    case 'skip':
      await page.click('[data-testid="skip-duplicate-button"]');
      break;
    case 'proceed':
      await page.click('[data-testid="proceed-anyway-button"]');
      break;
  }
}

/**
 * Helper to verify contact exists in the contacts list
 */
async function verifyContactInList(
  page: Page,
  firstName: string,
  lastName: string
) {
  console.log(`Verifying contact exists: ${firstName} ${lastName}`);

  // Navigate to contacts page if not already there
  await page.goto('/contacts');

  // Wait for contacts list to load
  await page.waitForSelector('[data-testid="contacts-list"]', {
    state: 'visible',
  });

  // Look for the contact in the list
  const contactItem = page.locator(
    `[data-testid="contact-item"]:has-text("${firstName} ${lastName}")`
  );
  await expect(contactItem).toBeVisible();

  console.log(`✅ Contact found in list: ${firstName} ${lastName}`);
}

test.describe('Contact Deduplication E2E', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to the PersonalFlow application
    await page.goto('/');

    // Wait for application to load
    await page.waitForSelector('[data-testid="app-loaded"]', {
      state: 'visible',
      timeout: 15000,
    });

    // Clear any existing test data
    // Note: In a real test, you might want to use a test database
    console.log('Application loaded, ready for testing');
  });

  test('should detect Roger Fedrer as duplicate of Roger Federer', async ({
    page,
  }) => {
    console.log('=== E2E Test: Roger Fedrer Duplicate Detection ===');

    // Step 1: Create the original contact (Roger Federer)
    await createContactThroughUI(page, existingContact);

    // Wait for contact creation success
    await page.waitForSelector('[data-testid="contact-created-toast"]', {
      state: 'visible',
      timeout: 5000,
    });
    console.log('✅ Original contact created: Roger Federer');

    // Step 2: Try to create the duplicate contact (Roger Fedrer)
    await createContactThroughUI(page, duplicateContact);

    // Step 3: Verify duplicate detection modal appears
    await verifyDuplicateDetection(page, 'Roger Federer', 90);

    // Step 4: Check that the reasoning mentions fuzzy matching
    const reasoningText = page.locator('[data-testid="duplicate-reasoning"]');
    await expect(reasoningText).toBeVisible();

    const reasoning = await reasoningText.textContent();
    expect(reasoning).toContain('fuzzy');

    console.log(`✅ Fuzzy matching reasoning displayed: ${reasoning}`);

    // Step 5: Proceed anyway to create as separate contact
    await handleDuplicateDecision(page, 'proceed');

    // Step 6: Wait for contact creation
    await page.waitForSelector('[data-testid="contact-created-toast"]', {
      state: 'visible',
      timeout: 5000,
    });

    // Step 7: Verify both contacts exist in the system
    await verifyContactInList(page, 'Roger', 'Federer');
    await verifyContactInList(page, 'Roger', 'Fedrer');

    console.log('✅ Both contacts exist separately as expected');
    console.log(
      '✅ E2E Test completed successfully - duplicate detection working!'
    );
  });

  test('should auto-merge with very high confidence duplicates', async ({
    page,
  }) => {
    console.log('=== E2E Test: Auto-merge High Confidence Duplicates ===');

    // Create original contact
    await createContactThroughUI(page, existingContact);
    await page.waitForSelector('[data-testid="contact-created-toast"]', {
      state: 'visible',
    });

    // Try to create exact duplicate (should trigger auto-merge)
    const exactDuplicate = {
      ...existingContact,
      email: existingContact.email, // Exact same email should trigger high confidence
    };

    await createContactThroughUI(page, exactDuplicate);

    // Should see auto-merge notification instead of duplicate modal
    await page.waitForSelector('[data-testid="auto-merge-notification"]', {
      state: 'visible',
      timeout: 5000,
    });

    const mergeNotification = await page
      .locator('[data-testid="auto-merge-notification"]')
      .textContent();
    expect(mergeNotification).toContain('automatically merged');

    console.log('✅ Auto-merge notification displayed');

    // Verify only one contact exists (merged)
    await page.goto('/contacts');
    await page.waitForSelector('[data-testid="contacts-list"]', {
      state: 'visible',
    });

    const rogersCount = await page
      .locator(`[data-testid="contact-item"]:has-text("Roger")`)
      .count();
    expect(rogersCount).toBe(1);

    console.log('✅ Auto-merge completed - only one Roger contact exists');
  });

  test('should handle multiple similar contacts correctly', async ({
    page,
  }) => {
    console.log('=== E2E Test: Multiple Similar Contacts ===');

    // Create multiple similar contacts
    const contacts = [
      { firstName: 'Roger', lastName: 'Federer', email: 'roger1@federer.com' },
      { firstName: 'Roger', lastName: 'Federrer', email: 'roger2@federer.com' }, // Different typo
      { firstName: 'Rodger', lastName: 'Federer', email: 'rodger@federer.com' }, // First name typo
    ];

    // Create the first contact
    await createContactThroughUI(page, contacts[0]);
    await page.waitForSelector('[data-testid="contact-created-toast"]', {
      state: 'visible',
    });

    // Create the second contact - should detect duplicate
    await createContactThroughUI(page, contacts[1]);
    await verifyDuplicateDetection(page, 'Roger Federer', 80);

    // Proceed to create as separate contact
    await handleDuplicateDecision(page, 'proceed');
    await page.waitForSelector('[data-testid="contact-created-toast"]', {
      state: 'visible',
    });

    // Create the third contact - should detect multiple duplicates
    await createContactThroughUI(page, contacts[2]);

    // Verify multiple duplicates are shown
    await page.waitForSelector('[data-testid="duplicate-detection-modal"]', {
      state: 'visible',
    });

    const duplicatesList = page.locator(
      '[data-testid="possible-duplicates-list"]'
    );
    const duplicatesCount = await duplicatesList
      .locator('[data-testid="duplicate-item"]')
      .count();
    expect(duplicatesCount).toBeGreaterThanOrEqual(2);

    console.log(
      `✅ Multiple duplicates detected: ${duplicatesCount} similar contacts found`
    );

    // Verify duplicates are sorted by confidence (highest first)
    const confidenceElements = duplicatesList.locator(
      '[data-testid="duplicate-confidence"]'
    );
    const confidences = await confidenceElements.allTextContents();

    const confidenceValues = confidences.map((text) => {
      const match = text.match(/(\d+)%/);
      return match ? parseInt(match[1]) : 0;
    });

    // Check that confidences are in descending order
    for (let i = 1; i < confidenceValues.length; i++) {
      expect(confidenceValues[i - 1]).toBeGreaterThanOrEqual(
        confidenceValues[i]
      );
    }

    console.log(
      `✅ Duplicates sorted by confidence: ${confidenceValues.join('%, ')}%`
    );
  });

  test('should work without deduplication service (fallback mode)', async ({
    page,
  }) => {
    console.log('=== E2E Test: Fallback Mode (No Deduplication Service) ===');

    // This test simulates when the deduplication service is not available
    // The workflow should fall back to basic duplicate checking

    // Inject script to disable deduplication service
    await page.addInitScript(() => {
      (window as any).DISABLE_DEDUPLICATION_SERVICE = true;
    });

    // Reload to apply the script
    await page.reload();
    await page.waitForSelector('[data-testid="app-loaded"]', {
      state: 'visible',
    });

    // Create a contact - should work without deduplication
    await createContactThroughUI(page, existingContact);
    await page.waitForSelector('[data-testid="contact-created-toast"]', {
      state: 'visible',
    });

    // Try to create potential duplicate - should either use basic check or skip
    await createContactThroughUI(page, duplicateContact);

    // Should either show basic duplicate detection or create without detection
    // The important thing is that it doesn't crash
    const contactCreated = await page
      .waitForSelector('[data-testid="contact-created-toast"]', {
        state: 'visible',
        timeout: 10000,
      })
      .catch(() => null);

    if (contactCreated) {
      console.log(
        '✅ Contact created successfully without deduplication service'
      );
    } else {
      // Check if basic duplicate detection modal appeared
      const basicDuplicateModal = await page
        .locator('[data-testid="basic-duplicate-modal"]')
        .isVisible();
      if (basicDuplicateModal) {
        console.log('✅ Basic duplicate detection working as fallback');
        await handleDuplicateDecision(page, 'proceed');
        await page.waitForSelector('[data-testid="contact-created-toast"]', {
          state: 'visible',
        });
      }
    }

    // Verify contact was created
    await verifyContactInList(page, 'Roger', 'Fedrer');
    console.log('✅ Fallback mode working correctly');
  });
});
