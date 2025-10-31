# PersonalFlow E2E Tests - Quick Start Guide

## 30-Second Setup

```bash
# 1. Install Playwright browsers (one-time)
npx playwright install

# 2. Build Electron app
npm run build:electron

# 3. Run all E2E tests
npm run test:e2e
```

## Common Commands

```bash
# Run all tests
npm run test:e2e

# Run specific suite
npm run test:e2e tests/e2e/specs/contact-management.electron.spec.ts

# Run with visual debugging
npm run test:e2e:ui

# Run in headed mode (see Electron window)
npm run test:e2e:headed

# Debug mode (step-by-step)
npm run test:e2e:debug

# View test report
npx playwright show-report
```

## Test Files Structure

```
tests/e2e/
├── pages/              # Page Object Models
│   ├── ContactsPage.ts
│   ├── CompaniesPage.ts      (NEW)
│   ├── MeetingsPage.ts       (NEW)
│   └── SearchPage.ts         (NEW)
├── specs/              # Test specifications
│   ├── contact-management.electron.spec.ts      (NEW - 11 tests)
│   ├── company-management.electron.spec.ts      (NEW - 13 tests)
│   ├── search-workflow.electron.spec.ts         (NEW - 11 tests)
│   └── meeting-workflow.electron.spec.ts        (NEW - 9 tests)
└── fixtures/           # Test data
    └── test-data.ts    (enhanced with company/meeting data)
```

## What's Tested

### Contact Management (11 tests)
- Create contacts (with/without fields)
- Edit contact details
- Delete contacts
- Link to company
- Search by name/email
- Data persistence

### Company Management (13 tests)
- Create companies
- Edit details
- Delete companies
- View company details
- Search companies
- List management
- Data persistence

### Search Workflow (11 tests)
- Search contacts by name/email
- Search companies
- Filter results
- Display results
- Navigate from search
- Empty result handling

### Meeting Workflow (9 tests)
- Create meetings
- Edit meetings
- Delete meetings
- Add video links
- Search meetings
- Participant management

## Debugging Tips

### Issue: Test Timeout
```bash
# 1. Run in headed mode to see what's happening
npm run test:e2e:headed

# 2. Check screenshots in tests/e2e-results/
# 3. Increase timeout in playwright.config.ts if needed
```

### Issue: Element Not Found
```bash
# 1. Run in UI mode to inspect
npm run test:e2e:ui

# 2. Update selector in page object file
# 3. Check if UI changed
```

### Issue: Test Fails Intermittently
```bash
# 1. Run in debug mode
npm run test:e2e:debug

# 2. Add explicit wait for element
await page.waitForSelector('[data-testid="element"]')

# 3. Increase timeout value
```

## Page Object Usage

### Creating Test Data
```typescript
import {
  generateTestContact,
  generateTestCompany,
  generateTestMeeting
} from './fixtures/test-data';

// Generate unique test data
const contact = generateTestContact('MyTest');
const company = generateTestCompany('MyCorp');
const meeting = generateTestMeeting('MyMeeting');
```

### Using Page Objects
```typescript
import { ContactsPage } from './pages/ContactsPage';

// Initialize page object
const contactsPage = new ContactsPage(page);

// Use page object methods
await contactsPage.openAddContactModal();
await contactsPage.fillContactForm(data);
await contactsPage.submitForm();

// Verify results
const exists = await contactsPage.isContactInList(data.firstName);
expect(exists).toBe(true);
```

## Key Commands Reference

| Command | Purpose |
|---------|---------|
| `npm run test:e2e` | Run all E2E tests |
| `npm run test:e2e:headed` | Run with visible browser |
| `npm run test:e2e:ui` | Interactive debugging UI |
| `npm run test:e2e:debug` | Step-by-step debugging |
| `npx playwright show-report` | View test report |
| `npm run build:electron` | Build app for testing |
| `npx playwright install` | Install browser binaries |

## Expected Results

### Test Statistics
- **Total Tests**: 44
- **Execution Time**: ~20-26 minutes
- **Expected Pass Rate**: 95%+

### Report Location
- HTML Report: `tests/e2e-reports/html/`
- JSON Results: `tests/e2e-reports/results.json`
- JUnit XML: `tests/e2e-reports/junit.xml`
- Screenshots: `tests/e2e-results/`
- Videos: `tests/e2e-results/` (on failure)

## Test Data Isolation

All tests use **unique, timestamp-based data**:
- No test conflicts
- No data cleanup needed
- Fully isolated execution
- Can run in any order

Example: `Contact1730000000_User123@example.com`

## Writing New Tests

1. Create file: `tests/e2e/specs/new-feature.electron.spec.ts`
2. Use existing page objects or create new ones
3. Use test data generators for isolation
4. Follow naming pattern: `*.electron.spec.ts`

```typescript
import { test, expect } from '@playwright/test';
import { ContactsPage } from '../pages/ContactsPage';
import { generateTestContact } from '../fixtures/test-data';

test('should do something', async ({ page }) => {
  const contactsPage = new ContactsPage(page);
  const testData = generateTestContact('MyTest');

  // Your test here
  expect(true).toBe(true);
});
```

## CI/CD Integration

Tests are ready for GitHub Actions:

```yaml
- name: Build and Test
  run: |
    npm run build:electron
    npm run test:e2e
```

## Troubleshooting Checklist

- [ ] Playwright browsers installed: `npx playwright install`
- [ ] Electron app built: `npm run build:electron`
- [ ] Running from project root: `pwd` should show PersonalFlow
- [ ] Node version >= 22: `node --version`
- [ ] NPM dependencies installed: `npm install`
- [ ] No other tests running: `npm run clean:vitest`

## Resources

- **Full Guide**: [E2E_TESTS_GUIDE.md](./E2E_TESTS_GUIDE.md)
- **Implementation Details**: [E2E_IMPLEMENTATION_SUMMARY.md](./E2E_IMPLEMENTATION_SUMMARY.md)
- **Playwright Docs**: https://playwright.dev/
- **PersonalFlow Architecture**: `/docs/`

## Quick Test Run

```bash
# Build and run tests (5-10 minutes)
npm run build:electron && npm run test:e2e
```

---

**Ready to test?** Run: `npm run test:e2e`
