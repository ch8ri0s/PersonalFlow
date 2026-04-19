/**
 * Onboarding Workflow Tests
 * Verifies that onboarding bypass works and the app is usable after it.
 * Note: The fixture bypasses onboarding automatically.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { SidebarPage, ContactsListPage } from '../pages';

test.describe('Onboarding @regression @workflows', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should bypass onboarding and land on dashboard', async ({
    mainWindow,
  }) => {
    // After fixture setup, the app should NOT be on welcome/onboarding
    const url = mainWindow.url();
    expect(url).not.toContain('/welcome');
    expect(url).not.toContain('/onboarding');

    // The root should have content
    const root = mainWindow.locator('#root');
    await expect(root).not.toBeEmpty();
  });

  test('should not show onboarding after bypass', async ({ mainWindow }) => {
    // Verify no onboarding modals or welcome screens are visible
    const onboardingIndicators = mainWindow.locator(
      '[data-testid="onboarding-modal"], [data-testid="welcome-screen"], [data-testid="onboarding-step"]'
    );
    await expect(onboardingIndicators).toHaveCount(0);

    // The URL should not be the onboarding route
    const url = mainWindow.url();
    expect(url).not.toContain('/welcome');
    expect(url).not.toContain('/onboarding');
  });

  test('should have functional sidebar after onboarding bypass', async ({
    mainWindow,
  }) => {
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.assertVisible();

    // Should be able to navigate to contacts
    await sidebar.navigateTo('contacts');
    const url = mainWindow.url();
    expect(url).toContain('#/contacts');

    // Contacts page should load
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.assertLoaded();
  });
});
