# PersonalFlow E2E Tests - Critical Workflows

## Overview

This guide covers comprehensive end-to-end tests for PersonalFlow's critical user workflows. Tests are organized by feature area and use the Page Object Model (POM) pattern for maintainability and reusability.

## Test Coverage

### 1. Contact Management Workflow (`contact-management.electron.spec.ts`)

Complete lifecycle testing for contact operations:

- **Contact Creation**
  - Create with all fields (name, email, phone, company, job title)
  - Create with minimal required fields
  - Create without email
  - Create without phone

- **Contact Editing**
  - Edit contact details
  - Cancel editing without saving changes

- **Contact Deletion**
  - Delete contact with confirmation dialog
  - Cancel deletion operation

- **Contact Company Relationship**
  - Link contact to company
  - Verify relationship persistence

- **Contact Search**
  - Search by first name
  - Search by email address
  - Verify search result display

- **Data Persistence**
  - Verify contact data persists across navigation

**Total Tests**: 11

### 2. Company Management Workflow (`company-management.electron.spec.ts`)

Complete lifecycle testing for company operations:

- **Company Creation**
  - Create with all fields (name, industry, location, website, description)
  - Create with minimal required fields
  - Create from test fixtures
  - Verify company display in list

- **Company Editing**
  - Edit company details
  - Cancel editing without saving

- **Company Deletion**
  - Delete company with confirmation
  - Cancel deletion operation

- **Company Details**
  - View company details page
  - Verify details display

- **Company Search**
  - Search companies by name
  - Clear search results

- **Company Listing**
  - Display company count
  - Display multiple companies
  - Verify list updates

- **Data Persistence**
  - Verify company data persists across navigation

**Total Tests**: 13

### 3. Search Workflow (`search-workflow.electron.spec.ts`)

Unified search functionality across the application:

- **Contact Search**
  - Search by first name
  - Search by email address
  - Search by company name
  - Display contact search results

- **Company Search**
  - Search companies by name
  - Display company in search results

- **Search Results**
  - Show result count
  - Handle empty search results
  - Click on search results to navigate

- **Search Filtering** (optional)
  - Filter results by type (contact, company, meeting)
  - Clear search and filters

- **Search Navigation**
  - Return to search from result details
  - Persist search across page navigation

**Total Tests**: 11

### 4. Meeting Workflow (`meeting-workflow.electron.spec.ts`)

Complete lifecycle testing for meeting operations:

- **Meeting Creation**
  - Create with all fields (title, date, time, location, video link)
  - Create with minimal fields
  - Create with video conference link
  - Create with location

- **Meeting Editing**
  - Edit meeting details
  - Verify updates persist

- **Meeting Deletion**
  - Delete meeting with confirmation
  - Cancel deletion

- **Meeting Participants**
  - Display participant count
  - Verify participant management

- **Meeting Search**
  - Search meetings by title

- **Data Persistence**
  - Verify meeting data persists across navigation

**Total Tests**: 9

## Total E2E Test Coverage

- **44 comprehensive end-to-end tests**
- **4 critical workflow suites**
- **Page Object Models** for: Contacts, Companies, Meetings, Search, Navigation
- **Test data generators** for unique, isolated test data
- **Failure screenshots and videos** for debugging

## Test Architecture

### Page Object Models (POMs)

Located in `/tests/e2e/pages/`:

```
BasePage.ts           - Base functionality (click, fill, screenshot, etc.)
ContactsPage.ts       - Contact CRUD operations
CompaniesPage.ts      - Company CRUD operations
MeetingsPage.ts       - Meeting CRUD operations
SearchPage.ts         - Unified search functionality
NavigationPage.ts     - Navigation between pages
index.ts              - Unified exports
```

### Test Fixtures & Data

Located in `/tests/e2e/fixtures/`:

```
test-data.ts
├── Contact generators
│   ├── generateTestContact()         - Unique test contacts
│   ├── generateTestContacts()        - Batch test contacts
│   └── testContactFixtures           - Predefined fixtures
├── Company generators
│   ├── generateTestCompany()         - Unique test companies
│   ├── generateTestCompanies()       - Batch test companies
│   └── testCompanyFixtures           - Predefined fixtures
├── Meeting generators
│   ├── generateTestMeeting()         - Unique test meetings
│   ├── generateTestMeetings()        - Batch test meetings
│   └── testMeetingFixtures           - Predefined fixtures
└── Utilities
    ├── generateTimestamp()           - Unique IDs
    ├── randomInt()                   - Random values
    ├── generateUniqueName()          - Avoid naming conflicts
    └── wait()                        - Async delays
```

### Test Specs

Located in `/tests/e2e/specs/`:

```
contact-management.electron.spec.ts      - Contact CRUD workflows
company-management.electron.spec.ts      - Company CRUD workflows
search-workflow.electron.spec.ts         - Search functionality
meeting-workflow.electron.spec.ts        - Meeting workflows
```

## Running Tests

### Prerequisites

```bash
# Install Playwright browsers (one-time setup)
npx playwright install

# Build Electron app for testing
npm run build:electron
```

### Test Execution Commands

```bash
# Run all E2E tests
npm run test:e2e

# Run specific test file
npm run test:e2e tests/e2e/specs/contact-management.electron.spec.ts

# Run tests by pattern
npm run test:e2e -- --grep "Contact Creation"

# Run with UI mode (interactive debugging)
npm run test:e2e:ui

# Run in headed mode (visible Electron window)
npm run test:e2e:headed

# Debug mode with step-by-step execution
npm run test:e2e:debug

# View HTML test report
npx playwright show-report
```

### Configuration

Playwright configuration is in `playwright.config.ts`:

- **Test directory**: `tests/e2e/`
- **Test match pattern**: `**/*.electron.spec.ts`
- **Timeout**: 60 seconds per test
- **Expect timeout**: 10 seconds
- **Workers**: 1 (Electron requires sequential execution)
- **Retries**: 2 on CI, 0 locally
- **Reporters**: HTML, JSON, JUnit, console

## Test Data Management

### Unique Test Data Generation

All tests use unique, timestamp-based test data to prevent conflicts:

```typescript
// Generates contact with unique ID: Contact1234567890_User123
const contact = generateTestContact('Contact');

// Generates meeting with unique timestamp
const meeting = generateTestMeeting('Meeting');

// Batch generation
const contacts = generateTestContacts(5, 'Batch');
```

### Test Fixtures

Pre-defined fixtures for specific scenarios:

```typescript
import {
  testContactFixtures,
  testCompanyFixtures,
} from '../fixtures/test-data';

// Use predefined test data
const contact = testContactFixtures.searchable;
const company = testCompanyFixtures.techCorp;
```

### Data Isolation

- **In-memory isolation**: Each test creates its own data
- **Timestamp-based naming**: Prevents naming conflicts
- **Cleanup on failure**: Playwright captures screenshots/videos on failure
- **No shared test database**: Tests are completely isolated

## Best Practices

### 1. Test Isolation

Each test is self-contained and creates its own test data:

```typescript
test('should create and delete contact', async () => {
  const testData = generateTestContact('Isolated');
  // Test only uses this unique contact
  // No dependencies on other tests
});
```

### 2. Use Page Objects

Always use POM for UI interactions:

```typescript
// Good
await contactsPage.openAddContactModal();
await contactsPage.fillContactForm(data);

// Avoid
await page.click('button:has-text("Add")');
await page.fill('input[name="firstName"]', 'John');
```

### 3. Meaningful Assertions

Assert outcomes, not implementation:

```typescript
// Good
const exists = await contactsPage.isContactInList(contactName);
expect(exists).toBe(true);

// Avoid
const count = await page.locator('[data-testid="contact-row"]').count();
expect(count).toBe(42); // Too specific
```

### 4. Descriptive Test Names

Clear test names that describe the behavior:

```typescript
// Good
test('should search contacts by email', async () => { ... });

// Avoid
test('search test 1', async () => { ... });
test('e2e test', async () => { ... });
```

### 5. Proper Wait Strategies

Use appropriate waits for different operations:

```typescript
// Wait for page load
await contactsPage.waitForLoad();

// Wait for specific element
await contactsPage.waitForElement('[data-testid="contact-row"]');

// Wait for modal with timeout
await expect(modal).toBeVisible({ timeout: 5000 });

// Small delay for UI updates
await page.waitForTimeout(500);
```

## Debugging Tests

### Debug Mode

Run tests with step-by-step execution:

```bash
npm run test:e2e:debug
```

### Headed Mode

See the Electron app while tests run:

```bash
npm run test:e2e:headed
```

### UI Mode

Interactive test execution with debug tools:

```bash
npm run test:e2e:ui
```

### View Reports

HTML report with detailed execution logs:

```bash
npx playwright show-report
```

### Screenshots and Videos

Available in `tests/e2e-results/` on test failure:

- Screenshots: `*.png` files
- Videos: `*.webm` files for failed tests
- Traces: `trace.zip` for detailed debugging

### Common Issues

**Test Timeouts**

- Increase timeout in playwright.config.ts
- Check if app is launching properly
- Verify no blocking dialogs

**Element Not Found**

- Update selectors if UI changed
- Check page has fully loaded
- Add data-testid attributes to UI

**Modal Not Appearing**

- Verify button is clickable
- Add explicit waits for modal visibility
- Check for z-index or stacking context issues

**Search Not Working**

- Verify search endpoint is available
- Check network requests in DevTools
- Increase search wait time

## CI/CD Integration

### GitHub Actions Example

```yaml
- name: Build Electron App
  run: npm run build:electron

- name: Run E2E Tests
  run: npm run test:e2e
  env:
    CI: true

- name: Upload Test Results
  if: always()
  uses: actions/upload-artifact@v3
  with:
    name: e2e-reports
    path: tests/e2e-reports/

- name: Publish Test Report
  if: always()
  uses: daun/playwright-report-comment@v3
```

## Performance Considerations

### Test Execution Time

- Individual tests: < 30 seconds
- Contact management suite: ~5 minutes
- Company management suite: ~6 minutes
- Search workflow: ~5 minutes
- Meeting workflow: ~4 minutes
- **Total suite**: ~20 minutes

### Optimization Tips

- Use in-memory test data
- Minimize network requests
- Batch assertions when possible
- Avoid unnecessary waits
- Use single worker for Electron (required)

## Extending Tests

### Adding New Workflows

1. **Create test spec file** in `tests/e2e/specs/`
2. **Create page objects** in `tests/e2e/pages/`
3. **Add test fixtures** to `tests/e2e/fixtures/test-data.ts`
4. **Follow naming conventions**: `*.electron.spec.ts`
5. **Use existing page objects** when possible

### Example: New Feature Test

```typescript
// tests/e2e/specs/new-feature.electron.spec.ts
import { test, expect } from '@playwright/test';
import { NewFeaturePage } from '../pages/NewFeaturePage';
import { NavigationPage } from '../pages/NavigationPage';

test.describe('New Feature Workflow', () => {
  let page: NewFeaturePage;
  let navigation: NavigationPage;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext();
    const mainPage = await context.newPage();

    page = new NewFeaturePage(mainPage);
    navigation = new NavigationPage(mainPage);
  });

  test('should test new feature', async () => {
    await navigation.goToNewFeature();
    // Your test here
  });
});
```

## Maintenance

### Update Selectors

When UI changes:

```bash
# Run in headed mode to see actual UI
npm run test:e2e:headed

# Update selectors in page objects
# Verify with UI mode
npm run test:e2e:ui
```

### Review Test Coverage

Regularly review:

- Test failure rates
- Coverage gaps
- Performance degradation
- Maintenance burden

## Support

For issues or questions:

1. Check Playwright documentation: https://playwright.dev/
2. Review PersonalFlow CLAUDE.md for architecture
3. Check test reports in `tests/e2e-reports/`
4. Review test output and screenshots

## Related Documentation

- Playwright: https://playwright.dev/docs/intro
- Page Object Model: https://playwright.dev/docs/pom
- PersonalFlow Architecture: `/docs/`
- Vitest Unit Tests: `tests/unit/`
- Integration Tests: `tests/integration/`
