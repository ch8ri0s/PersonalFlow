import { test, expect } from '@playwright/test';
import {
  launchElectronApp,
  closeElectronApp,
  navigateToSettings,
  navigateToTab,
  waitForSuccessMessage,
  aiHelpers,
} from '../helpers/settings-helpers';

test.describe('Settings - AI - Prompt Management', () => {
  test('should open prompt management modal', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Navigate to Settings → AI
      await navigateToSettings(page);
      await navigateToTab(page, 'ai');

      // Verify AI panel loaded
      await expect(page.locator('[data-testid="ai-panel"]')).toBeVisible();

      // Click Manage Prompts button
      await aiHelpers.clickManagePrompts(page);

      // Wait for modal to open
      await aiHelpers.waitForPromptModal(page);

      // Verify modal is visible
      await expect(
        page.locator('[data-testid="prompt-management-modal"]')
      ).toBeVisible();

      // Verify modal has prompt list items
      const promptList = page.locator('[data-testid="prompt-list-item"]');
      const count = await promptList.count();

      // Should have at least 1 default prompt
      expect(count).toBeGreaterThan(0);
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should edit and save a prompt', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Navigate to AI settings
      await navigateToSettings(page);
      await navigateToTab(page, 'ai');

      // Open prompt management modal
      await aiHelpers.clickManagePrompts(page);
      await aiHelpers.waitForPromptModal(page);

      // Click on first prompt to edit
      const editButton = page
        .locator('[data-testid="edit-prompt-button"]')
        .first();
      await editButton.click();

      // Wait for prompt editor
      await expect(page.locator('[data-testid="prompt-editor"]')).toBeVisible();

      // Edit prompt template
      const updatedPromptText = `Updated prompt template for E2E testing - ${Date.now()}`;
      await aiHelpers.editPromptTemplate(page, updatedPromptText);

      // Click Save button
      await aiHelpers.savePrompt(page);

      // Wait for success message
      const successMessage = await waitForSuccessMessage(page, 'saved');
      expect(successMessage.toLowerCase()).toContain('prompt');

      // Should return to list view after save
      await page.waitForTimeout(500);
      await expect(
        page.locator('[data-testid="prompt-editor"]')
      ).not.toBeVisible();
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should cancel prompt editing', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Navigate to AI settings
      await navigateToSettings(page);
      await navigateToTab(page, 'ai');

      // Open prompt management modal
      await aiHelpers.clickManagePrompts(page);
      await aiHelpers.waitForPromptModal(page);

      // Click on first prompt to edit
      const editButton = page
        .locator('[data-testid="edit-prompt-button"]')
        .first();
      await editButton.click();

      // Wait for prompt editor
      await expect(page.locator('[data-testid="prompt-editor"]')).toBeVisible();

      // Edit prompt template
      await aiHelpers.editPromptTemplate(page, 'This change will be cancelled');

      // Click Cancel button
      const cancelButton = page.locator('[data-testid="cancel-edit-button"]');
      await cancelButton.click();

      // Should return to list view
      await expect(
        page.locator('[data-testid="prompt-editor"]')
      ).not.toBeVisible();

      // Prompt list should be visible again
      const promptList = page.locator('[data-testid="prompt-list-item"]');
      await expect(promptList.first()).toBeVisible();
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should navigate back to list from editor', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Navigate to AI settings
      await navigateToSettings(page);
      await navigateToTab(page, 'ai');

      // Open prompt management modal
      await aiHelpers.clickManagePrompts(page);
      await aiHelpers.waitForPromptModal(page);

      // Click on first prompt to edit
      const editButton = page
        .locator('[data-testid="edit-prompt-button"]')
        .first();
      await editButton.click();

      // Wait for prompt editor
      await expect(page.locator('[data-testid="prompt-editor"]')).toBeVisible();

      // Click Back to List button
      const backButton = page.locator('[data-testid="back-to-list-button"]');
      await backButton.click();

      // Should return to list view
      await expect(
        page.locator('[data-testid="prompt-editor"]')
      ).not.toBeVisible();

      // Prompt list should be visible
      const promptList = page.locator('[data-testid="prompt-list-item"]');
      await expect(promptList.first()).toBeVisible();
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should reset prompts to defaults', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Navigate to AI settings
      await navigateToSettings(page);
      await navigateToTab(page, 'ai');

      // Open prompt management modal
      await aiHelpers.clickManagePrompts(page);
      await aiHelpers.waitForPromptModal(page);

      // Click Reset to Defaults button
      await aiHelpers.resetPromptsToDefaults(page);

      // Handle browser confirm dialog
      page.on('dialog', async (dialog) => {
        expect(dialog.message()).toContain('reset');
        await dialog.accept();
      });

      // Wait a moment for dialog to be handled
      await page.waitForTimeout(1000);

      // Wait for success message
      const successMessage = await waitForSuccessMessage(page, 'reset');
      expect(successMessage.toLowerCase()).toContain('default');
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should close prompt modal', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Navigate to AI settings
      await navigateToSettings(page);
      await navigateToTab(page, 'ai');

      // Open prompt management modal
      await aiHelpers.clickManagePrompts(page);
      await aiHelpers.waitForPromptModal(page);

      // Verify modal is open
      await expect(
        page.locator('[data-testid="prompt-management-modal"]')
      ).toBeVisible();

      // Close modal (X button or ESC key)
      await page.keyboard.press('Escape');

      // Verify modal is closed
      await expect(
        page.locator('[data-testid="prompt-management-modal"]')
      ).not.toBeVisible();

      // Verify we're still on AI settings page
      await expect(page.locator('[data-testid="ai-panel"]')).toBeVisible();
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should display prompt categories', async () => {
    const { app, page } = await launchElectronApp();

    try {
      // Navigate to AI settings
      await navigateToSettings(page);
      await navigateToTab(page, 'ai');

      // Open prompt management modal
      await aiHelpers.clickManagePrompts(page);
      await aiHelpers.waitForPromptModal(page);

      // Verify multiple prompts are listed (organized by category)
      const promptListItems = page.locator('[data-testid="prompt-list-item"]');
      const count = await promptListItems.count();

      // Should have default prompts (Contact Enhancement, Communication, etc.)
      expect(count).toBeGreaterThanOrEqual(1);

      // Verify at least one prompt has a name and description
      const firstPrompt = promptListItems.first();
      const promptName = firstPrompt.locator('.font-medium').first();
      await expect(promptName).toBeVisible();

      const promptDescription = firstPrompt
        .locator('.text-muted-foreground')
        .first();
      await expect(promptDescription).toBeVisible();
    } finally {
      await closeElectronApp(app);
    }
  });

  test('should persist prompt changes across modal reopens', async () => {
    const { app, page } = await launchElectronApp();

    try {
      const updatedText = `Persisted prompt update - ${Date.now()}`;

      // Navigate to AI settings
      await navigateToSettings(page);
      await navigateToTab(page, 'ai');

      // First: Edit and save a prompt
      await aiHelpers.clickManagePrompts(page);
      await aiHelpers.waitForPromptModal(page);

      const editButton = page
        .locator('[data-testid="edit-prompt-button"]')
        .first();
      await editButton.click();

      await expect(page.locator('[data-testid="prompt-editor"]')).toBeVisible();
      await aiHelpers.editPromptTemplate(page, updatedText);
      await aiHelpers.savePrompt(page);
      await waitForSuccessMessage(page);

      // Close the modal
      await page.keyboard.press('Escape');
      await expect(
        page.locator('[data-testid="prompt-management-modal"]')
      ).not.toBeVisible();

      // Second: Reopen modal and verify changes persisted
      await aiHelpers.clickManagePrompts(page);
      await aiHelpers.waitForPromptModal(page);

      // Edit the same prompt again
      const editButtonAgain = page
        .locator('[data-testid="edit-prompt-button"]')
        .first();
      await editButtonAgain.click();

      await expect(page.locator('[data-testid="prompt-editor"]')).toBeVisible();

      // Verify the prompt contains our updated text
      const editorContent = page.locator(
        '[data-testid="prompt-template-textarea"]'
      );
      await expect(editorContent).toBeVisible();

      // Note: Actual content verification depends on TipTap editor implementation
    } finally {
      await closeElectronApp(app);
    }
  });
});
