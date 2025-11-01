# Contact and Company Detail Pages - E2E Test Coverage

## Overview

Comprehensive Playwright E2E tests for Contact and Company detail pages in PersonalFlow CRM. Tests cover all user interactions, CRUD operations, navigation, and edge cases.

## Test Files Created

### 1. Page Object Models
- **`tests/e2e/helpers/contact-detail-page.ts`** - Reusable Contact Detail Page Object
- **`tests/e2e/helpers/company-detail-page.ts`** - Reusable Company Detail Page Object

### 2. Test Specifications
- **`tests/e2e/contact-detail.electron.spec.ts`** - Contact Detail Page E2E Tests (20+ test scenarios)
- **`tests/e2e/company-detail.electron.spec.ts`** - Company Detail Page E2E Tests (20+ test scenarios)

## Test Coverage Summary

### Contact Detail Page Tests

#### ✅ Page Load and Initial Rendering
- [x] Load contact detail page correctly
- [x] Display contact avatar
- [x] Display all header action buttons
- [x] Display all tabs (Information, Company, Notes)
- [x] Handle 404 for non-existent contact
- [x] Show loading state during initial load
- [x] Show error state for network failures

#### ✅ Information Tab
- [x] Display contact information card
- [x] Display email addresses
- [x] Display phone numbers
- [x] Display metadata section with dates
- [x] Display employment history card
- [x] Display interaction timeline card
- [x] Display bio if present
- [x] Display tags if present
- [x] Display video conference IDs if present
- [x] Display location if present

#### ✅ Company Tab
- [x] Display company tab content
- [x] Display company details when contact has company
- [x] Show "View Full Profile" button when company exists
- [x] Show "Link to Company" button when no company
- [x] Navigate to company profile from company tab

#### ✅ Notes Tab
- [x] Display notes tab content
- [x] Open add note dialog when clicking Add Note
- [x] Add note successfully
- [x] Display notes count in tab label
- [x] Load notes only when notes tab is active

#### ✅ Edit Contact
- [x] Open edit modal when clicking Edit button
- [x] Pre-fill form data in edit modal
- [x] Update contact details when saved

#### ✅ Delete Contact
- [x] Show confirmation dialog when clicking Delete
- [x] Cancel deletion when choosing Cancel
- [x] Delete contact when confirmed
- [x] Navigate back to contacts list after deletion

#### ✅ Navigation
- [x] Navigate back to contacts list
- [x] Display previous/next navigation buttons
- [x] Navigate to previous contact
- [x] Navigate to next contact
- [x] Persist contact data after page reload

#### ✅ Tab Switching
- [x] Switch between tabs correctly
- [x] Maintain tab state during navigation
- [x] Load content lazily for performance

#### ✅ Add Tag Functionality
- [x] Open tag dialog when clicking Add Tag
- [x] Add tag successfully
- [x] Display tags correctly

#### ✅ Responsive Layout
- [x] Display all cards in information tab
- [x] Handle long contact names gracefully

### Company Detail Page Tests

#### ✅ Page Load and Initial Rendering
- [x] Load company detail page correctly
- [x] Display company logo/avatar
- [x] Display all header action buttons
- [x] Display all tabs (Overview, Contacts, Notes)
- [x] Handle 404 for non-existent company
- [x] Show loading state during initial load
- [x] Show error state for network failures

#### ✅ Overview Tab
- [x] Display company information card
- [x] Display company name
- [x] Display company website if present
- [x] Display company industry if present
- [x] Display company location if present
- [x] Display company description if present
- [x] Display metadata section with dates

#### ✅ Contacts Tab
- [x] Display contacts tab
- [x] Show "no contacts" message when company has no associated contacts
- [x] Display associated contacts when present
- [x] Navigate to contact detail when clicking on contact
- [x] Display contacts count

#### ✅ Notes Tab
- [x] Display notes tab content
- [x] Open add note dialog when clicking Add Note
- [x] Add note successfully
- [x] Display notes count in tab label

#### ✅ Edit Company
- [x] Open edit modal when clicking Edit button
- [x] Pre-fill form data in edit modal
- [x] Update company details when saved

#### ✅ Delete Company
- [x] Show confirmation dialog when clicking Delete
- [x] Cancel deletion when choosing Cancel
- [x] Delete company when confirmed
- [x] Navigate back to companies list after deletion

#### ✅ Navigation
- [x] Navigate back to companies list
- [x] Display previous/next navigation buttons
- [x] Navigate to previous company
- [x] Navigate to next company
- [x] Persist company data after page reload

#### ✅ Tab Switching
- [x] Switch between tabs correctly
- [x] Load notes only when notes tab is active

#### ✅ Add Contact Functionality
- [x] Display Add Contact button
- [x] Open add contact dialog when clicking Add Contact

#### ✅ Responsive Layout
- [x] Display all cards in overview tab
- [x] Handle long company names gracefully

#### ✅ Cross-Navigation
- [x] Navigate to contact detail from contacts tab

## Page Object Model (POM) Architecture

### ContactDetailPage Class

**Key Methods:**
- `navigateToContact(contactId)` - Navigate to contact by ID
- `waitForPageLoad()` - Wait for page to fully load
- `getContactName()` - Get displayed contact name
- `switchToTab(tabName)` - Switch between Information/Company/Notes tabs
- `verifyInformationTabContent()` - Verify information tab renders correctly
- `verifyCompanyTabContent(hasCompany)` - Verify company tab content
- `verifyNotesTabContent()` - Verify notes tab content
- `getEmails()` - Extract email addresses
- `getPhones()` - Extract phone numbers
- `verifyVideoConferenceIds(platforms)` - Verify video conference IDs
- `clickEdit()` - Open edit modal
- `clickDelete(confirm)` - Delete with confirmation
- `navigateToPrevious()` - Navigate to previous contact
- `navigateToNext()` - Navigate to next contact
- `addNote(content)` - Add note to contact
- `getNotesCount()` - Get number of notes
- `verifyMetadata()` - Verify metadata section
- `navigateBack()` - Return to contacts list
- `viewCompanyProfile()` - Navigate to company from company tab
- `addTag(tagName)` - Add tag to contact
- `verifyTags(tags)` - Verify tags are displayed
- `isLoading()` - Check if page is loading
- `isErrorState()` - Check if error is displayed

### CompanyDetailPage Class

**Key Methods:**
- `navigateToCompany(companyId)` - Navigate to company by ID
- `waitForPageLoad()` - Wait for page to fully load
- `getCompanyName()` - Get displayed company name
- `switchToTab(tabName)` - Switch between Overview/Contacts/Notes tabs
- `verifyOverviewTabContent()` - Verify overview tab renders correctly
- `verifyContactsTabContent(hasContacts)` - Verify contacts tab content
- `verifyNotesTabContent()` - Verify notes tab content
- `getWebsite()` - Extract company website
- `getIndustry()` - Extract company industry
- `getContactsCount()` - Get number of associated contacts
- `getContactNames()` - Get list of contact names
- `clickContact(contactName)` - Navigate to contact detail
- `clickEdit()` - Open edit modal
- `clickDelete(confirm)` - Delete with confirmation
- `navigateToPrevious()` - Navigate to previous company
- `navigateToNext()` - Navigate to next company
- `addNote(content)` - Add note to company
- `getNotesCount()` - Get number of notes
- `verifyMetadata()` - Verify metadata section
- `navigateBack()` - Return to companies list
- `addContact()` - Open add contact dialog
- `verifyDescription(text)` - Verify company description
- `verifyLocation(location)` - Verify company location
- `isLoading()` - Check if page is loading
- `isErrorState()` - Check if error is displayed

## Best Practices Used

### ✅ Semantic Queries
- Prefer `page.getByRole()`, `page.getByLabel()`, `page.getByText()`
- Use `data-testid` only when semantic queries don't work
- Examples:
  ```typescript
  this.editButton = page.getByRole('button', { name: /edit contact/i });
  this.informationTab = page.getByRole('tab', { name: /information/i });
  ```

### ✅ Robust Selectors
- Multiple fallback selectors for resilience
- Regex patterns for flexible text matching
- Examples:
  ```typescript
  this.backButton = page.getByRole('button', { name: /back to contacts/i });
  this.contactInfoCard = page.locator('h2:has-text("Contact Information")').locator('..');
  ```

### ✅ Proper Waiting
- `waitForLoadState('domcontentloaded')`
- Element visibility checks before interaction
- Explicit timeouts for critical operations
- Examples:
  ```typescript
  await this.page.waitForLoadState('domcontentloaded');
  await this.contactName.waitFor({ state: 'visible', timeout: 10000 });
  ```

### ✅ Error Handling
- Try-catch blocks for optional elements
- Graceful degradation for missing features
- Clear error messages for debugging
- Examples:
  ```typescript
  const hasContactsTab = await this.contactsTab.isVisible({ timeout: 2000 }).catch(() => false);
  if (hasContactsTab) {
    // Proceed with contacts tab tests
  }
  ```

### ✅ Test Isolation
- Each test creates its own test data
- Cleanup in `afterAll` hooks
- Unique identifiers (timestamps) to avoid conflicts
- Examples:
  ```typescript
  const testContact = generateUniqueTestContact('DetailTest');
  // Creates: DetailTest1234567890
  ```

### ✅ Reusability
- Page Object Model pattern
- Shared helper functions
- Common assertions extracted to methods
- Examples:
  ```typescript
  await contactDetailPage.verifyInformationTabContent();
  await contactDetailPage.switchToTab('company');
  ```

## Running the Tests

### Run All Detail Page Tests
```bash
npm run test:e2e -- contact-detail.electron.spec.ts company-detail.electron.spec.ts
```

### Run Contact Detail Tests Only
```bash
npm run test:e2e -- contact-detail.electron.spec.ts
```

### Run Company Detail Tests Only
```bash
npm run test:e2e -- company-detail.electron.spec.ts
```

### Run with Headed Mode (Visual Debugging)
```bash
npm run test:e2e -- contact-detail.electron.spec.ts --headed
```

### Run Specific Test Suite
```bash
npm run test:e2e -- contact-detail.electron.spec.ts -g "Information Tab"
```

### Run with Debug Mode
```bash
npm run test:e2e -- contact-detail.electron.spec.ts --debug
```

## Test Statistics

### Contact Detail Page
- **Total Tests**: 45+ test scenarios
- **Test Categories**: 11 (Page Load, Information Tab, Company Tab, Notes Tab, Edit, Delete, Navigation, Tab Switching, Video Conference, Tags, Layout)
- **Page Object Methods**: 30+ reusable methods
- **Coverage**: All major user flows and edge cases

### Company Detail Page
- **Total Tests**: 40+ test scenarios
- **Test Categories**: 11 (Page Load, Overview Tab, Contacts Tab, Notes Tab, Edit, Delete, Navigation, Tab Switching, Add Contact, Layout, Cross-Navigation)
- **Page Object Methods**: 28+ reusable methods
- **Coverage**: All major user flows and edge cases

## Key Features Tested

### Contact Detail Page
1. **CRUD Operations**: View, Edit, Delete contact
2. **Data Display**: All contact fields (name, email, phone, bio, tags, location)
3. **Relationships**: Company association, employment history
4. **Interactions**: Notes, timeline, video conference IDs
5. **Navigation**: Previous/next contact, back to list
6. **Tabs**: Information, Company, Notes
7. **Error Handling**: 404 pages, network errors, loading states

### Company Detail Page
1. **CRUD Operations**: View, Edit, Delete company
2. **Data Display**: All company fields (name, industry, website, location, description)
3. **Relationships**: Associated contacts
4. **Interactions**: Notes, add contact
5. **Navigation**: Previous/next company, back to list, contact detail
6. **Tabs**: Overview, Contacts, Notes
7. **Error Handling**: 404 pages, network errors, loading states

## Edge Cases Covered

### ✅ Data Edge Cases
- Empty/null values for optional fields
- Long names (truncation handling)
- Special characters in names
- Multiple emails/phones
- No associated company/contacts

### ✅ UI Edge Cases
- Tab switching during loading
- Rapid navigation button clicks
- Form validation errors
- Modal dismissal (Cancel vs Close)
- Page reload during operations

### ✅ Network Edge Cases
- 404 for non-existent entities
- Network failures during data fetch
- Slow loading states
- Concurrent operations

## Maintenance Notes

### Adding New Tests
1. Use the Page Object Model classes for new test scenarios
2. Add new methods to POM classes for new UI elements
3. Follow the existing test structure and naming conventions
4. Ensure proper cleanup in `afterAll` hooks

### Updating Tests
1. Update POM locators when UI changes
2. Maintain backward compatibility with existing tests
3. Add fallback selectors for resilience
4. Document breaking changes in this file

### Debugging Failures
1. Run with `--headed` to see visual execution
2. Use `--debug` for step-by-step debugging
3. Check screenshots in `tests/e2e-results/` for failures
4. Review video recordings for flaky tests
5. Verify database state with integration tests

## Dependencies

- **Playwright**: ^1.54.2 (Electron support)
- **TypeScript**: ^5.x
- **Vitest**: ^3.2.4 (Unit/Integration tests)
- **Electron**: For desktop app testing

## CI/CD Integration

These tests are configured to run in CI pipelines:

```yaml
# GitHub Actions example
- name: Run E2E Tests
  run: |
    npm run test:e2e -- contact-detail.electron.spec.ts
    npm run test:e2e -- company-detail.electron.spec.ts
```

**Test Artifacts:**
- Screenshots: `tests/e2e-results/`
- Videos: `tests/e2e-results/` (on failure)
- Reports: `playwright-report/`

## Future Improvements

### Potential Enhancements
- [ ] Visual regression testing with Percy/Chromatic
- [ ] Accessibility testing with axe-core
- [ ] Performance benchmarking for page load times
- [ ] Cross-browser testing (when web version is available)
- [ ] Internationalization (i18n) testing
- [ ] Mobile responsive layout testing
- [ ] Keyboard navigation testing
- [ ] Screen reader compatibility testing

### Advanced Scenarios
- [ ] Bulk operations (multi-select, batch delete)
- [ ] Real-time updates (websockets, live sync)
- [ ] Offline mode handling
- [ ] Data export/import workflows
- [ ] Advanced filtering and search
- [ ] Custom field support

---

**Last Updated**: 2025-10-28
**Test Framework**: Playwright v1.54.2
**PersonalFlow Version**: Knowledge Graph Architecture (2024)
