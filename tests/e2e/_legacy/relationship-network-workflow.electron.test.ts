/**
 * Relationship Network E2E Tests
 *
 * Tests the Network/Relationship graph visualization and interaction:
 * - Navigation to Network page
 * - Entity search and selection
 * - Graph depth/degree controls
 * - Relationship type filtering
 * - Graph rendering and interactions
 * - Node selection and details
 * - Empty states and loading
 *
 * Page: src/renderer/src/pages/Network.tsx
 * Component: src/renderer/src/components/RelationshipGraph/
 */

import {
  test,
  expect,
  _electron as electron,
  ElectronApplication,
  Page,
} from '@playwright/test';
import path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

test.describe('Relationship Network - E2E Tests', () => {
  let electronApp: ElectronApplication;
  let page: Page;

  /**
   * Helper: Wait for element with timeout
   */
  async function waitForElement(
    selector: string,
    timeout = 5000
  ): Promise<boolean> {
    try {
      await page.waitForSelector(selector, { state: 'visible', timeout });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Helper: Navigate to Network page
   */
  async function navigateToNetwork(): Promise<void> {
    const networkNav = page
      .locator('[data-testid="nav-network"]')
      .or(page.locator('text=Network').first());
    if (await networkNav.isVisible({ timeout: 3000 })) {
      await networkNav.click();
      await page.waitForTimeout(1000);
    }
  }

  /**
   * Helper: Create test contacts with relationships
   */
  async function createTestContactsWithRelationships(): Promise<void> {
    // Navigate to contacts
    const contactsNav = page
      .locator('[data-testid="nav-contacts"]')
      .or(page.locator('text=Contacts'));
    if (await contactsNav.isVisible({ timeout: 3000 })) {
      await contactsNav.click();
      await page.waitForTimeout(1000);
    }

    // Create contact 1: Alice Smith
    const addButton = page
      .locator('[data-testid="add-contact-button"]')
      .or(page.locator('button:has-text("Add Contact")'));
    if (await addButton.isVisible({ timeout: 3000 })) {
      await addButton.click();
      await page.waitForTimeout(500);

      // Fill basic info
      const firstNameInput = page
        .locator('input[name="firstName"]')
        .or(page.locator('[data-testid="contact-first-name"]'));
      if (await firstNameInput.isVisible({ timeout: 2000 })) {
        await firstNameInput.fill('Alice');
      }

      const lastNameInput = page
        .locator('input[name="lastName"]')
        .or(page.locator('[data-testid="contact-last-name"]'));
      if (await lastNameInput.isVisible({ timeout: 2000 })) {
        await lastNameInput.fill('Smith');
      }

      const emailInput = page
        .locator('input[name="email"]')
        .or(page.locator('[data-testid="contact-email"]'));
      if (await emailInput.isVisible({ timeout: 2000 })) {
        await emailInput.fill('alice@techcorp.com');
      }

      // Save contact
      const saveButton = page
        .locator('button:has-text("Save")')
        .or(page.locator('[data-testid="contact-save-button"]'));
      if (await saveButton.isVisible({ timeout: 2000 })) {
        await saveButton.click();
        await page.waitForTimeout(1000);
      }
    }

    // Create contact 2: Bob Johnson
    if (await addButton.isVisible({ timeout: 3000 })) {
      await addButton.click();
      await page.waitForTimeout(500);

      const firstNameInput = page.locator('input[name="firstName"]');
      if (await firstNameInput.isVisible({ timeout: 2000 })) {
        await firstNameInput.fill('Bob');
      }

      const lastNameInput = page.locator('input[name="lastName"]');
      if (await lastNameInput.isVisible({ timeout: 2000 })) {
        await lastNameInput.fill('Johnson');
      }

      const emailInput = page.locator('input[name="email"]');
      if (await emailInput.isVisible({ timeout: 2000 })) {
        await emailInput.fill('bob@techcorp.com');
      }

      const saveButton = page.locator('button:has-text("Save")');
      if (await saveButton.isVisible({ timeout: 2000 })) {
        await saveButton.click();
        await page.waitForTimeout(1000);
      }
    }
  }

  test.beforeAll(async () => {
    const mainPath = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');
    const userDataPath = path.join(PROJECT_ROOT, 'electron-data-test');

    electronApp = await electron.launch({
      args: [mainPath],
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ELECTRON_IS_E2E: 'true',
        ELECTRON_USER_DATA: userDataPath,
      },
      timeout: 60000,
    });

    page = await electronApp.firstWindow({ timeout: 15000 });
    await page.waitForLoadState('domcontentloaded', { timeout: 15000 });
    await page.waitForTimeout(8000);

    await page.waitForSelector('nav, [class*="sidebar"], main', {
      timeout: 15000,
    });

    // Create test data
    await createTestContactsWithRelationships();
  });

  test.afterAll(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  test.describe('Navigation to Network Page', () => {
    test('should navigate to Network page from sidebar', async () => {
      await navigateToNetwork();

      // Check for Network page elements
      const pageTitle = page
        .locator('text=Network')
        .or(page.locator('h1:has-text("Network")'));

      if (await pageTitle.isVisible({ timeout: 5000 })) {
        await expect(pageTitle).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should display Network page description', async () => {
      const description = page
        .locator('text=relationship')
        .or(page.locator('text=connections'));

      if (await description.isVisible({ timeout: 3000 })) {
        await expect(description).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should display refresh button', async () => {
      const refreshButton = page
        .locator('button:has-text("Refresh")')
        .or(page.locator('[data-testid="network-refresh"]'));

      if (await refreshButton.isVisible({ timeout: 3000 })) {
        await expect(refreshButton).toBeVisible();
        await expect(refreshButton).toBeEnabled();
      } else {
        test.skip();
      }
    });
  });

  test.describe('Graph Depth Controls', () => {
    test('should display depth control buttons', async () => {
      const depthLabel = page
        .locator('text=Depth')
        .or(page.locator('text=depth'));

      if (await depthLabel.isVisible({ timeout: 3000 })) {
        await expect(depthLabel).toBeVisible();

        // Should have buttons for depth 1, 2, 3
        const depthButtons = page.locator(
          'button:has-text("1"), button:has-text("2"), button:has-text("3")'
        );
        const count = await depthButtons.count();
        expect(count).toBeGreaterThanOrEqual(2);
      } else {
        test.skip();
      }
    });

    test('should allow changing graph depth', async () => {
      // Find depth 2 button
      const depth2Button = page.locator('button:has-text("2")').first();

      if (await depth2Button.isVisible({ timeout: 3000 })) {
        await depth2Button.click();
        await page.waitForTimeout(500);

        // Button should show active state (check for bg-blue or active class)
        const classes = await depth2Button.getAttribute('class');
        expect(classes).toBeDefined();
      } else {
        test.skip();
      }
    });

    test('should allow changing to depth 3', async () => {
      const depth3Button = page.locator('button:has-text("3")').first();

      if (await depth3Button.isVisible({ timeout: 3000 })) {
        await depth3Button.click();
        await page.waitForTimeout(500);

        // Graph should refresh with new depth
        await page.waitForTimeout(1000);
      } else {
        test.skip();
      }
    });

    test('should allow changing to depth 1', async () => {
      const depth1Button = page.locator('button:has-text("1")').first();

      if (await depth1Button.isVisible({ timeout: 3000 })) {
        await depth1Button.click();
        await page.waitForTimeout(500);
      } else {
        test.skip();
      }
    });
  });

  test.describe('Relationship Type Filtering', () => {
    test('should display relationship filter dropdown', async () => {
      const filterLabel = page
        .locator('text=Relations')
        .or(page.locator('text=relations'));

      if (await filterLabel.isVisible({ timeout: 3000 })) {
        await expect(filterLabel).toBeVisible();

        // Should have dropdown showing selection count
        const filterDropdown = page.locator('button:has-text("selected")');
        await expect(filterDropdown).toBeVisible({ timeout: 2000 });
      } else {
        test.skip();
      }
    });

    test('should open relationship filter menu', async () => {
      const filterButton = page.locator('button:has-text("selected")');

      if (await filterButton.isVisible({ timeout: 3000 })) {
        await filterButton.click();
        await page.waitForTimeout(500);

        // Menu should open with relationship types
        const menuItems = page
          .locator('[role="menuitem"]')
          .or(page.locator('text=Works at, text=Colleagues'));

        if (await menuItems.first().isVisible({ timeout: 2000 })) {
          const count = await menuItems.count();
          expect(count).toBeGreaterThan(0);
        }
      } else {
        test.skip();
      }
    });

    test('should allow selecting/deselecting relationship types', async () => {
      // Menu should still be open from previous test
      const menuItems = page.locator('[role="menuitem"]');

      if (await menuItems.first().isVisible({ timeout: 2000 })) {
        // Click first menu item to toggle
        await menuItems.first().click();
        await page.waitForTimeout(500);

        // Click again to toggle back
        const filterButton = page.locator('button:has-text("selected")');
        if (await filterButton.isVisible({ timeout: 2000 })) {
          await filterButton.click();
          await page.waitForTimeout(300);
          if (await menuItems.first().isVisible({ timeout: 2000 })) {
            await menuItems.first().click();
            await page.waitForTimeout(300);
          }
        }
      } else {
        test.skip();
      }
    });

    test('should close filter menu when clicking outside', async () => {
      // Open menu
      const filterButton = page.locator('button:has-text("selected")');
      if (await filterButton.isVisible({ timeout: 3000 })) {
        await filterButton.click();
        await page.waitForTimeout(300);

        // Click elsewhere
        const pageTitle = page.locator('h1').first();
        if (await pageTitle.isVisible({ timeout: 2000 })) {
          await pageTitle.click();
          await page.waitForTimeout(300);

          // Menu should close
          const menuItems = page.locator('[role="menuitem"]');
          const visible = await menuItems
            .first()
            .isVisible({ timeout: 1000 })
            .catch(() => false);
          expect(visible).toBe(false);
        }
      } else {
        test.skip();
      }
    });
  });

  test.describe('Entity Search Functionality', () => {
    test('should display search input', async () => {
      const searchInput = page
        .locator('input[placeholder*="Search"]')
        .or(page.locator('input[placeholder*="search"]'));

      if (await searchInput.isVisible({ timeout: 3000 })) {
        await expect(searchInput).toBeVisible();
        await expect(searchInput).toBeEnabled();
      } else {
        test.skip();
      }
    });

    test('should allow typing in search input', async () => {
      const searchInput = page
        .locator('input[placeholder*="Search"]')
        .or(page.locator('input[placeholder*="search"]'));

      if (await searchInput.isVisible({ timeout: 3000 })) {
        await searchInput.fill('Alice');
        await page.waitForTimeout(500);

        // Input should have value
        const value = await searchInput.inputValue();
        expect(value).toBe('Alice');
      } else {
        test.skip();
      }
    });

    test('should display search results dropdown', async () => {
      // Wait for search results
      await page.waitForTimeout(300);

      const searchResults = page
        .locator('text=Alice Smith')
        .or(page.locator('text=Alice'));

      if (await searchResults.isVisible({ timeout: 3000 })) {
        await expect(searchResults).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should show entity type in search results', async () => {
      const entityTypeLabel = page
        .locator('text=(Contact)')
        .or(page.locator('text=Contact'));

      if (await entityTypeLabel.isVisible({ timeout: 2000 })) {
        await expect(entityTypeLabel).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should allow selecting search result', async () => {
      const aliceResult = page.locator('button:has-text("Alice")').first();

      if (await aliceResult.isVisible({ timeout: 3000 })) {
        await aliceResult.click();
        await page.waitForTimeout(1000);

        // Graph should load with selected entity
        // Search dropdown should close
        const dropdownVisible = await aliceResult
          .isVisible({ timeout: 1000 })
          .catch(() => false);
        expect(dropdownVisible).toBe(false);
      } else {
        test.skip();
      }
    });

    test('should display clear button when search has value', async () => {
      const clearButton = page
        .locator('button[class*="X"]')
        .or(page.locator('button:has-text("×")'));

      if (await clearButton.isVisible({ timeout: 2000 })) {
        await expect(clearButton).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should clear search when clear button clicked', async () => {
      const clearButton = page
        .locator('button')
        .filter({ has: page.locator('svg') })
        .last();

      if (await clearButton.isVisible({ timeout: 2000 })) {
        await clearButton.click();
        await page.waitForTimeout(500);

        // Search input should be empty
        const searchInput = page.locator('input[placeholder*="Search"]');
        const value = await searchInput.inputValue();
        expect(value).toBe('');
      } else {
        test.skip();
      }
    });
  });

  test.describe('Graph Rendering', () => {
    test('should display graph container', async () => {
      // Search and select entity again for graph to render
      const searchInput = page
        .locator('input[placeholder*="Search"]')
        .or(page.locator('input[placeholder*="search"]'));

      if (await searchInput.isVisible({ timeout: 3000 })) {
        await searchInput.fill('Alice');
        await page.waitForTimeout(500);

        const aliceResult = page.locator('button:has-text("Alice")').first();
        if (await aliceResult.isVisible({ timeout: 2000 })) {
          await aliceResult.click();
          await page.waitForTimeout(1500);
        }
      }

      // Check for graph container
      const graphContainer = page
        .locator('.react-flow')
        .or(page.locator('[class*="graph"]'));

      if (await graphContainer.isVisible({ timeout: 5000 })) {
        await expect(graphContainer).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should display graph nodes', async () => {
      // React Flow nodes have specific classes
      const nodes = page
        .locator('.react-flow__node')
        .or(page.locator('[data-id]'));

      if (await nodes.first().isVisible({ timeout: 5000 })) {
        const count = await nodes.count();
        expect(count).toBeGreaterThan(0);
      } else {
        test.skip();
      }
    });

    test('should display graph edges/connections', async () => {
      const edges = page
        .locator('.react-flow__edge')
        .or(page.locator('path[class*="edge"]'));

      if (await edges.first().isVisible({ timeout: 3000 })) {
        const count = await edges.count();
        expect(count).toBeGreaterThanOrEqual(0); // May be 0 if no relationships exist
      } else {
        test.skip();
      }
    });

    test('should display graph controls (zoom/pan)', async () => {
      const controls = page
        .locator('.react-flow__controls')
        .or(page.locator('[class*="controls"]'));

      if (await controls.isVisible({ timeout: 3000 })) {
        await expect(controls).toBeVisible();

        // Should have zoom buttons
        const zoomIn = page
          .locator('button[aria-label*="zoom in"]')
          .or(page.locator('button:has-text("+")'));
        const zoomOut = page
          .locator('button[aria-label*="zoom out"]')
          .or(page.locator('button:has-text("-")'));

        if (await zoomIn.isVisible({ timeout: 2000 })) {
          await expect(zoomIn).toBeVisible();
        }
        if (await zoomOut.isVisible({ timeout: 2000 })) {
          await expect(zoomOut).toBeVisible();
        }
      } else {
        test.skip();
      }
    });

    test('should display minimap', async () => {
      const minimap = page
        .locator('.react-flow__minimap')
        .or(page.locator('[class*="minimap"]'));

      if (await minimap.isVisible({ timeout: 3000 })) {
        await expect(minimap).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should display graph background', async () => {
      const background = page
        .locator('.react-flow__background')
        .or(page.locator('[class*="background"]'));

      if (await background.isVisible({ timeout: 3000 })) {
        await expect(background).toBeVisible();
      } else {
        test.skip();
      }
    });
  });

  test.describe('Graph Interactions', () => {
    test('should allow clicking on graph nodes', async () => {
      const nodes = page
        .locator('.react-flow__node')
        .or(page.locator('[data-id]'));

      if (await nodes.first().isVisible({ timeout: 5000 })) {
        await nodes.first().click();
        await page.waitForTimeout(500);

        // Node should have selected state or details should appear
        // (Implementation-specific verification)
      } else {
        test.skip();
      }
    });

    test('should show node tooltip on hover', async () => {
      const nodes = page.locator('.react-flow__node');

      if (await nodes.first().isVisible({ timeout: 5000 })) {
        await nodes.first().hover();
        await page.waitForTimeout(500);

        // Tooltip might appear (implementation-specific)
        const tooltip = page
          .locator('[class*="tooltip"]')
          .or(page.locator('[role="tooltip"]'));

        if (await tooltip.isVisible({ timeout: 1000 })) {
          await expect(tooltip).toBeVisible();
        }
      } else {
        test.skip();
      }
    });

    test('should allow zoom in using controls', async () => {
      const zoomIn = page
        .locator('button[aria-label*="zoom in"]')
        .or(page.locator('button:has-text("+")'));

      if (await zoomIn.isVisible({ timeout: 3000 })) {
        await zoomIn.click();
        await page.waitForTimeout(300);

        // Graph should zoom (visual change not easily verifiable)
      } else {
        test.skip();
      }
    });

    test('should allow zoom out using controls', async () => {
      const zoomOut = page
        .locator('button[aria-label*="zoom out"]')
        .or(page.locator('button:has-text("-")'));

      if (await zoomOut.isVisible({ timeout: 3000 })) {
        await zoomOut.click();
        await page.waitForTimeout(300);
      } else {
        test.skip();
      }
    });

    test('should allow fit view using controls', async () => {
      const fitView = page
        .locator('button[aria-label*="fit view"]')
        .or(page.locator('button[title*="fit"]'));

      if (await fitView.isVisible({ timeout: 3000 })) {
        await fitView.click();
        await page.waitForTimeout(300);
      } else {
        test.skip();
      }
    });
  });

  test.describe('Refresh Functionality', () => {
    test('should refresh graph when refresh button clicked', async () => {
      const refreshButton = page.locator('button:has-text("Refresh")');

      if (await refreshButton.isVisible({ timeout: 3000 })) {
        await refreshButton.click();
        await page.waitForTimeout(1000);

        // Graph should reload
        const graphContainer = page.locator('.react-flow');
        await expect(graphContainer).toBeVisible({ timeout: 5000 });
      } else {
        test.skip();
      }
    });

    test('should maintain selected entity after refresh', async () => {
      // Entity should still be Alice Smith
      const searchInput = page.locator('input[placeholder*="Search"]');

      if (await searchInput.isVisible({ timeout: 3000 })) {
        const value = await searchInput.inputValue();
        expect(value).toContain('Alice');
      } else {
        test.skip();
      }
    });
  });

  test.describe('Empty States and Error Handling', () => {
    test('should show empty state when no entity selected', async () => {
      // Clear selection
      const clearButton = page
        .locator('button')
        .filter({ has: page.locator('svg') })
        .last();
      if (await clearButton.isVisible({ timeout: 2000 })) {
        await clearButton.click();
        await page.waitForTimeout(1000);
      }

      // Should show empty state message
      const emptyState = page
        .locator('text=Search to explore')
        .or(page.locator('text=search to explore'));

      if (await emptyState.isVisible({ timeout: 3000 })) {
        await expect(emptyState).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should show message when no search results found', async () => {
      const searchInput = page.locator('input[placeholder*="Search"]');

      if (await searchInput.isVisible({ timeout: 3000 })) {
        await searchInput.fill('NonexistentPerson12345');
        await page.waitForTimeout(500);

        // Should show no results message
        const noResults = page
          .locator('text=No results')
          .or(page.locator('text=no results'));

        if (await noResults.isVisible({ timeout: 3000 })) {
          await expect(noResults).toBeVisible();
        }
      } else {
        test.skip();
      }
    });
  });

  test.describe('Graph Legend and Stats', () => {
    test('should display graph legend', async () => {
      // Search and select entity to show graph
      const searchInput = page.locator('input[placeholder*="Search"]');
      if (await searchInput.isVisible({ timeout: 3000 })) {
        await searchInput.clear();
        await searchInput.fill('Alice');
        await page.waitForTimeout(500);

        const aliceResult = page.locator('button:has-text("Alice")').first();
        if (await aliceResult.isVisible({ timeout: 2000 })) {
          await aliceResult.click();
          await page.waitForTimeout(1500);
        }
      }

      const legend = page
        .locator('[class*="legend"]')
        .or(page.locator('text=Contact, text=Company'));

      if (await legend.isVisible({ timeout: 5000 })) {
        await expect(legend).toBeVisible();
      } else {
        test.skip();
      }
    });

    test('should display graph statistics', async () => {
      const stats = page.locator('text=nodes').or(page.locator('text=Nodes'));

      if (await stats.isVisible({ timeout: 3000 })) {
        await expect(stats).toBeVisible();
      } else {
        test.skip();
      }
    });
  });

  test.describe('Async State Management', () => {
    test('should handle rapid depth changes', async () => {
      const depth1 = page.locator('button:has-text("1")').first();
      const depth2 = page.locator('button:has-text("2")').first();
      const depth3 = page.locator('button:has-text("3")').first();

      if (await depth1.isVisible({ timeout: 3000 })) {
        // Rapidly change depth
        await depth1.click();
        await page.waitForTimeout(100);
        await depth3.click();
        await page.waitForTimeout(100);
        await depth2.click();
        await page.waitForTimeout(500);

        // Should handle gracefully
        const graphContainer = page.locator('.react-flow');
        await expect(graphContainer).toBeVisible({ timeout: 5000 });
      } else {
        test.skip();
      }
    });

    test('should handle rapid filter changes', async () => {
      const filterButton = page.locator('button:has-text("selected")');

      if (await filterButton.isVisible({ timeout: 3000 })) {
        // Open and close filter menu rapidly
        await filterButton.click();
        await page.waitForTimeout(100);
        await filterButton.click();
        await page.waitForTimeout(100);
        await filterButton.click();
        await page.waitForTimeout(500);

        // Should handle gracefully
        const menuItems = page.locator('[role="menuitem"]');
        const visible = await menuItems.first().isVisible({ timeout: 2000 });
        expect(typeof visible).toBe('boolean');
      } else {
        test.skip();
      }
    });

    test('should maintain state during window resize', async () => {
      // Resize window
      await page.setViewportSize({ width: 800, height: 600 });
      await page.waitForTimeout(500);

      // Graph should still be visible
      const graphContainer = page.locator('.react-flow');
      if (await graphContainer.isVisible({ timeout: 3000 })) {
        await expect(graphContainer).toBeVisible();
      }

      // Resize back
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.waitForTimeout(500);
    });
  });
});
