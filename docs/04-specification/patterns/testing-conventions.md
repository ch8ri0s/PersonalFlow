# Testing Conventions - Playwright E2E Testing

## Overview

This document establishes comprehensive testing conventions for PersonalFlow CRM to ensure consistent, maintainable, and reliable Playwright end-to-end tests.

## data-testid Naming Convention

### Pattern

```
[feature]-[component]-[element]-[action?]
```

### Components

1. **feature**: Top-level feature area (lowercase, kebab-case)
2. **component**: Specific component name (lowercase, kebab-case)
3. **element**: Element type or semantic name (lowercase, kebab-case)
4. **action**: Optional action descriptor for interactive elements (lowercase, kebab-case)

### Feature Areas

| Feature Area | Prefix | Description |
|--------------|--------|-------------|
| Contacts | `contacts` | Contact management features |
| Companies | `companies` | Company intelligence and management |
| Duplicates | `duplicates` | Duplicate detection and merge workflows |
| Network | `network` | Network graph visualization |
| Settings | `settings` | Application settings and preferences |
| Gmail | `gmail` | Gmail integration and suggestions |
| Bulk Import | `bulk-import` | CSV import workflows |
| Navigation | `nav` | App navigation and sidebar |
| Modal | `modal` | Modal dialogs and overlays |
| Table | `table` | Virtualized tables and data grids |
| AI | `ai` | AI assistant and intelligence features |

### Element Types

| Element Type | Suffix | Usage |
|--------------|--------|-------|
| Button | `-button` | Clickable buttons |
| Input | `-input` | Text inputs, textareas |
| Select | `-select` | Dropdown selects |
| Checkbox | `-checkbox` | Checkbox inputs |
| Radio | `-radio` | Radio button inputs |
| Link | `-link` | Navigation links |
| Icon | `-icon` | Icon buttons or indicators |
| Label | `-label` | Text labels |
| Container | `-container` | Wrapper elements |
| Row | `-row` | Table or list rows |
| Cell | `-cell` | Table cells |
| Header | `-header` | Headers and titles |
| Panel | `-panel` | Side panels or sections |
| Card | `-card` | Card components |
| Badge | `-badge` | Status badges or chips |
| Menu | `-menu` | Dropdown menus |
| Tab | `-tab` | Tab navigation |
| Dialog | `-dialog` | Dialog containers |
| Toast | `-toast` | Toast notifications |
| Spinner | `-spinner` | Loading spinners |

### Action Descriptors

| Action | Suffix | Usage |
|--------|--------|-------|
| Add | `-add` | Create new item |
| Edit | `-edit` | Edit existing item |
| Delete | `-delete` | Delete item |
| Save | `-save` | Save changes |
| Cancel | `-cancel` | Cancel action |
| Confirm | `-confirm` | Confirm action |
| Close | `-close` | Close modal/panel |
| Open | `-open` | Open modal/panel |
| Submit | `-submit` | Submit form |
| Reset | `-reset` | Reset form |
| Search | `-search` | Search action |
| Filter | `-filter` | Filter action |
| Sort | `-sort` | Sort action |
| Expand | `-expand` | Expand section |
| Collapse | `-collapse` | Collapse section |
| Next | `-next` | Next step |
| Previous | `-previous` | Previous step |
| Merge | `-merge` | Merge entities |
| Import | `-import` | Import data |
| Export | `-export` | Export data |

### Examples

#### Contact Management

```typescript
// Contact table
data-testid="contacts-table-container"
data-testid="contacts-table-add-button"
data-testid="contacts-table-search-input"
data-testid="contacts-table-filter-select"
data-testid="contacts-table-row-{index}"
data-testid="contacts-table-cell-name"
data-testid="contacts-table-cell-email"
data-testid="contacts-table-actions-menu"

// Contact detail modal
data-testid="modal-contact-detail-container"
data-testid="modal-contact-detail-close-button"
data-testid="modal-contact-detail-edit-button"
data-testid="modal-contact-detail-delete-button"
data-testid="modal-contact-detail-firstname-input"
data-testid="modal-contact-detail-lastname-input"
data-testid="modal-contact-detail-email-input"
data-testid="modal-contact-detail-save-button"
data-testid="modal-contact-detail-cancel-button"

// Contact creation wizard
data-testid="contacts-create-wizard-container"
data-testid="contacts-create-wizard-step-1"
data-testid="contacts-create-wizard-step-2"
data-testid="contacts-create-wizard-next-button"
data-testid="contacts-create-wizard-previous-button"
data-testid="contacts-create-wizard-submit-button"
```

#### Duplicate Management

```typescript
// Duplicate list
data-testid="duplicates-list-container"
data-testid="duplicates-list-group-{groupId}"
data-testid="duplicates-list-group-card"
data-testid="duplicates-list-group-confidence-badge"
data-testid="duplicates-list-group-review-button"
data-testid="duplicates-list-group-dismiss-button"

// Duplicate merge modal
data-testid="modal-duplicate-merge-container"
data-testid="modal-duplicate-merge-source-card"
data-testid="modal-duplicate-merge-target-card"
data-testid="modal-duplicate-merge-field-{fieldName}-select"
data-testid="modal-duplicate-merge-confirm-button"
data-testid="modal-duplicate-merge-cancel-button"
data-testid="modal-duplicate-merge-preview-panel"
```

#### Company Intelligence

```typescript
// Company detail
data-testid="companies-detail-container"
data-testid="companies-detail-header"
data-testid="companies-detail-edit-button"
data-testid="companies-detail-contacts-tab"
data-testid="companies-detail-relationships-tab"
data-testid="companies-detail-ai-insights-panel"
data-testid="companies-detail-contacts-table"
data-testid="companies-detail-add-contact-button"
```

#### Gmail Integration

```typescript
// Gmail suggestions
data-testid="gmail-suggestions-panel"
data-testid="gmail-suggestions-card-{index}"
data-testid="gmail-suggestions-card-add-button"
data-testid="gmail-suggestions-card-dismiss-button"
data-testid="gmail-suggestions-bulk-add-button"
data-testid="gmail-suggestions-confidence-filter-select"
```

#### Settings

```typescript
// Settings panels
data-testid="settings-nav-general-tab"
data-testid="settings-nav-ai-tab"
data-testid="settings-nav-privacy-tab"
data-testid="settings-nav-integrations-tab"

// AI settings
data-testid="settings-ai-provider-select"
data-testid="settings-ai-ollama-url-input"
data-testid="settings-ai-test-connection-button"
data-testid="settings-ai-save-button"

// Privacy settings
data-testid="settings-privacy-consent-checkbox"
data-testid="settings-privacy-local-mode-checkbox"
data-testid="settings-privacy-save-button"
```

#### Bulk Import

```typescript
// Import workflow
data-testid="bulk-import-wizard-container"
data-testid="bulk-import-wizard-upload-button"
data-testid="bulk-import-wizard-file-input"
data-testid="bulk-import-wizard-mapping-panel"
data-testid="bulk-import-wizard-mapping-field-{index}-select"
data-testid="bulk-import-wizard-preview-table"
data-testid="bulk-import-wizard-import-button"
data-testid="bulk-import-wizard-cancel-button"
```

#### Navigation

```typescript
// Sidebar
data-testid="nav-sidebar-container"
data-testid="nav-sidebar-toggle-button"
data-testid="nav-sidebar-dashboard-link"
data-testid="nav-sidebar-contacts-link"
data-testid="nav-sidebar-companies-link"
data-testid="nav-sidebar-duplicates-link"
data-testid="nav-sidebar-network-link"
data-testid="nav-sidebar-settings-link"
```

#### Network Graph

```typescript
// Network visualization
data-testid="network-graph-container"
data-testid="network-graph-canvas"
data-testid="network-graph-zoom-in-button"
data-testid="network-graph-zoom-out-button"
data-testid="network-graph-reset-button"
data-testid="network-graph-filter-panel"
data-testid="network-graph-filter-entity-type-select"
data-testid="network-graph-node-{entityId}"
data-testid="network-graph-edge-{relationId}"
```

#### Virtualized Tables

```typescript
// Virtual table
data-testid="table-virtualized-container"
data-testid="table-virtualized-header-row"
data-testid="table-virtualized-header-cell-{columnId}"
data-testid="table-virtualized-body"
data-testid="table-virtualized-row-{index}"
data-testid="table-virtualized-cell-{columnId}-{index}"
data-testid="table-virtualized-pagination-container"
data-testid="table-virtualized-pagination-next-button"
data-testid="table-virtualized-pagination-previous-button"
data-testid="table-virtualized-pagination-page-input"
```

## Playwright Selector Best Practices

### Priority Order

1. **data-testid** (Preferred) - Explicit test selectors
2. **Accessibility tree** (Recommended) - Role-based selectors
3. **Text content** (Use sparingly) - Visible text matching
4. **CSS selectors** (Avoid) - Brittle, implementation-dependent

### Recommended Selectors

```typescript
// ✅ GOOD: data-testid
await page.getByTestId('contacts-table-add-button').click();

// ✅ GOOD: Accessibility role
await page.getByRole('button', { name: 'Add Contact' }).click();

// ✅ GOOD: Accessibility label
await page.getByLabel('First Name').fill('John');

// ⚠️ USE SPARINGLY: Text content
await page.getByText('Add Contact').click();

// ❌ AVOID: CSS selectors
await page.locator('.btn-primary').click();

// ❌ AVOID: XPath
await page.locator('//button[@class="btn-primary"]').click();
```

### Combining Selectors

```typescript
// Find input within specific container
await page
  .getByTestId('modal-contact-detail-container')
  .getByLabel('Email')
  .fill('john@example.com');

// Find button within table row
await page
  .getByTestId('contacts-table-row-0')
  .getByRole('button', { name: 'Edit' })
  .click();

// Find specific table cell
await page
  .getByTestId('contacts-table-row-0')
  .getByTestId('contacts-table-cell-email')
  .textContent();
```

## Async State Testing Patterns

### Loading States

```typescript
// Wait for loading to appear
await expect(page.getByTestId('contacts-table-spinner')).toBeVisible();

// Wait for loading to disappear
await expect(page.getByTestId('contacts-table-spinner')).not.toBeVisible();

// Wait for content to load
await expect(page.getByTestId('contacts-table-row-0')).toBeVisible();
```

### IPC Communication

```typescript
// Wait for IPC response
const responsePromise = page.waitForEvent('console',
  msg => msg.text().includes('IPC: entity:create success')
);
await page.getByTestId('contacts-create-wizard-submit-button').click();
await responsePromise;
```

### Real-time Updates

```typescript
// Wait for real-time data update
await page.getByTestId('contacts-table-add-button').click();
// ... fill form and submit ...
await expect(page.getByTestId('contacts-table-row-0')).toContainText('John Doe');

// Verify subscription updates
await expect(page.getByTestId('contacts-count-badge')).toContainText('1');
```

### Error States

```typescript
// Test error boundary activation
await page.route('**/kg/entity/create', route =>
  route.fulfill({ status: 500 })
);
await page.getByTestId('contacts-create-wizard-submit-button').click();
await expect(page.getByTestId('error-boundary-message')).toBeVisible();
await expect(page.getByTestId('error-boundary-retry-button')).toBeVisible();
```

## Component Isolation Patterns

### Modal Dialogs

```typescript
// Test modal opens
await page.getByTestId('contacts-table-add-button').click();
await expect(page.getByTestId('modal-contact-create-container')).toBeVisible();

// Test modal closes on cancel
await page.getByTestId('modal-contact-create-cancel-button').click();
await expect(page.getByTestId('modal-contact-create-container')).not.toBeVisible();

// Test modal closes on overlay click
await page.getByTestId('contacts-table-add-button').click();
await page.locator('[data-radix-dialog-overlay]').click({ position: { x: 0, y: 0 } });
await expect(page.getByTestId('modal-contact-create-container')).not.toBeVisible();
```

### Form Isolation

```typescript
// Test form validation without submission
await page.getByTestId('modal-contact-detail-firstname-input').fill('');
await page.getByTestId('modal-contact-detail-save-button').click();
await expect(page.getByText('First name is required')).toBeVisible();

// Test form reset
await page.getByTestId('modal-contact-detail-firstname-input').fill('John');
await page.getByTestId('modal-contact-detail-reset-button').click();
await expect(page.getByTestId('modal-contact-detail-firstname-input')).toHaveValue('');
```

### Component State Isolation

```typescript
// Test component renders correctly with empty state
await page.goto('/contacts');
await expect(page.getByTestId('contacts-table-empty-state')).toBeVisible();
await expect(page.getByText('No contacts found')).toBeVisible();

// Test component updates when data loads
// ... create contact via API ...
await page.reload();
await expect(page.getByTestId('contacts-table-empty-state')).not.toBeVisible();
await expect(page.getByTestId('contacts-table-row-0')).toBeVisible();
```

## Accessibility Testing Patterns

### Keyboard Navigation

```typescript
// Test tab navigation through form
await page.getByTestId('modal-contact-detail-firstname-input').focus();
await page.keyboard.press('Tab');
await expect(page.getByTestId('modal-contact-detail-lastname-input')).toBeFocused();
await page.keyboard.press('Tab');
await expect(page.getByTestId('modal-contact-detail-email-input')).toBeFocused();

// Test escape key closes modal
await page.keyboard.press('Escape');
await expect(page.getByTestId('modal-contact-detail-container')).not.toBeVisible();

// Test enter key submits form
await page.getByTestId('modal-contact-detail-firstname-input').fill('John');
await page.keyboard.press('Enter');
await expect(page.getByText('Contact created successfully')).toBeVisible();
```

### Screen Reader Support

```typescript
// Test ARIA labels
await expect(page.getByRole('button', { name: 'Add Contact' })).toBeVisible();
await expect(page.getByRole('textbox', { name: 'First Name' })).toBeVisible();
await expect(page.getByRole('combobox', { name: 'AI Provider' })).toBeVisible();

// Test ARIA live regions
await page.getByTestId('contacts-create-wizard-submit-button').click();
const liveRegion = page.locator('[aria-live="polite"]');
await expect(liveRegion).toContainText('Contact created successfully');
```

### Focus Management

```typescript
// Test focus trap in modal
await page.getByTestId('contacts-table-add-button').click();
const modal = page.getByTestId('modal-contact-create-container');
await expect(modal.getByTestId('modal-contact-create-firstname-input')).toBeFocused();

// Tab through all focusable elements
await page.keyboard.press('Tab'); // Last name
await page.keyboard.press('Tab'); // Email
await page.keyboard.press('Tab'); // Save button
await page.keyboard.press('Tab'); // Cancel button
await page.keyboard.press('Tab'); // Should wrap to first input
await expect(modal.getByTestId('modal-contact-create-firstname-input')).toBeFocused();
```

## Test Organization

### File Structure

```
tests/e2e/
├── contact-management/
│   ├── contact-crud.test.ts
│   ├── contact-search.test.ts
│   ├── contact-detail.test.ts
│   └── contact-relationships.test.ts
├── duplicate-management/
│   ├── duplicate-detection.test.ts
│   ├── duplicate-merge.test.ts
│   └── duplicate-review.test.ts
├── company-intelligence/
│   ├── company-crud.test.ts
│   ├── company-contacts.test.ts
│   └── company-insights.test.ts
├── network-graph/
│   ├── network-visualization.test.ts
│   ├── network-filters.test.ts
│   └── network-navigation.test.ts
├── settings/
│   ├── settings-general.test.ts
│   ├── settings-ai.test.ts
│   └── settings-privacy.test.ts
├── bulk-operations/
│   ├── bulk-import.test.ts
│   ├── bulk-add-contacts.test.ts
│   └── bulk-merge.test.ts
└── helpers/
    └── test-helpers.ts
```

### Test Naming

```typescript
// ✅ GOOD: Descriptive test names
test('should create new contact with all fields filled', async ({ page }) => {
  // ...
});

test('should display validation error when required fields are empty', async ({ page }) => {
  // ...
});

test('should merge duplicate contacts and preserve all data', async ({ page }) => {
  // ...
});

// ❌ AVOID: Vague test names
test('contact creation', async ({ page }) => {
  // ...
});

test('test merge', async ({ page }) => {
  // ...
});
```

### Test Setup/Teardown

```typescript
import { test, expect } from '@playwright/test';

test.describe('Contact CRUD Operations', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to page
    await page.goto('/contacts');

    // Wait for initial load
    await expect(page.getByTestId('contacts-table-container')).toBeVisible();
  });

  test.afterEach(async ({ page }) => {
    // Clean up test data if needed
    await page.evaluate(() => {
      // Call cleanup IPC handler
      window.kg.entity.deleteAll({ entity_type: 'Contact' });
    });
  });

  test('should create contact', async ({ page }) => {
    // Test implementation
  });
});
```

## Performance Testing

### Virtualized Table Performance

```typescript
test('should render large contact list without lag', async ({ page }) => {
  // Create 1000 test contacts
  await page.evaluate(() => {
    const contacts = Array.from({ length: 1000 }, (_, i) => ({
      first_name: `Contact ${i}`,
      last_name: `Doe`,
      email: `contact${i}@example.com`,
    }));
    return window.kg.workflow.bulkImportContacts(contacts);
  });

  await page.goto('/contacts');

  // Measure render time
  const startTime = Date.now();
  await expect(page.getByTestId('contacts-table-container')).toBeVisible();
  const renderTime = Date.now() - startTime;

  expect(renderTime).toBeLessThan(1000); // Should render in < 1s

  // Test scroll performance
  const table = page.getByTestId('table-virtualized-body');
  await table.evaluate(el => el.scrollTop = 10000);
  await expect(page.getByTestId('contacts-table-row-500')).toBeVisible();
});
```

## Test Utilities

All test helper functions should be located in `tests/e2e/helpers/test-helpers.ts`.

See [Test Helper Functions](#test-helper-functions) section below.

## CI/CD Integration

### GitHub Actions Configuration

```yaml
# .github/workflows/e2e-tests.yml
name: E2E Tests

on:
  pull_request:
    branches: [dev, main]
  push:
    branches: [dev, main]

jobs:
  test:
    runs-on: macos-latest

    steps:
      - uses: actions/checkout@v3

      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: '22'

      - name: Install dependencies
        run: npm ci

      - name: Run E2E tests
        run: npm run test:e2e

      - name: Upload test results
        if: always()
        uses: actions/upload-artifact@v3
        with:
          name: playwright-results
          path: test-results/
```

## Test Helper Functions

Location: `tests/e2e/helpers/test-helpers.ts`

```typescript
import { Page, expect } from '@playwright/test';

export class ContactTestHelpers {
  static async createContact(page: Page, contact: {
    firstName: string;
    lastName: string;
    email?: string;
  }) {
    await page.getByTestId('contacts-table-add-button').click();
    await expect(page.getByTestId('modal-contact-create-container')).toBeVisible();

    await page.getByTestId('modal-contact-create-firstname-input').fill(contact.firstName);
    await page.getByTestId('modal-contact-create-lastname-input').fill(contact.lastName);
    if (contact.email) {
      await page.getByTestId('modal-contact-create-email-input').fill(contact.email);
    }

    await page.getByTestId('modal-contact-create-submit-button').click();
    await expect(page.getByText('Contact created successfully')).toBeVisible();
  }

  static async deleteContact(page: Page, index: number) {
    await page.getByTestId(`contacts-table-row-${index}`)
      .getByTestId('contacts-table-actions-menu')
      .click();
    await page.getByTestId('contacts-table-delete-button').click();
    await page.getByTestId('modal-confirm-delete-button').click();
    await expect(page.getByText('Contact deleted successfully')).toBeVisible();
  }

  static async searchContact(page: Page, query: string) {
    await page.getByTestId('contacts-table-search-input').fill(query);
    await page.waitForTimeout(500); // Debounce
  }
}

export class TableTestHelpers {
  static async waitForTableLoad(page: Page, testId: string) {
    await expect(page.getByTestId(`${testId}-spinner`)).not.toBeVisible();
    await expect(page.getByTestId(`${testId}-container`)).toBeVisible();
  }

  static async getRowCount(page: Page, testId: string): Promise<number> {
    const rows = await page.getByTestId(new RegExp(`${testId}-row-\\d+`)).count();
    return rows;
  }

  static async sortByColumn(page: Page, testId: string, columnId: string) {
    await page.getByTestId(`${testId}-header-cell-${columnId}`).click();
  }

  static async goToPage(page: Page, testId: string, pageNumber: number) {
    await page.getByTestId(`${testId}-pagination-page-input`).fill(String(pageNumber));
    await page.keyboard.press('Enter');
  }
}

export class ModalTestHelpers {
  static async waitForModalOpen(page: Page, testId: string) {
    await expect(page.getByTestId(`modal-${testId}-container`)).toBeVisible();
  }

  static async waitForModalClose(page: Page, testId: string) {
    await expect(page.getByTestId(`modal-${testId}-container`)).not.toBeVisible();
  }

  static async closeModal(page: Page, testId: string) {
    await page.getByTestId(`modal-${testId}-close-button`).click();
    await this.waitForModalClose(page, testId);
  }

  static async submitModal(page: Page, testId: string) {
    await page.getByTestId(`modal-${testId}-submit-button`).click();
  }
}

export class NavigationTestHelpers {
  static async navigateTo(page: Page, route: string) {
    await page.getByTestId(`nav-sidebar-${route}-link`).click();
    await expect(page).toHaveURL(new RegExp(`/${route}`));
  }

  static async toggleSidebar(page: Page) {
    await page.getByTestId('nav-sidebar-toggle-button').click();
  }
}

export class FormTestHelpers {
  static async fillForm(page: Page, formTestId: string, fields: Record<string, string>) {
    for (const [fieldName, value] of Object.entries(fields)) {
      await page.getByTestId(`${formTestId}-${fieldName}-input`).fill(value);
    }
  }

  static async submitForm(page: Page, formTestId: string) {
    await page.getByTestId(`${formTestId}-submit-button`).click();
  }

  static async resetForm(page: Page, formTestId: string) {
    await page.getByTestId(`${formTestId}-reset-button`).click();
  }

  static async expectValidationError(page: Page, message: string) {
    await expect(page.getByText(message)).toBeVisible();
  }
}

export class AsyncTestHelpers {
  static async waitForIPC(page: Page, channel: string, timeout = 5000) {
    return page.waitForEvent('console', {
      predicate: msg => msg.text().includes(`IPC: ${channel}`),
      timeout,
    });
  }

  static async waitForLoadingComplete(page: Page, testId: string) {
    await expect(page.getByTestId(`${testId}-spinner`)).not.toBeVisible({ timeout: 10000 });
  }

  static async waitForToast(page: Page, message: string) {
    await expect(page.getByTestId('toast-notification')).toContainText(message);
  }
}
```

## Maintenance Guidelines

### Adding New Components

1. Add data-testid attributes following the naming convention
2. Create corresponding test file in appropriate directory
3. Add test cases for all user interactions
4. Document any new test patterns in this file

### Updating Existing Components

1. Preserve existing data-testid values unless renaming is necessary
2. Update corresponding tests if component behavior changes
3. Add new test cases for new functionality
4. Update this document if new patterns emerge

### Test Review Checklist

- [ ] All interactive elements have data-testid attributes
- [ ] data-testid values follow the naming convention
- [ ] Tests use accessibility selectors where possible
- [ ] Async states are properly tested (loading, error, success)
- [ ] Component isolation is maintained
- [ ] Keyboard navigation is tested
- [ ] Error boundaries are tested
- [ ] Performance is acceptable for large datasets

## References

- [Playwright Best Practices](https://playwright.dev/docs/best-practices)
- [Playwright Locators](https://playwright.dev/docs/locators)
- [Playwright Accessibility Testing](https://playwright.dev/docs/accessibility-testing)
- [PersonalFlow CLAUDE.md](/CLAUDE.md)
- [Frontend CLAUDE.md](/frontend/CLAUDE.md)
