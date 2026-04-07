import {
  expect,
  Page,
  ElectronApplication,
  _electron as electron,
} from '@playwright/test';

/**
 * Settings E2E Test Helper Utilities
 * Provides reusable functions for testing Settings workflows in PersonalFlow CRM
 */

export interface SettingsTestContext {
  app: ElectronApplication;
  page: Page;
}

/**
 * Launch Electron app for Settings tests
 */
export const launchElectronApp = async (): Promise<SettingsTestContext> => {
  const app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      NODE_ENV: 'development',
      TESTING: 'true',
      DISABLE_AI_SERVICES: 'true',
      DISABLE_KNOWLEDGE_GRAPH: 'true',
    },
    timeout: 30000,
  });

  // Wait for main window
  let mainWindow;
  let attempts = 0;
  const maxAttempts = 20;

  while (attempts < maxAttempts) {
    try {
      const windows = app.windows();

      if (windows.length > 0) {
        for (const window of windows) {
          try {
            const url = window.url();
            const title = await window.title();

            if (url.includes('devtools://') || title === 'DevTools') {
              continue;
            }

            if (
              url.includes('localhost') ||
              url.includes('file://') ||
              title.includes('PersonalFlow')
            ) {
              mainWindow = window;
              break;
            }
          } catch (error) {
            // Window might not be ready yet
          }
        }

        if (mainWindow) break;

        const nonDevToolsWindows = windows.filter((w) => {
          try {
            return !w.url().includes('devtools://');
          } catch {
            return true;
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
      attempts++;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  if (!mainWindow) {
    const windows = app.windows();
    if (windows.length > 0) {
      mainWindow = windows[0];
    } else {
      throw new Error('Could not find any application window');
    }
  }

  // Wait for app to be ready
  await mainWindow.waitForLoadState('domcontentloaded');
  await mainWindow.waitForTimeout(1000);

  // Try to wait for sidebar or main UI
  try {
    await mainWindow
      .locator('[data-testid="sidebar"], .w-16, .w-64, .border-r, #root')
      .first()
      .waitFor({ timeout: 8000 });
  } catch {
    // Continue even if sidebar not found
  }

  await mainWindow.waitForTimeout(500);

  return { app, page: mainWindow };
};

/**
 * Close Electron app after test
 */
export const closeElectronApp = async (
  app: ElectronApplication
): Promise<void> => {
  await app.close();
};

/**
 * Navigate to Settings page
 */
export const navigateToSettings = async (page: Page): Promise<void> => {
  // Try multiple strategies to find the Settings link
  const settingsLink = page.locator(
    'a[href="/settings"], nav a:has-text("Settings"), [data-testid="settings-nav"]'
  );

  if ((await settingsLink.count()) > 0) {
    await settingsLink.first().click();
  } else {
    // Fallback: try finding any element with "Settings" text
    const anySettingsLink = page.locator('text=Settings').first();
    await anySettingsLink.click();
  }

  // Wait for settings page to load
  await page.waitForSelector(
    '[data-testid="settings-page"], main:has-text("Settings")'
  );
  await page.waitForTimeout(500); // Ensure tabs render
};

/**
 * Navigate to a specific Settings tab
 */
export const navigateToTab = async (
  page: Page,
  tabId: string
): Promise<void> => {
  const tabSelector = `[data-testid="${tabId}-tab"], button:has-text("${tabId}")`;
  const tab = page.locator(tabSelector).first();

  await tab.click();

  // Wait for tab panel to be visible
  const panelSelector = `[data-testid="${tabId}-panel"], [data-testid="${tabId.toLowerCase()}-panel"]`;
  await page.waitForSelector(panelSelector, { timeout: 5000 });
  await page.waitForTimeout(300); // Ensure panel content renders
};

/**
 * Create test entity via IPC
 */
export const createTestEntity = async (
  page: Page,
  type: string,
  data: any
): Promise<string> => {
  const result = await page.evaluate(
    async ({ type, data }) => {
      return await (window as any).kg.entity.create({ type, data });
    },
    { type, data }
  );

  if (!result.success) {
    throw new Error(`Failed to create test ${type}: ${result.error}`);
  }

  return result.data.id;
};

/**
 * Get entity count via IPC
 */
export const getEntityCount = async (
  page: Page,
  entityType?: string
): Promise<number> => {
  const result = await page.evaluate(async (type) => {
    if (type) {
      return await (window as any).kg.entity.getByType({ type });
    } else {
      return await (window as any).kg.entity.search({ query: {} });
    }
  }, entityType);

  return result.data?.length || 0;
};

/**
 * Mock IPC handler for testing
 */
export const mockIPCHandler = async (
  page: Page,
  channel: string,
  response: any
): Promise<void> => {
  await page.evaluate(
    ({ channel, response }) => {
      const originalInvoke = (window as any).kg.invoke;
      (window as any).kg.invoke = async (ch: string, params: any) => {
        if (ch === channel) {
          return response;
        }
        return originalInvoke(ch, params);
      };
    },
    { channel, response }
  );
};

/**
 * Wait for success message to appear
 */
export const waitForSuccessMessage = async (
  page: Page,
  expectedText?: string
): Promise<string> => {
  const messageSelector =
    '[data-testid="success-message"], .toast-success, [role="alert"]:has-text("success")';
  await page.waitForSelector(messageSelector, { timeout: 10000 });

  const message = await page.locator(messageSelector).first().textContent();

  if (expectedText && message) {
    expect(message.toLowerCase()).toContain(expectedText.toLowerCase());
  }

  return message || '';
};

/**
 * Wait for error message to appear
 */
export const waitForErrorMessage = async (
  page: Page,
  expectedText?: string
): Promise<string> => {
  const messageSelector =
    '[data-testid="error-message"], .toast-error, [role="alert"]:has-text("error")';
  await page.waitForSelector(messageSelector, { timeout: 10000 });

  const message = await page.locator(messageSelector).first().textContent();

  if (expectedText && message) {
    expect(message.toLowerCase()).toContain(expectedText.toLowerCase());
  }

  return message || '';
};

/**
 * Wait for info message to appear
 */
export const waitForInfoMessage = async (
  page: Page,
  expectedText?: string
): Promise<string> => {
  const messageSelector =
    '[data-testid="info-message"], .toast-info, [role="alert"]:has-text("info")';
  await page.waitForSelector(messageSelector, { timeout: 5000 });

  const message = await page.locator(messageSelector).first().textContent();

  if (expectedText && message) {
    expect(message.toLowerCase()).toContain(expectedText.toLowerCase());
  }

  return message || '';
};

/**
 * Privacy Settings Helpers
 */
export const privacyHelpers = {
  /**
   * Click Delete All Data button
   */
  clickDeleteAllData: async (page: Page): Promise<void> => {
    const deleteButton = page.locator(
      '[data-testid="delete-all-data-button"], button:has-text("Delete All Data")'
    );
    await deleteButton.click();
  },

  /**
   * Confirm delete in dialog
   */
  confirmDelete: async (page: Page): Promise<void> => {
    await page.waitForSelector(
      '[data-testid="confirm-dialog"], [role="dialog"]'
    );
    const confirmButton = page.locator(
      '[data-testid="confirm-delete-button"], button:has-text("Delete All Data"), button:has-text("Confirm")'
    );
    await confirmButton.click();
  },

  /**
   * Cancel delete in dialog
   */
  cancelDelete: async (page: Page): Promise<void> => {
    await page.waitForSelector(
      '[data-testid="confirm-dialog"], [role="dialog"]'
    );
    const cancelButton = page.locator(
      '[data-testid="cancel-delete-button"], button:has-text("Cancel")'
    );
    await cancelButton.click();
  },
};

/**
 * Integrations Settings Helpers
 */
export const integrationHelpers = {
  /**
   * Get integration card by service ID
   */
  getIntegrationCard: (page: Page, serviceId: string) => {
    return page
      .locator(
        `[data-testid="${serviceId}-integration-card"], div:has-text("${serviceId}")`
      )
      .first();
  },

  /**
   * Click refresh button for a service
   */
  clickRefresh: async (page: Page, serviceId: string): Promise<void> => {
    const refreshButton = page.locator(
      `[data-testid="${serviceId}-refresh-button"], button:has-text("Refresh")`
    );
    await refreshButton.click();
  },

  /**
   * Click connect button for a service
   */
  clickConnect: async (page: Page, serviceId: string): Promise<void> => {
    const connectButton = page.locator(
      `[data-testid="${serviceId}-connect-button"], button:has-text("Connect")`
    );
    await connectButton.click();
  },

  /**
   * Click disconnect button for a service
   */
  clickDisconnect: async (page: Page, serviceId: string): Promise<void> => {
    const disconnectButton = page.locator(
      `[data-testid="${serviceId}-disconnect-button"], button:has-text("Disconnect")`
    );
    await disconnectButton.click();
  },

  /**
   * Verify integration status badge
   */
  verifyStatus: async (
    page: Page,
    serviceId: string,
    expectedStatus: 'Connected' | 'Disconnected'
  ): Promise<void> => {
    const statusBadge = page.locator(
      `[data-testid="${serviceId}-status-badge"], [data-testid="${serviceId}-integration-card"] >> text=${expectedStatus}`
    );
    await expect(statusBadge).toBeVisible({ timeout: 5000 });
  },
};

/**
 * AI Settings Helpers
 */
export const aiHelpers = {
  /**
   * Click Manage Prompts button
   */
  clickManagePrompts: async (page: Page): Promise<void> => {
    const manageButton = page.locator(
      '[data-testid="manage-prompts-button"], button:has-text("Manage Prompts")'
    );
    await manageButton.click();
  },

  /**
   * Wait for Prompt Management Modal to open
   */
  waitForPromptModal: async (page: Page): Promise<void> => {
    await page.waitForSelector(
      '[data-testid="prompt-management-modal"], [role="dialog"]:has-text("Prompt")'
    );
  },

  /**
   * Click on a prompt list item to edit
   */
  selectPromptToEdit: async (
    page: Page,
    promptIndex: number = 0
  ): Promise<void> => {
    const promptItems = page.locator(
      '[data-testid="prompt-list-item"], button:has-text("Edit")'
    );
    await promptItems.nth(promptIndex).click();
  },

  /**
   * Edit prompt template text
   */
  editPromptTemplate: async (page: Page, newText: string): Promise<void> => {
    const editor = page.locator(
      '[data-testid="prompt-template-textarea"], textarea, [contenteditable="true"]'
    );
    await editor.clear();
    await editor.fill(newText);
  },

  /**
   * Save edited prompt
   */
  savePrompt: async (page: Page): Promise<void> => {
    const saveButton = page.locator(
      '[data-testid="save-prompt-button"], button:has-text("Save")'
    );
    await saveButton.click();
  },

  /**
   * Click Reset to Defaults
   */
  resetPromptsToDefaults: async (page: Page): Promise<void> => {
    const resetButton = page.locator(
      '[data-testid="reset-prompts-button"], button:has-text("Reset")'
    );
    await resetButton.click();
  },

  /**
   * Confirm reset in dialog
   */
  confirmReset: async (page: Page): Promise<void> => {
    await page.waitForSelector(
      '[data-testid="confirm-dialog"], [role="dialog"]'
    );
    const confirmButton = page.locator(
      '[data-testid="confirm-reset-button"], button:has-text("Reset"), button:has-text("Confirm")'
    );
    await confirmButton.click();
  },

  /**
   * Close prompt modal
   */
  closePromptModal: async (page: Page): Promise<void> => {
    const closeButton = page.locator(
      '[data-testid="close-modal-button"], button:has-text("Close"), button[aria-label="Close"]'
    );
    await closeButton.click();
  },
};

/**
 * General Settings Helpers
 */
export const generalHelpers = {
  /**
   * Change language setting
   */
  changeLanguage: async (page: Page, language: 'en' | 'fr'): Promise<void> => {
    const languageSelect = page.locator(
      '[data-testid="language-select"], select[name="language"]'
    );
    await languageSelect.selectOption(language);
  },

  /**
   * Change theme setting
   */
  changeTheme: async (
    page: Page,
    theme: 'light' | 'dark' | 'system'
  ): Promise<void> => {
    const themeSelect = page.locator(
      '[data-testid="theme-select"], select[name="theme"]'
    );
    await themeSelect.selectOption(theme);
  },

  /**
   * Verify theme applied
   */
  verifyThemeApplied: async (
    page: Page,
    theme: 'light' | 'dark'
  ): Promise<void> => {
    await page.waitForTimeout(500); // Wait for theme transition
    const bodyClass = await page.locator('body').getAttribute('class');

    if (theme === 'dark') {
      expect(bodyClass).toContain('dark');
    } else {
      expect(bodyClass).not.toContain('dark');
    }
  },

  /**
   * Change pagination setting
   */
  changePagination: async (page: Page, itemsPerPage: number): Promise<void> => {
    const paginationSelect = page.locator(
      '[data-testid="pagination-select"], select[name="pagination"]'
    );
    await paginationSelect.selectOption(itemsPerPage.toString());
  },
};

/**
 * Generate unique test contact to avoid conflicts
 */
export const generateUniqueContact = () => {
  const timestamp = Date.now();
  return {
    first_name: `Test${timestamp}`,
    last_name: `User${Math.floor(Math.random() * 1000)}`,
    email: `test${timestamp}@example.com`,
  };
};
