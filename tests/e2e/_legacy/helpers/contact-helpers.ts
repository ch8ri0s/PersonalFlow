import { expect, _electron as electron } from '@playwright/test';
import path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

/**
 * Helper utilities for Contact E2E tests
 */

export interface TestContact {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  organization?: string;
  jobTitle?: string;
}

export const defaultTestContact: TestContact = {
  firstName: 'Test',
  lastName: 'User',
  email: 'test.user@example.com',
  phone: '+1-555-0123',
  organization: 'Test Corp',
  jobTitle: 'Software Tester',
};

/**
 * Launch Electron app - connects to running dev server from global setup
 */
export const launchElectronApp = async () => {
  try {
    // The dev server should already be running from global setup
    // We'll connect to the Electron app that's part of the dev server
    console.log('Connecting to running Electron dev server...');

    // In dev mode, the Electron app should be running as part of npm run dev
    // We need to connect to it instead of launching a new instance
    const electronApp = await electron.launch({
      args: ['.'], // Launch from current directory (dev mode)
      env: {
        ...process.env,
        NODE_ENV: 'development',
        TESTING: 'true',
        // Disable problematic services that might cause startup issues
        DISABLE_AI_SERVICES: 'true',
        DISABLE_KNOWLEDGE_GRAPH: 'true',
      },
      timeout: 30000,
    });

    // Wait for the main window to be available
    let mainWindow;
    let attempts = 0;
    const maxAttempts = 20;

    while (attempts < maxAttempts) {
      try {
        const windows = electronApp.windows();

        if (windows.length > 0) {
          // Find the main app window (not DevTools)
          for (const window of windows) {
            try {
              const url = window.url();
              const title = await window.title();

              // Skip DevTools windows
              if (url.includes('devtools://') || title === 'DevTools') {
                continue;
              }

              // Look for localhost URL (dev server) or main app window
              if (
                url.includes('localhost') ||
                url.includes('file://') ||
                title.includes('PersonalFlow')
              ) {
                mainWindow = window;
                break;
              }
            } catch (error) {
              // Window might not be ready yet, continue
            }
          }

          if (mainWindow) break;

          // Fallback: use first non-DevTools window
          const nonDevToolsWindows = windows.filter((w) => {
            try {
              return !w.url().includes('devtools://');
            } catch {
              return true; // Include if we can't check URL
            }
          });

          if (nonDevToolsWindows.length > 0) {
            mainWindow = nonDevToolsWindows[0];
            break;
          }
        }

        await new Promise((resolve) => setTimeout(resolve, 1000));
        attempts++;
      } catch (error) {
        console.warn('Error checking windows:', error.message);
        attempts++;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    if (!mainWindow) {
      // Try to get any available window as last resort
      const windows = electronApp.windows();
      if (windows.length > 0) {
        mainWindow = windows[0];
        console.warn('Using first available window as fallback');
      } else {
        throw new Error('Could not find any application window');
      }
    }

    // Store the main window reference
    (electronApp as any).mainWindow = mainWindow;

    return electronApp;
  } catch (error) {
    console.error('Failed to connect to Electron app:', error);
    throw error;
  }
};

/**
 * Get the main application window from the Electron app
 */
export const getMainWindow = async (electronApp: any) => {
  // Check if we already stored the main window
  if ((electronApp as any).mainWindow) {
    return (electronApp as any).mainWindow;
  }

  // Otherwise, try to find it again
  const windows = electronApp.windows();
  for (const window of windows) {
    try {
      const url = window.url();
      if (!url.includes('devtools://')) {
        return window;
      }
    } catch (error) {
      // Continue to next window
    }
  }

  // Fall back to firstWindow if nothing else works
  return electronApp.firstWindow();
};

/**
 * Wait for the app to be fully loaded and ready
 */
export const waitForAppReady = async (window: any, timeout: number = 15000) => {
  await window.waitForLoadState('domcontentloaded');

  // Wait for React app to mount and render
  await window.waitForTimeout(1000);

  // Try multiple ways to detect that the app is ready
  try {
    // First try the sidebar with data-testid
    await window.locator('[data-testid="sidebar"]').waitFor({ timeout: 8000 });
  } catch (error) {
    try {
      // Try alternative sidebar selectors based on actual CSS classes
      await window
        .locator('.w-16, .w-64, .border-r')
        .first()
        .waitFor({ timeout: 5000 });
    } catch (error2) {
      try {
        // Try finding navigation elements like PersonalFlow brand or navigation links
        await window
          .locator(
            'text=PersonalFlow, nav a[href="/contacts"], nav a[href="/dashboard"]'
          )
          .first()
          .waitFor({ timeout: 5000 });
      } catch (error3) {
        try {
          // Try to find the main content area
          await window
            .locator('main, [role="main"], .main-content-wrapper')
            .first()
            .waitFor({ timeout: 3000 });
        } catch (error4) {
          // As a last resort, just wait for the React root to be ready
          console.warn(
            'Could not find main UI elements, checking if React app is mounted'
          );
          await window.locator('#root').waitFor({ timeout: 2000 });
          await window.waitForTimeout(2000); // Give React time to render
        }
      }
    }
  }

  // Additional wait to ensure everything is stabilized
  await window.waitForTimeout(500);
};

/**
 * Navigate to the contacts page
 */
export const navigateToContacts = async (window: any) => {
  // First check if we're already on the contacts page
  const currentUrl = window.url();
  if (currentUrl.includes('/contacts')) {
    // Already on contacts page, just verify it's loaded
    const contactsHeader = window
      .locator(
        'main h1:has-text("Contacts"), [role="main"] h1:has-text("Contacts"), h1:text-is("Contacts")'
      )
      .first();
    try {
      await contactsHeader.waitFor({ timeout: 5000 });
      return;
    } catch (error) {
      // Continue with navigation if header not found
    }
  }

  // Try clicking on the sidebar navigation link
  try {
    // Look for the Contacts link in the sidebar with more specific selectors
    const sidebarContactsLink = window.locator(
      '[data-testid="sidebar"] a[href="/contacts"], [data-testid="sidebar"] >> text=Contacts'
    );

    if ((await sidebarContactsLink.count()) > 0) {
      await sidebarContactsLink.first().click();
    } else {
      // Fallback: try any link that contains "Contacts" text
      const anyContactsLink = window.locator(
        'a:has-text("Contacts"), a[href="/contacts"]'
      );
      if ((await anyContactsLink.count()) > 0) {
        await anyContactsLink.first().click();
      } else {
        throw new Error('Could not find Contacts navigation link');
      }
    }
  } catch (error) {
    console.warn('Could not navigate via clicks, trying direct URL navigation');
    throw error; // Don't use URL navigation as it causes chrome-error URLs
  }

  // Wait for contacts page to load
  const contactsHeader = window
    .locator(
      'main h1:has-text("Contacts"), [role="main"] h1:has-text("Contacts"), h1:text-is("Contacts")'
    )
    .first();
  await expect(contactsHeader).toBeVisible({ timeout: 15000 });
};

/**
 * Open the add contact modal
 */
export const openAddContactModal = async (window: any) => {
  // Look for the add contact button in the toolbar or main page
  const addButton = window
    .locator(
      'button:has-text("Add Contact"), button:has-text("New Contact"), [data-testid="add-contact"], .bg-brand-600:has-text("Add Contact")'
    )
    .first();
  await addButton.click();

  // Wait for the modal dialog to appear
  const modal = window.locator(
    '[role="dialog"], .modal, [data-testid="contact-modal"], [data-testid="add-contact-modal"]'
  );
  await expect(modal).toBeVisible({ timeout: 5000 });

  return modal;
};

/**
 * Fill contact form with test data
 */
export const fillContactForm = async (
  window: any,
  contact: Partial<TestContact>
) => {
  // Fill first name - based on actual AddContactModal component
  if (contact.firstName) {
    const firstNameField = window.locator(
      '#firstName, input[placeholder*="First"], input[name="firstName"]'
    );
    await firstNameField.fill(contact.firstName);
  }

  // Fill last name
  if (contact.lastName) {
    const lastNameField = window.locator(
      '#lastName, input[placeholder*="Last"], input[name="lastName"]'
    );
    await lastNameField.fill(contact.lastName);
  }

  // Fill email - AddContactModal uses an email input that gets added to a list
  if (contact.email) {
    const emailField = window.locator(
      '#email, input[placeholder*="email"], input[type="email"]'
    );
    await emailField.fill(contact.email);
    // Click the add button to add the email to the list
    const addEmailButton = window.locator('button:has-text("Add")').first();
    if ((await addEmailButton.count()) > 0) {
      await addEmailButton.click();
    } else {
      // Fallback - press enter to add email
      await emailField.press('Enter');
    }
  }

  // Fill phone - similar to email, it gets added to a list
  if (contact.phone) {
    const phoneField = window.locator(
      '#phone, input[placeholder*="phone"], input[type="tel"]'
    );
    if ((await phoneField.count()) > 0) {
      await phoneField.fill(contact.phone);
      // Click the add button to add the phone to the list
      const addPhoneButton = window.locator('button:has-text("Add")').nth(1); // Second "Add" button is for phones
      if ((await addPhoneButton.count()) > 0) {
        await addPhoneButton.click();
      } else {
        // Fallback - press enter to add phone
        await phoneField.press('Enter');
      }
    }
  }

  // Fill company
  if (contact.organization) {
    const companyField = window.locator(
      '#company, input[placeholder*="company"], input[name="company"]'
    );
    if ((await companyField.count()) > 0) {
      await companyField.fill(contact.organization);
    }
  }

  // Description field
  if (contact.jobTitle) {
    const descriptionField = window.locator(
      '#description, textarea[placeholder*="description"]'
    );
    if ((await descriptionField.count()) > 0) {
      await descriptionField.fill(contact.jobTitle);
    }
  }
};

/**
 * Submit the contact form
 */
export const submitContactForm = async (window: any) => {
  // Look for the specific submit button in the modal - based on the actual AddContactModal component
  const submitButton = window
    .locator(
      '[role="dialog"] button[type="submit"]:has-text("Create Contact"), [role="dialog"] button.bg-brand-600'
    )
    .first();

  // Wait for the button to be enabled (form validation)
  await submitButton.waitFor({ timeout: 3000 });

  // Ensure the button is not disabled
  await expect(submitButton).not.toBeDisabled();

  await submitButton.click();
};

/**
 * Create a complete contact (open modal, fill form, submit)
 */
export const createContact = async (
  window: any,
  contact: Partial<TestContact> = defaultTestContact
) => {
  const modal = await openAddContactModal(window);
  await fillContactForm(window, contact);
  await submitContactForm(window);

  // Wait for modal to close
  await expect(modal).not.toBeVisible({ timeout: 5000 });

  // Verify contact appears in list
  const fullName = `${contact.firstName} ${contact.lastName}`;
  await expect(window.locator(`text=${fullName}`)).toBeVisible({
    timeout: 5000,
  });

  if (contact.email) {
    await expect(window.locator(`text=${contact.email}`)).toBeVisible();
  }

  return fullName;
};

/**
 * Find a contact row by name
 */
export const findContactRow = (window: any, contactName: string) => {
  return window
    .locator('tr')
    .filter({ has: window.locator(`text=${contactName}`) });
};

/**
 * Delete a contact by name
 */
export const deleteContact = async (
  window: any,
  contactName: string,
  confirm: boolean = true
) => {
  const contactRow = findContactRow(window, contactName);

  // Try multiple ways to delete
  let deleted = false;

  // Method 1: Look for delete button
  const deleteButton = contactRow
    .locator(
      'button:has-text("Delete"), [data-testid="delete-contact"], button[title*="delete"], .delete-btn, button'
    )
    .filter({ hasText: /delete|remove|trash/i });

  if ((await deleteButton.count()) > 0) {
    await deleteButton.click();
    deleted = true;
  } else {
    // Method 2: Try right-click context menu
    await contactRow.click({ button: 'right' });
    const contextMenu = window.locator('.context-menu, [role="menu"]');
    if (await contextMenu.isVisible()) {
      const deleteMenuItem = contextMenu.locator('text=Delete');
      if ((await deleteMenuItem.count()) > 0) {
        await deleteMenuItem.click();
        deleted = true;
      }
    }
  }

  if (!deleted) {
    throw new Error(`Could not find delete option for contact: ${contactName}`);
  }

  // Handle confirmation dialog
  const confirmDialog = window.locator(
    '[role="dialog"], .modal, .confirm-dialog'
  );
  if (await confirmDialog.isVisible()) {
    if (confirm) {
      const confirmButton = window.locator(
        'button:has-text("Delete"), button:has-text("Confirm"), button:has-text("Yes")'
      );
      await confirmButton.click();

      // Wait for confirmation dialog to close
      await expect(confirmDialog).not.toBeVisible({ timeout: 5000 });

      // Verify contact is removed
      await expect(window.locator(`text=${contactName}`)).not.toBeVisible({
        timeout: 5000,
      });
    } else {
      const cancelButton = window.locator(
        'button:has-text("Cancel"), button:has-text("No")'
      );
      await cancelButton.click();

      // Verify contact is still there
      await expect(confirmDialog).not.toBeVisible();
      await expect(window.locator(`text=${contactName}`)).toBeVisible();
    }
  }
};

/**
 * Edit a contact through the edit modal
 */
export const editContact = async (
  window: any,
  contactName: string,
  updates: Partial<TestContact>
) => {
  const contactRow = findContactRow(window, contactName);

  // Look for edit button
  const editButton = contactRow.locator(
    'button:has-text("Edit"), [data-testid="edit-contact"], button[title*="edit"], .edit-btn'
  );

  if ((await editButton.count()) > 0) {
    await editButton.click();
  } else {
    // Try clicking on the contact name
    await contactRow.locator(`text=${contactName}`).click();
  }

  // Wait for edit modal
  const editModal = window.locator(
    '[role="dialog"], .modal, [data-testid="edit-contact-modal"]'
  );
  await expect(editModal).toBeVisible({ timeout: 3000 });

  // Apply updates
  await fillContactForm(window, updates);

  // Save changes
  const saveButton = window.locator(
    'button:has-text("Save"), button:has-text("Update")'
  );
  await saveButton.click();

  // Wait for modal to close
  await expect(editModal).not.toBeVisible({ timeout: 5000 });

  // Verify updates appear
  if (updates.email) {
    await expect(window.locator(`text=${updates.email}`)).toBeVisible({
      timeout: 5000,
    });
  }

  if (updates.firstName && updates.lastName) {
    const newName = `${updates.firstName} ${updates.lastName}`;
    await expect(window.locator(`text=${newName}`)).toBeVisible({
      timeout: 5000,
    });
  }
};

/**
 * Search for contacts
 */
export const searchContacts = async (window: any, searchTerm: string) => {
  const searchInput = window.locator(
    'input[type="search"], input[placeholder*="search"], [data-testid="contact-search"]'
  );

  if (await searchInput.isVisible()) {
    await searchInput.fill(searchTerm);
    // Wait for search results
    await window.waitForTimeout(1000);
    return true;
  }

  return false;
};

/**
 * Count visible contacts in the table
 */
export const getVisibleContactCount = async (window: any) => {
  const contactRows = window
    .locator('tr')
    .filter({ has: window.locator('td') });
  return await contactRows.count();
};

/**
 * Verify contact exists in the list
 */
export const verifyContactExists = async (
  window: any,
  contact: Partial<TestContact>
) => {
  if (contact.firstName && contact.lastName) {
    const fullName = `${contact.firstName} ${contact.lastName}`;
    await expect(window.locator(`text=${fullName}`)).toBeVisible();
  }

  if (contact.email) {
    await expect(window.locator(`text=${contact.email}`)).toBeVisible();
  }

  if (contact.phone) {
    await expect(window.locator(`text=${contact.phone}`)).toBeVisible();
  }
};

/**
 * Clean up test contacts (useful for test teardown)
 */
export const cleanupTestContacts = async (
  window: any,
  testContactNames: string[]
) => {
  for (const contactName of testContactNames) {
    try {
      const contactExists = await window
        .locator(`text=${contactName}`)
        .isVisible();
      if (contactExists) {
        await deleteContact(window, contactName, true);
      }
    } catch (error) {
      console.warn(`Could not cleanup test contact ${contactName}:`, error);
    }
  }
};

/**
 * Generate a unique test contact to avoid conflicts
 */
export const generateUniqueTestContact = (
  prefix: string = 'Test'
): TestContact => {
  const timestamp = Date.now();
  const random = Math.floor(Math.random() * 1000);

  return {
    firstName: `${prefix}${timestamp}`,
    lastName: `User${random}`,
    email: `${prefix.toLowerCase()}${timestamp}.user${random}@example.com`,
    phone: `+1-555-${String(random).padStart(4, '0')}`,
    organization: `${prefix} Corp ${random}`,
    jobTitle: 'Test Engineer',
  };
};
