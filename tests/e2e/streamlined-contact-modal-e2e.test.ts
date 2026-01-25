import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

// Playwright E2E tests for StreamlinedContactModal
// These tests simulate real user interactions with the contact creation workflow

test.describe('Streamlined Contact Modal E2E Tests', () => {
  let electronApp: any;
  let page: any;

  test.beforeAll(async () => {
    // Launch Electron app
    electronApp = await electron.launch({
      args: [path.join(PROJECT_ROOT, 'dist-electron/main/index.js')],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DEDUP_DUPLICATE_THRESHOLD: '85',
        DEDUP_AUTO_MERGE_THRESHOLD: '98',
      },
    });

    // Get the first window
    page = await electronApp.firstWindow();

    // Wait for app to be ready
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(2000); // Give services time to initialize
  });

  test.afterAll(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  test.describe('Roger Fedrer Contact Creation Workflow', () => {
    test('should successfully create Roger Fedrer when no duplicates exist', async () => {
      // Navigate to contacts page
      await page.click('text=Contacts');

      // Open add contact modal
      await page.click('button:has-text("Add Contact")');

      // Verify modal is open
      await expect(
        page.locator('[data-testid="streamlined-contact-modal"]')
      ).toBeVisible();

      // Fill in Roger Fedrer details
      await page.fill('input[name="firstName"]', 'Roger');
      await page.fill('input[name="lastName"]', 'Fedrer'); // Typo intentional
      await page.fill('input[name="email"]', 'roger.fedrer@example.com');
      await page.fill('input[name="jobTitle"]', 'Tennis Player');
      await page.fill('input[name="company"]', 'ATP');

      // Submit the form
      await page.click('button:has-text("Create Contact")');

      // Wait for processing
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 10000,
      });

      // Verify success - modal should close and contact should appear in list
      await expect(
        page.locator('[data-testid="streamlined-contact-modal"]')
      ).toBeHidden();

      // Check for success notification
      await expect(
        page.locator('text=Contact created successfully')
      ).toBeVisible({ timeout: 5000 });

      // Verify contact appears in the list
      await expect(page.locator('text=Roger Fedrer')).toBeVisible();
      await expect(page.locator('text=roger.fedrer@example.com')).toBeVisible();
      await expect(page.locator('text=Tennis Player')).toBeVisible();
    });

    test('should detect Roger Fedrer vs Roger Federer duplicate and show merge dialog', async () => {
      // First, create Roger Federer (correct spelling)
      await page.click('button:has-text("Add Contact")');
      await page.fill('input[name="firstName"]', 'Roger');
      await page.fill('input[name="lastName"]', 'Federer');
      await page.fill('input[name="email"]', 'roger.federer@atp.com');
      await page.fill('input[name="jobTitle"]', 'Tennis Player');
      await page.fill('input[name="company"]', 'ATP');
      await page.click('button:has-text("Create Contact")');

      // Wait for first contact to be created
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
      });
      await expect(page.locator('text=Roger Federer')).toBeVisible();

      // Now try to create Roger Fedrer (typo)
      await page.click('button:has-text("Add Contact")');
      await page.fill('input[name="firstName"]', 'Roger');
      await page.fill('input[name="lastName"]', 'Fedrer'); // Typo
      await page.fill('input[name="email"]', 'roger.fedrer@example.com');
      await page.fill('input[name="jobTitle"]', 'Tennis Player');
      await page.fill('input[name="company"]', 'ATP');

      // Submit the form
      await page.click('button:has-text("Create Contact")');

      // Should show merge dialog for duplicate detection
      await expect(
        page.locator('[data-testid="streamlined-merge-dialog"]')
      ).toBeVisible({ timeout: 10000 });

      // Verify duplicate information is shown
      await expect(page.locator('text=Possible duplicate found')).toBeVisible();
      await expect(page.locator('text=Roger Federer')).toBeVisible(); // Existing contact
      await expect(page.locator('text=97%')).toBeVisible(); // Confidence score

      // Verify merge options are available
      await expect(
        page.locator('button:has-text("Merge Contacts")')
      ).toBeVisible();
      await expect(
        page.locator('button:has-text("Create Anyway")')
      ).toBeVisible();
      await expect(page.locator('button:has-text("Cancel")')).toBeVisible();
    });

    test('should allow user to merge Roger Fedrer with Roger Federer', async () => {
      // Setup: Ensure Roger Federer exists
      await page.click('button:has-text("Add Contact")');
      await page.fill('input[name="firstName"]', 'Roger');
      await page.fill('input[name="lastName"]', 'Federer');
      await page.fill('input[name="email"]', 'roger.federer@atp.com');
      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
      });

      // Try to create Roger Fedrer
      await page.click('button:has-text("Add Contact")');
      await page.fill('input[name="firstName"]', 'Roger');
      await page.fill('input[name="lastName"]', 'Fedrer');
      await page.fill('input[name="email"]', 'roger.fedrer@example.com');
      await page.fill('input[name="jobTitle"]', 'Professional Tennis Player');
      await page.click('button:has-text("Create Contact")');

      // Wait for merge dialog
      await expect(
        page.locator('[data-testid="streamlined-merge-dialog"]')
      ).toBeVisible();

      // Choose to merge
      await page.click('button:has-text("Merge Contacts")');

      // Verify merge interface is shown
      await expect(page.locator('text=Merging contacts')).toBeVisible();

      // Verify both sets of data are displayed for selection
      await expect(page.locator('text=roger.federer@atp.com')).toBeVisible();
      await expect(page.locator('text=roger.fedrer@example.com')).toBeVisible();

      // Select the correct last name
      await page.click('input[value="Federer"]');

      // Select primary email
      await page.click('input[value="roger.federer@atp.com"]');

      // Merge additional email
      await page.check(
        'input[type="checkbox"][value="roger.fedrer@example.com"]'
      );

      // Select the more detailed job title
      await page.click('input[value="Professional Tennis Player"]');

      // Complete the merge
      await page.click('button:has-text("Complete Merge")');

      // Wait for processing
      await page.waitForSelector('button:has-text("Merging...")', {
        state: 'hidden',
      });

      // Verify merged contact
      await expect(page.locator('text=Roger Federer')).toBeVisible();
      await expect(
        page.locator('text=Professional Tennis Player')
      ).toBeVisible();

      // Verify both emails are present
      await page.click('text=Roger Federer'); // Open contact details
      await expect(page.locator('text=roger.federer@atp.com')).toBeVisible();
      await expect(page.locator('text=roger.fedrer@example.com')).toBeVisible();
    });

    test('should allow user to create Roger Fedrer anyway despite duplicate', async () => {
      // Setup: Ensure Roger Federer exists
      await page.click('button:has-text("Add Contact")');
      await page.fill('input[name="firstName"]', 'Roger');
      await page.fill('input[name="lastName"]', 'Federer');
      await page.fill('input[name="email"]', 'roger.federer@atp.com');
      await page.click('button:has-text("Create Contact")');
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
      });

      // Try to create Roger Fedrer
      await page.click('button:has-text("Add Contact")');
      await page.fill('input[name="firstName"]', 'Roger');
      await page.fill('input[name="lastName"]', 'Fedrer');
      await page.fill('input[name="email"]', 'roger.fedrer@example.com');
      await page.click('button:has-text("Create Contact")');

      // Wait for merge dialog
      await expect(
        page.locator('[data-testid="streamlined-merge-dialog"]')
      ).toBeVisible();

      // Choose to create anyway
      await page.click('button:has-text("Create Anyway")');

      // Wait for processing
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
      });

      // Verify both contacts exist
      await expect(page.locator('text=Roger Federer')).toBeVisible();
      await expect(page.locator('text=Roger Fedrer')).toBeVisible();

      // Verify they are separate entries
      const contactEntries = await page
        .locator('[data-testid="contact-list-item"]')
        .count();
      expect(contactEntries).toBeGreaterThanOrEqual(2);
    });

    test('should handle confirmation dialog in background mode', async () => {
      // Navigate to settings to enable background mode
      await page.click('text=Settings');
      await page.check('input[name="backgroundMode"]');
      await page.click('button:has-text("Save Settings")');

      // Go back to contacts
      await page.click('text=Contacts');

      // Create contact - should show confirmation with timer
      await page.click('button:has-text("Add Contact")');
      await page.fill('input[name="firstName"]', 'Roger');
      await page.fill('input[name="lastName"]', 'Fedrer');
      await page.fill('input[name="email"]', 'roger.fedrer@background.com');

      // Enable background mode for this contact
      await page.check('input[name="backgroundMode"]');

      await page.click('button:has-text("Create Contact")');

      // Should show confirmation dialog with countdown
      await expect(
        page.locator('[data-testid="streamlined-confirmation-dialog"]')
      ).toBeVisible();
      await expect(page.locator('text=Creating in')).toBeVisible();
      await expect(page.locator('text=5')).toBeVisible(); // Countdown starts at 5

      // Wait for countdown to reach 3
      await expect(page.locator('text=3')).toBeVisible({ timeout: 3000 });

      // User can proceed early
      await page.click('button:has-text("Proceed Now")');

      // Contact should be created
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
      });
      await expect(page.locator('text=Roger Fedrer')).toBeVisible();
    });

    test('should auto-extract company from email domain', async () => {
      await page.click('button:has-text("Add Contact")');
      await page.fill('input[name="firstName"]', 'John');
      await page.fill('input[name="lastName"]', 'Doe');
      await page.fill('input[name="email"]', 'john.doe@google.com');

      // Don't fill company field - should be auto-extracted

      await page.click('button:has-text("Create Contact")');

      // Wait for processing
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
      });

      // Verify contact was created with extracted company
      await page.click('text=John Doe'); // Open contact details
      await expect(page.locator('text=Google')).toBeVisible(); // Company was extracted
    });
  });

  test.describe('Error Handling E2E', () => {
    test('should show validation errors for invalid input', async () => {
      await page.click('button:has-text("Add Contact")');

      // Try to submit with empty required fields
      await page.click('button:has-text("Create Contact")');

      // Should show validation errors
      await expect(page.locator('text=First name is required')).toBeVisible();
      await expect(page.locator('text=Last name is required')).toBeVisible();

      // Fill invalid email
      await page.fill('input[name="firstName"]', 'Test');
      await page.fill('input[name="lastName"]', 'User');
      await page.fill('input[name="email"]', 'invalid-email');

      await page.click('button:has-text("Create Contact")');

      // Should show email validation error
      await expect(page.locator('text=Invalid email format')).toBeVisible();
    });

    test('should handle network/service errors gracefully', async () => {
      // Simulate network error by intercepting API calls
      await page.route('**/contact:streamlined:create', (route) => {
        route.abort('failed');
      });

      await page.click('button:has-text("Add Contact")');
      await page.fill('input[name="firstName"]', 'Test');
      await page.fill('input[name="lastName"]', 'Network');
      await page.fill('input[name="email"]', 'test@network.com');

      await page.click('button:has-text("Create Contact")');

      // Should show error message
      await expect(page.locator('text=Failed to create contact')).toBeVisible();

      // Modal should still be open for retry
      await expect(
        page.locator('[data-testid="streamlined-contact-modal"]')
      ).toBeVisible();
    });

    test('should handle special characters and international names', async () => {
      await page.click('button:has-text("Add Contact")');

      // Enter international name with special characters
      await page.fill('input[name="firstName"]', 'José María');
      await page.fill('input[name="lastName"]', 'García-Rodríguez');
      await page.fill('input[name="email"]', 'jose.garcia@empresa.es');
      await page.fill('input[name="company"]', 'Empresa Española S.L.');

      await page.click('button:has-text("Create Contact")');

      // Wait for processing
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
      });

      // Verify contact was created correctly
      await expect(
        page.locator('text=José María García-Rodríguez')
      ).toBeVisible();
      await expect(page.locator('text=jose.garcia@empresa.es')).toBeVisible();
      await expect(page.locator('text=Empresa Española S.L.')).toBeVisible();
    });
  });

  test.describe('Advanced Features E2E', () => {
    test('should handle multiple emails and phones', async () => {
      await page.click('button:has-text("Add Contact")');

      // Fill basic info
      await page.fill('input[name="firstName"]', 'Multi');
      await page.fill('input[name="lastName"]', 'Contact');

      // Show advanced options
      await page.click('button:has-text("Show Advanced Options")');

      // Add multiple emails
      await page.fill('input[name="email-0"]', 'multi.contact@work.com');
      await page.check('input[name="email-0-primary"]');

      await page.click('button:has-text("Add Email")');
      await page.fill('input[name="email-1"]', 'multi.contact@personal.com');

      // Add multiple phones
      await page.fill('input[name="phone-0"]', '+1 555 123 4567');
      await page.select('select[name="phone-0-type"]', 'work');
      await page.check('input[name="phone-0-primary"]');

      await page.click('button:has-text("Add Phone")');
      await page.fill('input[name="phone-1"]', '+1 555 987 6543');
      await page.select('select[name="phone-1-type"]', 'mobile');

      await page.click('button:has-text("Create Contact")');

      // Wait for processing
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
      });

      // Verify contact details
      await page.click('text=Multi Contact');
      await expect(page.locator('text=multi.contact@work.com')).toBeVisible();
      await expect(
        page.locator('text=multi.contact@personal.com')
      ).toBeVisible();
      await expect(page.locator('text=+1 555 123 4567')).toBeVisible();
      await expect(page.locator('text=+1 555 987 6543')).toBeVisible();
    });

    test('should handle LinkedIn URL validation and extraction', async () => {
      await page.click('button:has-text("Add Contact")');

      await page.fill('input[name="firstName"]', 'LinkedIn');
      await page.fill('input[name="lastName"]', 'User');
      await page.fill('input[name="email"]', 'linkedin@example.com');

      // Show advanced options
      await page.click('button:has-text("Show Advanced Options")');

      // Add LinkedIn URL
      await page.fill(
        'input[name="linkedinUrl"]',
        'https://linkedin.com/in/linkedin-user'
      );

      await page.click('button:has-text("Create Contact")');

      // Wait for processing
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
      });

      // Verify LinkedIn URL is saved
      await page.click('text=LinkedIn User');
      await expect(
        page.locator('a[href="https://linkedin.com/in/linkedin-user"]')
      ).toBeVisible();
    });

    test('should handle notes and additional context', async () => {
      await page.click('button:has-text("Add Contact")');

      await page.fill('input[name="firstName"]', 'Notable');
      await page.fill('input[name="lastName"]', 'Person');
      await page.fill('input[name="email"]', 'notable@example.com');

      // Show advanced options
      await page.click('button:has-text("Show Advanced Options")');

      // Add notes
      const notes =
        'Met at tennis tournament. Very knowledgeable about professional tennis. Potential collaboration opportunity.';
      await page.fill('textarea[name="notes"]', notes);

      await page.click('button:has-text("Create Contact")');

      // Wait for processing
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
      });

      // Verify notes are saved
      await page.click('text=Notable Person');
      await expect(page.locator('text=Met at tennis tournament')).toBeVisible();
      await expect(
        page.locator('text=collaboration opportunity')
      ).toBeVisible();
    });
  });

  test.describe('Performance and Reliability E2E', () => {
    test('should handle rapid consecutive contact creation', async () => {
      const contacts = [
        { firstName: 'Rapid', lastName: 'One', email: 'rapid1@example.com' },
        { firstName: 'Rapid', lastName: 'Two', email: 'rapid2@example.com' },
        { firstName: 'Rapid', lastName: 'Three', email: 'rapid3@example.com' },
      ];

      for (const contact of contacts) {
        await page.click('button:has-text("Add Contact")');
        await page.fill('input[name="firstName"]', contact.firstName);
        await page.fill('input[name="lastName"]', contact.lastName);
        await page.fill('input[name="email"]', contact.email);
        await page.click('button:has-text("Create Contact")');

        // Wait for this contact to be created before creating next
        await page.waitForSelector('button:has-text("Creating...")', {
          state: 'hidden',
        });
      }

      // Verify all contacts were created
      for (const contact of contacts) {
        await expect(
          page.locator(`text=${contact.firstName} ${contact.lastName}`)
        ).toBeVisible();
      }
    });

    test('should maintain state during long operations', async () => {
      await page.click('button:has-text("Add Contact")');

      // Fill form
      await page.fill('input[name="firstName"]', 'Long');
      await page.fill('input[name="lastName"]', 'Operation');
      await page.fill('input[name="email"]', 'long@example.com');

      // Show advanced options and fill additional data
      await page.click('button:has-text("Show Advanced Options")');
      await page.fill('input[name="jobTitle"]', 'Long Operation Specialist');
      await page.fill('input[name="company"]', 'Long Operations Inc.');
      await page.fill(
        'textarea[name="notes"]',
        'This is a test of long operation handling.'
      );

      // Submit
      await page.click('button:has-text("Create Contact")');

      // Verify loading state is maintained
      await expect(
        page.locator('button:has-text("Creating...")')
      ).toBeVisible();

      // Wait for completion with extended timeout
      await page.waitForSelector('button:has-text("Creating...")', {
        state: 'hidden',
        timeout: 30000,
      });

      // Verify all data was preserved and saved
      await page.click('text=Long Operation');
      await expect(
        page.locator('text=Long Operation Specialist')
      ).toBeVisible();
      await expect(page.locator('text=Long Operations Inc.')).toBeVisible();
      await expect(
        page.locator('text=This is a test of long operation handling')
      ).toBeVisible();
    });
  });
});
