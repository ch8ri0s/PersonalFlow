# PersonalFlow CRM - End-to-End (E2E) Tests

## Overview

This directory contains comprehensive end-to-end tests for PersonalFlow CRM using Playwright. The tests are specifically designed for the Electron desktop application and cover complete user workflows.

## Test Structure

### Core Test Files

1. **`basic-functionality.electron.spec.ts`**
   - Application startup and window management
   - Basic navigation between pages
   - Performance testing (startup time)

2. **`contact-crud.electron.spec.ts`**
   - Comprehensive Contact CRUD operations
   - Contact creation with full form validation
   - Contact editing through modals and inline editing
   - Contact deletion with confirmation dialogs
   - Bulk operations (selection, deletion, export)
   - Search and filtering functionality
   - Data validation and error handling

3. **`contact-workflows.electron.spec.ts`**
   - Streamlined workflow tests using helper functions
   - Complete contact lifecycle testing
   - Data persistence across app restarts
   - UI responsiveness and error handling
   - Performance testing with multiple contacts

### Helper Utilities

- **`helpers/contact-helpers.ts`**
  - Reusable functions for contact operations
  - Test data generation and cleanup
  - Common UI interaction patterns
  - Error handling and validation utilities

## Contact E2E Test Coverage

### ✅ **Contact Creation**

- Create contact with all fields (name, email, phone, organization, job title)
- Create contact with minimal required fields
- Form validation (required fields, email format, phone format)
- Modal opening and closing
- Success verification in contact list

### ✅ **Contact Modification**

- Edit contact through edit modal
- Inline editing in contact table
- Update verification
- Cancel editing operations
- Form validation during editing

### ✅ **Contact Deletion**

- Single contact deletion with confirmation
- Cancel deletion operations
- Bulk contact deletion
- Verification of removal from list
- Error handling for failed deletions

### ✅ **Contact Search & Filtering**

- Search by contact name
- Search by email domain
- Search by organization
- Filter by organization
- Clear search results

### ✅ **Additional Workflows**

- Contact data persistence across app restarts
- Bulk operations (selection, delete, export)
- UI responsiveness testing
- Error handling and validation
- Performance testing with multiple contacts

## Test Configuration

### Playwright Configuration (`playwright.config.ts`)

- Electron-specific test execution
- Single worker mode (required for Electron)
- Screenshot and video capture on failure
- HTML and JUnit reporting
- Global setup and teardown

### Global Setup (`global-setup.ts`)

- Test database initialization
- Electron app building (if needed)
- Browser warmup for faster execution

### Global Teardown (`global-teardown.ts`)

- Test database cleanup
- Temporary file removal

## Running E2E Tests

### Prerequisites

```bash
# Install Playwright browsers (one-time setup)
npx playwright install

# Build Electron app for testing
npm run build:electron
```

### Test Execution

```bash
# Run all e2e tests
npm run test:e2e

# Run specific test file
npm run test:e2e tests/e2e/contact-workflows.electron.spec.ts

# Run with UI mode for debugging
npm run test:e2e:ui

# Run specific test by name
npm run test:e2e -- --grep "Contact Creation"

# Run in headed mode (visible browser)
npm run test:e2e:headed
```

### Debugging

```bash
# Debug mode with step-by-step execution
npm run test:e2e:debug

# View HTML test report
npx playwright show-report
```

## Test Data Management

### Unique Test Contacts

Tests use the `generateUniqueTestContact()` helper to create unique test data:

```typescript
const testContact = generateUniqueTestContact('TestPrefix');
// Creates: TestPrefix1234567890.User123@example.com
```

### Cleanup Strategy

- Tests use `afterEach` hooks to clean up created test data
- `cleanupTestContacts()` helper removes test contacts
- Global teardown cleans up test database

## Best Practices

### 1. **Test Isolation**

- Each test creates its own unique test data
- Cleanup after each test to prevent interference
- Use descriptive test contact names with prefixes

### 2. **Robust Selectors**

- Multiple selector strategies for UI elements
- Fallback selectors for different UI states
- Data-testid attributes where available

### 3. **Error Handling**

- Graceful handling of missing UI elements
- Timeout configurations for slow operations
- Conditional testing based on feature availability

### 4. **Maintainability**

- Helper functions for common operations
- Centralized test configuration
- Clear test descriptions and documentation

## Test Environment

### Environment Variables

- `NODE_ENV=test` - Enables test mode
- `TESTING=true` - Additional test flags
- `TEST_DATABASE_PATH` - Isolated test database

### Database Isolation

- Tests use a separate test database
- Automatic cleanup between test runs
- No interference with development data

## Troubleshooting

### Common Issues

1. **Electron App Not Launching**

   ```bash
   # Rebuild and ensure Electron app is built
   npm run build:electron
   ```

2. **Test Timeouts**
   - Check if app is starting properly
   - Increase timeout values in test configuration
   - Verify no blocking dialogs or modals

3. **Element Not Found**
   - Check if UI has changed
   - Update selectors in helper functions
   - Add data-testid attributes to UI components

4. **Database Issues**
   - Ensure test database cleanup
   - Check database permissions
   - Verify migration state

### Debug Tools

- Screenshots captured on test failure
- Video recordings of test execution
- Playwright trace viewer for detailed debugging
- HTML reports with execution details

## Future Enhancements

### Planned Additions

- Contact import/export workflow tests
- Contact relationship testing (organizations)
- Advanced search and filtering scenarios
- Performance benchmarking tests
- Accessibility testing integration

### Integration Opportunities

- API testing alongside UI testing
- Cross-platform testing (macOS, Windows, Linux)
- CI/CD pipeline integration
- Test data seeding for complex scenarios

## Contributing

When adding new e2e tests:

1. Use the existing helper functions when possible
2. Follow the naming convention: `*.electron.spec.ts`
3. Include proper cleanup in `afterEach` hooks
4. Add descriptive test names and documentation
5. Test both happy path and error scenarios
6. Ensure tests work in both headed and headless modes
