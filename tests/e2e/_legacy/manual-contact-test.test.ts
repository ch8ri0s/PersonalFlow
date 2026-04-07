import { test, expect, chromium } from '@playwright/test';
import { spawn, ChildProcess } from 'child_process';

let devServer: ChildProcess | null = null;

test.describe('Manual Contact CRUD Test', () => {
  test.beforeAll(async () => {
    console.log('Starting dev server manually...');

    // Start dev server
    devServer = spawn('npm', ['run', 'dev'], {
      stdio: 'pipe',
      shell: true,
      detached: false,
    });

    if (devServer.stdout) {
      devServer.stdout.on('data', (data) => {
        console.log('Dev server:', data.toString());
      });
    }

    if (devServer.stderr) {
      devServer.stderr.on('data', (data) => {
        console.error('Dev server error:', data.toString());
      });
    }

    // Wait for server to start
    console.log('Waiting for server to start...');
    await new Promise((resolve) => setTimeout(resolve, 15000));
  });

  test.afterAll(async () => {
    if (devServer) {
      console.log('Stopping dev server...');
      devServer.kill('SIGTERM');

      // Wait for graceful shutdown
      await new Promise<void>((resolve) => {
        if (!devServer) {
          resolve();
          return;
        }

        devServer.on('close', () => {
          console.log('Dev server stopped');
          resolve();
        });

        // Force kill after 5 seconds
        setTimeout(() => {
          if (devServer && !devServer.killed) {
            devServer.kill('SIGKILL');
            console.log('Dev server force killed');
          }
          resolve();
        }, 5000);
      });
    }
  });

  test('should create a contact successfully', async () => {
    const browser = await chromium.launch({ headless: false });
    const context = await browser.newContext();
    const page = await context.newPage();

    // Listen to console messages
    page.on('console', (msg) => {
      console.log('Browser console:', msg.type(), msg.text());
    });

    try {
      // Inject mock API BEFORE the app loads to catch all API calls
      await page.addInitScript(() => {
        let contactId = 1;
        let contacts: any[] = [];

        (window as any).api = {
          invoke: async (channel: string, ...args: any[]) => {
            console.log('Mock API call:', channel, args);

            if (channel === 'entity:getByType') {
              return { success: true, data: contacts };
            }

            if (channel === 'entity:create') {
              const contactData = args[0];
              const newContact = {
                id: `contact_${contactId++}`,
                first_name: contactData.first_name,
                last_name: contactData.last_name,
                emails: contactData.emails || [],
                phones: contactData.phones || [],
                company: contactData.company || '',
                description: contactData.description || '',
                linkedin_link: contactData.linkedin_link || '',
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              };
              contacts.push(newContact);
              console.log('Created contact:', newContact);
              return { success: true, data: newContact };
            }

            if (channel === 'entity:update') {
              const [contactId, updateData] = args;
              const contactIndex = contacts.findIndex(
                (c) => c.id === contactId
              );
              if (contactIndex !== -1) {
                contacts[contactIndex] = {
                  ...contacts[contactIndex],
                  ...updateData,
                };
                return { success: true, data: contacts[contactIndex] };
              }
              return { success: false, error: 'Contact not found' };
            }

            return { success: false, error: 'Unknown channel' };
          },
        };
        console.log('Mock API initialized via addInitScript');
      });

      console.log('Navigating to app...');
      await page.goto('http://localhost:3003', { timeout: 30000 });

      // Wait for app to load
      await page.waitForSelector('#root', { timeout: 15000 });
      console.log('App loaded with mock API');

      // Navigate to contacts
      await page.goto('http://localhost:3003/contacts');
      await page.waitForSelector('h1:has-text("Contacts")', { timeout: 10000 });
      console.log('Contacts page loaded');

      // Create contact
      const testContact = {
        firstName: `Test${Date.now()}`,
        lastName: `Contact${Math.floor(Math.random() * 1000)}`,
      };

      console.log('Creating contact:', testContact);

      // Take screenshot before opening modal
      await page.screenshot({ path: 'test-results/before-modal.png' });

      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
      console.log('Modal opened');

      // Take screenshot of modal
      await page.screenshot({ path: 'test-results/modal-opened.png' });

      await page.fill('#firstName', testContact.firstName);
      await page.fill('#lastName', testContact.lastName);
      console.log('Form filled');

      // Take screenshot of filled form
      await page.screenshot({ path: 'test-results/form-filled.png' });

      // Wait a bit to ensure form is ready
      await page.waitForTimeout(1000);

      // Click submit and wait for response
      await page.click('[role="dialog"] button[type="submit"]');
      console.log('Submit clicked');

      // Wait for either modal to close or error to appear
      try {
        await page.waitForSelector('[role="dialog"]', {
          state: 'hidden',
          timeout: 8000,
        });
        console.log('Modal closed successfully');
      } catch (error) {
        console.log('Modal did not close, checking for errors...');
        await page.screenshot({ path: 'test-results/submit-error.png' });

        // Check if there are any error messages
        const errorMessages = await page
          .locator('.error, [role="alert"], .text-destructive')
          .count();
        console.log('Error messages found:', errorMessages);

        if (errorMessages > 0) {
          const errorText = await page
            .locator('.error, [role="alert"], .text-destructive')
            .first()
            .textContent();
          console.log('Error message:', errorText);
        }

        // Try to close the modal manually and continue
        await page
          .click(
            '[role="dialog"] button:has-text("Cancel"), [role="dialog"] .close-button, [role="dialog"] [aria-label="Close"]'
          )
          .catch(() => {});
      }

      // Take screenshot after submission
      await page.screenshot({ path: 'test-results/after-submit.png' });

      // Wait a bit for the UI to update
      await page.waitForTimeout(2000);

      // Force a page refresh to trigger contact reload
      console.log('Refreshing contacts list...');
      await page.reload();
      await page.waitForSelector('h1:has-text("Contacts")', { timeout: 10000 });

      // Wait a bit more for data to load
      await page.waitForTimeout(1000);

      // Take screenshot after reload
      await page.screenshot({ path: 'test-results/after-reload.png' });

      // Check the contacts list
      const contactName = `${testContact.firstName} ${testContact.lastName}`;
      console.log('Looking for contact:', contactName);

      // Take final screenshot
      await page.screenshot({ path: 'test-results/final-contacts-list.png' });

      // Try multiple ways to find the contact
      const contactFound =
        (await page.locator(`text=${contactName}`).count()) > 0;
      console.log('Contact found in list:', contactFound);

      if (!contactFound) {
        // Check if we can find it by first name or last name separately
        const firstNameFound =
          (await page.locator(`text=${testContact.firstName}`).count()) > 0;
        const lastNameFound =
          (await page.locator(`text=${testContact.lastName}`).count()) > 0;
        console.log(
          'First name found:',
          firstNameFound,
          'Last name found:',
          lastNameFound
        );

        // Get all text content on the page to debug
        const pageText = await page.locator('body').textContent();
        console.log(
          'Page contains firstName?',
          pageText?.includes(testContact.firstName)
        );
        console.log(
          'Page contains lastName?',
          pageText?.includes(testContact.lastName)
        );
      }

      await expect(page.locator(`text=${contactName}`)).toBeVisible();
      console.log('Contact created successfully:', contactName);
    } finally {
      await browser.close();
    }
  });
});
