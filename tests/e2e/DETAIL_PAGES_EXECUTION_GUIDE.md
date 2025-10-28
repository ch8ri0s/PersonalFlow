# Detail Pages E2E Tests - Execution Guide

## Quick Start

### Run All Detail Page Tests
```bash
npm run test:e2e -- contact-detail.electron.spec.ts company-detail.electron.spec.ts
```

### Run Individual Test Files
```bash
# Contact Detail Page tests only
npm run test:e2e -- contact-detail.electron.spec.ts

# Company Detail Page tests only
npm run test:e2e -- company-detail.electron.spec.ts
```

## Debugging Tests

### Visual Mode (Headed Browser)
```bash
npm run test:e2e -- contact-detail.electron.spec.ts --headed
```

### Debug Mode (Step-by-Step)
```bash
npm run test:e2e -- contact-detail.electron.spec.ts --debug
```

### Run Specific Test Suite
```bash
# Run only "Information Tab" tests for Contact Detail
npm run test:e2e -- contact-detail.electron.spec.ts -g "Information Tab"

# Run only "Edit Contact" tests
npm run test:e2e -- contact-detail.electron.spec.ts -g "Edit Contact"
```

### Run Single Test
```bash
# Use .only() in the test file, then run:
npm run test:e2e -- contact-detail.electron.spec.ts
```

## Test Artifacts

### Screenshots (On Failure)
Location: `tests/e2e-results/`

Screenshots are automatically captured when tests fail.

### Videos (On Failure)
Location: `tests/e2e-results/`

Videos are recorded for failing tests by default.

### HTML Report
```bash
# Generate and open HTML report
npx playwright show-report
```

## Prerequisites

### 1. Electron App Must Be Running
The tests connect to a running Electron development server:

```bash
# Terminal 1: Start the app
npm run dev

# Terminal 2: Run tests
npm run test:e2e -- contact-detail.electron.spec.ts
```

### 2. Database State
Tests create their own test data with unique identifiers to avoid conflicts. However, ensure:
- Database is accessible at standard location
- No database migrations are pending
- Test user has proper permissions

### 3. Environment Variables
```bash
# Disable AI services for faster tests (optional)
export DISABLE_AI_SERVICES=true
export DISABLE_KNOWLEDGE_GRAPH=false
```

## Test Data Management

### Unique Test Data
All tests use timestamp-based unique identifiers:
```typescript
// Example: DetailTest1730153280123
const testContact = generateUniqueTestContact('DetailTest');
```

### Cleanup
Tests automatically clean up created data in `afterAll` hooks.

Manual cleanup (if needed):
```bash
# Delete test contacts/companies via UI
# Or reset test database
```

## Common Issues & Solutions

### Issue: Tests Timeout
**Solution**: Increase timeout in test file
```typescript
test.setTimeout(60000); // 60 seconds
```

### Issue: Cannot Find Elements
**Solution**: Check if UI has changed, update selectors in Page Object Models
```typescript
// Update in contact-detail-page.ts or company-detail-page.ts
this.editButton = page.getByRole('button', { name: /new edit text/i });
```

### Issue: Database Connection Errors
**Solution**: Ensure app is running and database is initialized
```bash
npm run dev
# Wait for "App ready" message
```

### Issue: Flaky Tests
**Solution**: Add explicit waits
```typescript
await page.waitForLoadState('domcontentloaded');
await element.waitFor({ state: 'visible', timeout: 10000 });
```

## Test Performance

### Parallel Execution
Playwright config is set to `workers: 1` for Electron tests (sequential execution required).

To run tests faster:
- Run different test files in parallel in separate terminals
- Use `.only()` to focus on specific tests during development

### Skip Tests Temporarily
```typescript
test.skip('should do something', async () => {
  // This test will be skipped
});
```

## CI/CD Integration

### GitHub Actions Example
```yaml
name: E2E Tests - Detail Pages

on:
  push:
    branches: [main, dev]
  pull_request:
    branches: [main, dev]

jobs:
  e2e-tests:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
      - run: npm ci
      - run: npm run build
      - run: npm run test:e2e -- contact-detail.electron.spec.ts
      - run: npm run test:e2e -- company-detail.electron.spec.ts
      - uses: actions/upload-artifact@v3
        if: failure()
        with:
          name: test-artifacts
          path: tests/e2e-results/
```

## Test Coverage Verification

### Count Tests
```bash
# Count total test scenarios
grep -r "test('should" tests/e2e/contact-detail.electron.spec.ts | wc -l
grep -r "test('should" tests/e2e/company-detail.electron.spec.ts | wc -l
```

### Coverage Report
```bash
# Run tests with coverage
npm run test:e2e -- contact-detail.electron.spec.ts --reporter=html

# Open report
open playwright-report/index.html
```

## Best Practices for Adding New Tests

### 1. Use Page Object Model
```typescript
// DON'T do this in test file:
await page.click('button[type="submit"]');

// DO use Page Object:
await contactDetailPage.clickEdit();
```

### 2. Follow Existing Patterns
```typescript
test.describe('New Feature', () => {
  test('should perform action', async () => {
    // Arrange
    await contactDetailPage.navigateToContact(testContactId);

    // Act
    await contactDetailPage.performAction();

    // Assert
    expect(await contactDetailPage.getResult()).toBe(expected);
  });
});
```

### 3. Add Descriptive Test Names
```typescript
// GOOD
test('should display all header action buttons when page loads', async () => {

// BAD
test('buttons', async () => {
```

### 4. Handle Async Properly
```typescript
// GOOD - await all async operations
await contactDetailPage.switchToTab('notes');
await expect(element).toBeVisible();

// BAD - missing await
contactDetailPage.switchToTab('notes'); // Forgot await!
```

## Maintenance Checklist

### When UI Changes
- [ ] Update Page Object Model selectors
- [ ] Run all affected tests
- [ ] Update test coverage documentation
- [ ] Check for breaking changes in assertions

### When Adding New Features
- [ ] Add tests to appropriate describe block
- [ ] Add new Page Object methods if needed
- [ ] Update test coverage summary
- [ ] Verify tests pass in CI/CD

### Monthly Maintenance
- [ ] Review and remove flaky tests
- [ ] Update dependencies (Playwright, etc.)
- [ ] Optimize slow tests
- [ ] Clean up test artifacts

## Troubleshooting Commands

### View Playwright Version
```bash
npx playwright --version
```

### List All Tests
```bash
npx playwright test --list
```

### Update Playwright
```bash
npm install -D @playwright/test@latest
```

### Clear Test Cache
```bash
rm -rf tests/e2e-results/
rm -rf playwright-report/
```

## Support & Resources

### Documentation
- [Playwright Docs](https://playwright.dev/docs/intro)
- [Playwright Best Practices](https://playwright.dev/docs/best-practices)
- [PersonalFlow Testing Guide](/CLAUDE.md)

### Internal Resources
- Test Coverage Summary: `tests/e2e/DETAIL_PAGES_TEST_COVERAGE.md`
- Helper Functions: `tests/e2e/helpers/`
- Existing E2E Tests: `tests/e2e/*.electron.spec.ts`

### Getting Help
- Check test artifacts in `tests/e2e-results/`
- Review test logs and screenshots
- Use `--debug` mode to step through tests
- Consult PersonalFlow testing team

---

**Last Updated**: 2025-10-28
**Test Framework**: Playwright v1.54.2
**Total Test Files**: 2 (Contact + Company Detail)
**Total Test Scenarios**: 85+
**Total Lines of Code**: 1,977
