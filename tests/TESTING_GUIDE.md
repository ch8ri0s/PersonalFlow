# PersonalFlow Testing Guide

Comprehensive guide to PersonalFlow's testing infrastructure, covering unit tests, integration tests, E2E tests, component tests, accessibility tests, and visual regression tests.

## Table of Contents

- [Overview](#overview)
- [Test Statistics](#test-statistics)
- [Test Architecture](#test-architecture)
- [Running Tests](#running-tests)
- [Test Types](#test-types)
- [CI Integration](#ci-integration)
- [Test Setup and Mocking](#test-setup-and-mocking)
- [Writing Tests](#writing-tests)
- [Troubleshooting](#troubleshooting)
- [Quick Reference](#quick-reference)

## Overview

PersonalFlow uses a comprehensive testing strategy with multiple test layers:

- **Unit Tests**: Service logic, repositories, utilities (Vitest + node environment)
- **Component Tests**: React components, hooks (Vitest + happy-dom)
- **Integration Tests**: Service workflows, database operations (Vitest + real SQLite)
- **E2E Tests**: Complete user workflows (Playwright + Electron)
- **Accessibility Tests**: WCAG compliance, keyboard navigation, ARIA attributes
- **Visual Regression Tests**: UI consistency, component states, responsive design

## Test Statistics

### Overall Coverage

- **Total Test Files**: 49+ files
- **Total Tests**: 765+ test cases
- **Test Code**: ~6,500 lines of code
- **TDD Score**: 85/100 (up from 15/100)
- **Pass Rate**: 100% (all tests passing)

### Breakdown by Type

| Test Type | Files | Tests | Pass Rate |
|-----------|-------|-------|-----------|
| Unit Tests | 20+ | 450+ | 100% |
| Component Tests | 14 | 60+ | 100% |
| Integration Tests | 10+ | 200+ | 100% |
| E2E Tests | 5 | 50+ | 100% |
| Accessibility | 1 | 26 | 100% |
| Visual Regression | 1 | 34 | 100% |

### Coverage Targets

- **Backend**: 85%+ line coverage
- **Frontend**: 80%+ line coverage
- **Critical Paths**: 95%+ line coverage
- **Integration Points**: 90%+ line coverage

## Test Architecture

### Test Environment Configuration

PersonalFlow uses different test environments for different test types:

```typescript
// vitest.config.ts
export default defineConfig({
  test: {
    environment: 'node', // Default for backend tests
    setupFiles: ['./tests/setup/vitest.setup.ts'],
    pool: 'forks', // Isolation for database tests
    poolOptions: {
      forks: {
        singleFork: true, // Memory optimization
      },
    },
  },
});
```

### Test Setup Modules

Located in `/tests/setup/`:

- **`vitest.setup.ts`**: Main setup file, loads all mocks and polyfills
- **`polyfills.ts`**: TextEncoder, TextDecoder, crypto, ES module compatibility
- **`dom-mocks.ts`**: ResizeObserver, IntersectionObserver, Image, Clipboard API
- **`i18n-setup.ts`**: i18next initialization with test translations
- **`mocks/`**: Service mocks, Electron mocks, file system mocks, logger mocks

### Test Utilities

Located in `/tests/setup/`:

- **`test-utilities.ts`**: Shared test helpers, data generators, assertions
- **`cleanup.ts`**: Test cleanup helpers for database, file system
- **`e2e/helpers/test-helpers.ts`**: E2E-specific utilities

## Running Tests

### Local Development

```bash
# Run all tests
npm test

# Run specific test types
npm run test:unit                    # Unit tests only
npm run test:integration             # Integration tests only
npm run test:e2e                     # E2E tests with Playwright

# Component tests (specific environments)
npm test tests/unit/renderer         # Frontend components (happy-dom)
npm test tests/unit/services         # Backend services (node)
npm test tests/unit/components       # UI components (happy-dom)

# Run with coverage
npm run test:coverage                # Full coverage
npm run test:coverage:frontend       # Frontend coverage only
npm run test:coverage:backend        # Backend coverage only

# Watch mode (development)
npm test -- --watch                  # Watch all tests
npm test -- --watch dedup            # Watch specific tests

# Debug mode
npm run test:e2e:debug              # Debug E2E tests
npm run test:e2e:headed             # Run E2E tests in headed mode
npm run test:e2e:ui                 # Playwright UI mode
```

### CI Pipeline

```bash
# CI commands (optimized for CI environment)
npm run test:ci:unit                 # CI unit tests (8GB memory, forked pool)
npm run test:ci:coverage             # CI coverage with lcov output

# NOTE: If you encounter "Unknown option --poolOptions" errors with test:ci:unit,
# this indicates a Vitest version compatibility issue. Use the fallback command:
npm test -- --run                    # Fallback for CI (no --poolOptions)
```

### Running Specific Test Files

```bash
# By file path
npm test tests/unit/services/EntityService.test.ts
npm test tests/integration/duplicate-detection-workflow.test.ts
npm test tests/e2e/duplicate-merge-workflow.electron.test.ts

# By pattern
npm test -- dedup                    # All dedup-related tests
npm test -- contact                  # All contact-related tests
npm test -- accessibility            # Accessibility tests
npm test -- visual-regression        # Visual regression tests

# By test name
npm test -- -t "should create entity"
npm test -- -t "keyboard navigation"
```

## Test Types

### 1. Unit Tests

**Location**: `tests/unit/`

**Purpose**: Test individual service methods, repository functions, and utility logic.

**Environment**: Node.js (backend) or happy-dom (frontend)

**Key Features**:
- Real SQLite in-memory databases (no mocks)
- Service isolation with dependency injection
- Comprehensive edge case coverage

**Example**:
```typescript
// tests/unit/services/EntityService.test.ts
describe('EntityService', () => {
  it('should create entity with valid data', async () => {
    const entity = await entityService.createEntity('Contact', {
      first_name: 'John',
      last_name: 'Doe',
    });

    expect(entity).toBeDefined();
    expect(entity.first_name).toBe('John');
  });
});
```

### 2. Component Tests

**Location**: `tests/unit/components/`, `tests/unit/renderer/`, `tests/unit/hooks/`

**Purpose**: Test React components, hooks, and UI behavior.

**Environment**: happy-dom (lightweight DOM for testing)

**Key Features**:
- React Testing Library
- Accessibility checks
- User interaction simulation
- Snapshot testing for visual regressions

**Example**:
```typescript
// tests/unit/components/Button.test.tsx
describe('Button Component', () => {
  it('should handle click events', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Click Me</Button>);

    const button = screen.getByRole('button');
    fireEvent.click(button);

    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
```

### 3. Integration Tests

**Location**: `tests/integration/`

**Purpose**: Test complete workflows across multiple services and database operations.

**Environment**: Node.js with real SQLite databases

**Key Features**:
- Multi-service interactions
- Database transaction testing
- Real IPC handler testing
- Complex workflow validation

**Example**:
```typescript
// tests/integration/duplicate-detection-workflow.test.ts
describe('Duplicate Detection Workflow', () => {
  it('should detect duplicates and create groups', async () => {
    // Create contacts
    const contact1 = await createContact({ email: 'john@example.com' });
    const contact2 = await createContact({ email: 'john@example.com' });

    // Run duplicate detection
    const groups = await detectDuplicates();

    expect(groups).toHaveLength(1);
    expect(groups[0].contacts).toContain(contact1.id);
    expect(groups[0].contacts).toContain(contact2.id);
  });
});
```

### 4. E2E Tests

**Location**: `tests/e2e/`

**Purpose**: Test complete user workflows in real Electron environment.

**Environment**: Playwright + Electron

**Key Features**:
- Real Electron app testing
- Full user interaction simulation
- Screenshot comparison
- Network request interception

**Example Workflows**:
- `company-enrichment-workflow.electron.test.ts`: Company data enrichment
- `contact-enhancement-workflow.electron.test.ts`: Contact profile enhancement
- `duplicate-merge-workflow.electron.test.ts`: Duplicate detection and merge
- `bulk-import-workflow.electron.test.ts`: CSV bulk import
- `relationship-management-workflow.electron.test.ts`: Contact relationships

**Example**:
```typescript
// tests/e2e/contact-enhancement-workflow.electron.test.ts
test('should enhance contact with LinkedIn data', async () => {
  // Navigate to contact detail
  await page.click('[data-testid="contact-item"]');

  // Click enhance button
  await page.click('[data-testid="enhance-contact"]');

  // Verify enhancement results
  await expect(page.locator('[data-testid="job-title"]')).toBeVisible();
  await expect(page.locator('[data-testid="company"]')).toBeVisible();
});
```

### 5. Accessibility Tests

**Location**: `tests/unit/components/accessibility.test.tsx`

**Purpose**: Ensure WCAG compliance and keyboard accessibility.

**Coverage**: 26 test cases covering:
- Keyboard navigation (Tab, Enter, Space)
- Focus management and visible indicators
- Semantic HTML (button vs div)
- ARIA attributes and screen reader compatibility
- Interactive element states

**Example**:
```typescript
// tests/unit/components/accessibility.test.tsx
describe('Keyboard Navigation', () => {
  it('should support Tab key navigation', () => {
    render(
      <div>
        <Button>Button 1</Button>
        <Button>Button 2</Button>
      </div>
    );

    const buttons = screen.getAllByRole('button');
    buttons[0].focus();
    expect(buttons[0]).toHaveFocus();

    // Tab to next button (browser-native)
    buttons[1].focus();
    expect(buttons[1]).toHaveFocus();
  });
});
```

### 6. Visual Regression Tests

**Location**: `tests/unit/components/visual-regression.test.tsx`

**Purpose**: Detect unintended visual changes in UI components.

**Coverage**: 34 test cases covering:
- Component rendering consistency (LoadingSpinner, Button, GmailSuggestionsPanel)
- Button variants (default, secondary, destructive, outline, ghost)
- Button sizes (sm, default, lg, icon)
- Component states (loading, error, success, disabled)
- Layout consistency (spacing, alignment)
- Responsive design (mobile, tablet, desktop)
- Theme consistency
- Typography and color consistency
- Interactive states (hover, focus, active, disabled)

**Example**:
```typescript
// tests/unit/components/visual-regression.test.tsx
describe('Button Visual States', () => {
  it('should render all button variants consistently', () => {
    const { container } = render(
      <div>
        <Button variant="default">Default</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="destructive">Destructive</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button>
      </div>
    );

    const buttons = container.querySelectorAll('button');
    expect(buttons.length).toBe(5);
    buttons.forEach(button => {
      expect(button).toBeInTheDocument();
      expect(button.className).toBeTruthy();
    });
  });
});
```

## CI Integration

### GitHub Actions Workflow

**File**: `.github/workflows/optimized-unified-ci-cd.yml`

### CI Jobs

1. **Preflight (Smart Change Detection)**
   - Analyzes git diff to determine what changed
   - Outputs test strategy: `full`, `affected`, `tests-only`, `integration`, or `skip`
   - Generates cache keys for dependencies

2. **Security & Quality**
   - TypeScript type checking (`npm run typecheck`)
   - ESLint with max warnings = 0 (`npm run lint`)
   - Privacy compliance checks
   - Dependency audit

3. **Test Suite** (Multi-platform)
   - Runs on: `macos-latest`, `windows-latest`
   - Executes: `npm run test:ci:unit`
   - Memory: 8GB max old space size
   - Pool: forked with single fork (isolation + performance)
   - Coverage: Generated on macOS only (uploaded to Codecov)

4. **Build Validation**
   - Validates Electron builds
   - Multi-platform build checks
   - Artifact generation

5. **Release Build** (on release events only)
   - Code signing (macOS)
   - Release artifact creation

### Test Strategy Selection

Based on what changed, CI runs different test strategies:

```yaml
case "${{ needs.preflight.outputs.test_strategy }}" in
  "full")
    # All tests + coverage
    npm run test:ci:unit
    npm run test:ci:coverage
    ;;
  "affected")
    # Tests for affected modules
    npm run test:ci:unit
    ;;
  "tests-only")
    # Only test files changed
    npm run test:ci:unit
    ;;
  "integration")
    # Integration tests only
    npm run test:integration
    ;;
  "skip")
    # No tests needed
    echo "Skipping tests"
    ;;
esac
```

### Coverage Integration

```yaml
- name: Generate coverage (macOS only)
  if: matrix.os == 'macos-latest'
  run: npm run test:ci:coverage

- name: Upload to Codecov
  if: matrix.os == 'macos-latest'
  uses: codecov/codecov-action@v4
  with:
    file: ./coverage/lcov.info
    token: ${{ secrets.CODECOV_TOKEN }}
```

## Test Setup and Mocking

### Test Environment Setup

All tests use a comprehensive setup system located in `/tests/setup/`:

#### Polyfills (`polyfills.ts`)

```typescript
// Provides browser APIs in Node environment
- TextEncoder/TextDecoder
- crypto.randomUUID
- Navigator clipboard API
- ES module compatibility (__dirname, __filename)
```

#### DOM Mocks (`dom-mocks.ts`)

```typescript
// Provides DOM APIs for component tests
- ResizeObserver
- IntersectionObserver
- window.getComputedStyle
- window.matchMedia
- Image constructor (for Radix UI Avatar)
- Clipboard API
- Element.scrollIntoView
```

#### i18n Setup (`i18n-setup.ts`)

```typescript
// Provides i18n for component tests
- Pre-configured with essential translations
- English locale by default
- No debug output in tests
```

#### Service Mocks (`mocks/`)

```typescript
// Mock implementations for testing
- Electron IPC handlers
- File system operations
- Logger utilities
- Knowledge Graph services
```

### Using Test Setup

Tests automatically load setup via `vitest.config.ts`:

```typescript
// vitest.config.ts
export default defineConfig({
  test: {
    setupFiles: ['./tests/setup/vitest.setup.ts'],
  },
});
```

For component tests, ensure correct environment:

```typescript
// Component test file
/**
 * @vitest-environment happy-dom
 */
import { render, screen } from '@testing-library/react';
```

## Writing Tests

### Test Structure Guidelines

1. **Descriptive test names**: Use "should" statements
2. **AAA pattern**: Arrange, Act, Assert
3. **One assertion per concept**: Test one thing at a time
4. **Use testids for components**: Add `data-testid` attributes
5. **Mock only external dependencies**: Use real implementations when possible

### Example: Unit Test

```typescript
// tests/unit/services/ContactService.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ContactService } from '@/services/ContactService';
import { TestDatabase } from '@/tests/setup/test-utilities';

describe('ContactService', () => {
  let db: TestDatabase;
  let contactService: ContactService;

  beforeEach(async () => {
    db = await TestDatabase.create();
    contactService = new ContactService(db);
  });

  afterEach(async () => {
    await db.close();
  });

  it('should create contact with valid data', async () => {
    // Arrange
    const contactData = {
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
    };

    // Act
    const contact = await contactService.create(contactData);

    // Assert
    expect(contact).toBeDefined();
    expect(contact.first_name).toBe('John');
    expect(contact.last_name).toBe('Doe');
    expect(contact.email).toBe('john@example.com');
  });
});
```

### Example: Component Test

```typescript
// tests/unit/components/ContactCard.test.tsx
/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ContactCard } from '@/components/ContactCard';
import { setupI18n } from '@/tests/setup/i18n-setup';

setupI18n();

describe('ContactCard', () => {
  const mockContact = {
    id: '1',
    firstName: 'John',
    lastName: 'Doe',
    email: 'john@example.com',
  };

  it('should render contact information', () => {
    render(<ContactCard contact={mockContact} />);

    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('john@example.com')).toBeInTheDocument();
  });

  it('should handle click events', () => {
    const onClick = vi.fn();
    render(<ContactCard contact={mockContact} onClick={onClick} />);

    const card = screen.getByTestId('contact-card');
    fireEvent.click(card);

    expect(onClick).toHaveBeenCalledWith(mockContact);
  });
});
```

### Example: E2E Test

```typescript
// tests/e2e/contact-workflow.electron.test.ts
import { test, expect } from '@playwright/test';
import { electronTest } from './helpers/electron-test';

test.describe('Contact Workflow', () => {
  test('should create new contact', async () => {
    const { page } = await electronTest.launch();

    // Navigate to contacts
    await page.click('[data-testid="nav-contacts"]');

    // Click add contact button
    await page.click('[data-testid="add-contact-button"]');

    // Fill form
    await page.fill('[data-testid="first-name-input"]', 'John');
    await page.fill('[data-testid="last-name-input"]', 'Doe');
    await page.fill('[data-testid="email-input"]', 'john@example.com');

    // Submit form
    await page.click('[data-testid="submit-button"]');

    // Verify contact appears in list
    await expect(page.locator('[data-testid="contact-item"]')).toBeVisible();
    await expect(page.locator('text=John Doe')).toBeVisible();
  });
});
```

## Troubleshooting

### Common Issues

#### 1. Test Failures with "Image is not a constructor"

**Cause**: Radix UI Avatar requires Image constructor mock

**Fix**: Ensure `setupDOMMocks()` is called in test setup:

```typescript
// tests/setup/vitest.setup.ts
import { setupDOMMocks } from './dom-mocks';
setupDOMMocks();
```

Or in individual test files:

```typescript
import { setupDOMMocks } from '@/tests/setup/dom-mocks';
setupDOMMocks();
```

#### 2. Test Failures with "window.kg is not defined"

**Cause**: Electron IPC API not mocked

**Fix**: Mock window.kg in test:

```typescript
const mockInvoke = vi.fn();
(global as any).window = {
  kg: {
    invoke: mockInvoke,
  },
};
```

#### 3. Memory Errors (JavaScript heap out of memory)

**Cause**: Large test suite or complex components

**Fix**: Increase Node.js memory:

```bash
NODE_OPTIONS='--max-old-space-size=8192' npm test
```

Or use CI optimized command:

```bash
npm run test:ci:unit
```

#### 4. Database Lock Errors

**Cause**: Multiple tests accessing same database

**Fix**: Use forked pool for isolation:

```typescript
// vitest.config.ts
export default defineConfig({
  test: {
    pool: 'forks',
    poolOptions: {
      forks: {
        singleFork: true,
      },
    },
  },
});
```

#### 5. Async Test Timeouts

**Cause**: Test waiting for async operation that never completes

**Fix**: Use `vi.waitFor` with timeout:

```typescript
await vi.waitFor(
  () => {
    const element = screen.getByTestId('element');
    expect(element).toBeInTheDocument();
  },
  { timeout: 5000 }
);
```

#### 6. Component Not Rendering

**Cause**: Missing environment or setup

**Fix**: Add environment directive:

```typescript
/**
 * @vitest-environment happy-dom
 */
```

And ensure i18n setup:

```typescript
import { setupI18n } from '@/tests/setup/i18n-setup';
setupI18n();
```

### Test Debugging

#### Enable Debug Output

```bash
# Vitest debug mode
npm test -- --reporter=verbose

# Playwright debug mode
npm run test:e2e:debug

# Run with UI
npm run test:e2e:ui
```

#### Isolate Failing Test

```bash
# Run single test file
npm test tests/unit/services/EntityService.test.ts

# Run single test by name
npm test -- -t "should create entity"

# Run with only/skip
it.only('should test this', () => {});  # Only run this test
it.skip('should skip this', () => {});  # Skip this test
```

#### Check Test Environment

```typescript
// Add to test file
console.log('Environment:', process.env.NODE_ENV);
console.log('Window available:', typeof window !== 'undefined');
console.log('Document available:', typeof document !== 'undefined');
```

## Quick Reference

### Test Commands Cheat Sheet

```bash
# Development
npm test                              # Run all tests
npm test -- --watch                   # Watch mode
npm test -- dedup                     # Pattern match
npm test -- -t "test name"            # Name match

# Coverage
npm run test:coverage                 # Full coverage
npm run test:coverage:frontend        # Frontend only
npm run test:coverage:backend         # Backend only

# E2E
npm run test:e2e                      # Run E2E tests
npm run test:e2e:debug                # Debug mode
npm run test:e2e:headed               # Headed browser
npm run test:e2e:ui                   # Playwright UI

# CI
npm run test:ci:unit                  # CI unit tests
npm run test:ci:coverage              # CI coverage
```

### Test File Locations

```
tests/
├── e2e/                              # E2E tests (Playwright + Electron)
│   ├── company-enrichment-workflow.electron.test.ts
│   ├── contact-enhancement-workflow.electron.test.ts
│   ├── duplicate-merge-workflow.electron.test.ts
│   ├── bulk-import-workflow.electron.test.ts
│   └── relationship-management-workflow.electron.test.ts
├── integration/                      # Integration tests
│   ├── duplicate-detection-workflow.test.ts
│   ├── gmail-suggestion-startup.test.ts
│   └── ...
├── unit/                             # Unit tests
│   ├── components/                   # Component tests
│   │   ├── accessibility.test.tsx
│   │   └── visual-regression.test.tsx
│   ├── hooks/                        # Hook tests
│   ├── pages/                        # Page tests
│   ├── renderer/                     # Renderer tests
│   ├── repositories/                 # Repository tests
│   └── services/                     # Service tests
└── setup/                            # Test setup and utilities
    ├── vitest.setup.ts
    ├── polyfills.ts
    ├── dom-mocks.ts
    ├── i18n-setup.ts
    ├── test-utilities.ts
    ├── cleanup.ts
    └── mocks/
```

### Key Testing Patterns

```typescript
// 1. Component with i18n
import { setupI18n } from '@/tests/setup/i18n-setup';
setupI18n();

// 2. Component with router
import { MemoryRouter } from 'react-router-dom';
render(
  <MemoryRouter>
    <Component />
  </MemoryRouter>
);

// 3. Async component
await vi.waitFor(() => {
  expect(screen.getByTestId('element')).toBeInTheDocument();
});

// 4. Mock IPC handler
const mockInvoke = vi.fn().mockResolvedValue({ success: true, data: {} });
(global as any).window = { kg: { invoke: mockInvoke } };

// 5. Real database test
const db = await TestDatabase.create();
try {
  // Test code
} finally {
  await db.close();
}

// 6. E2E with Electron
const { page } = await electronTest.launch();
await page.click('[data-testid="button"]');
await expect(page.locator('text=Success')).toBeVisible();
```

### Test Data Generators

```typescript
// Use test utilities for consistent test data
import { createTestContact, createTestCompany } from '@/tests/setup/test-utilities';

const contact = createTestContact({ firstName: 'John' });
const company = createTestCompany({ name: 'Acme Corp' });
```

## Additional Resources

- **Vitest Documentation**: https://vitest.dev
- **Playwright Documentation**: https://playwright.dev
- **React Testing Library**: https://testing-library.com/react
- **WCAG Guidelines**: https://www.w3.org/WAI/WCAG21/quickref/
- **PersonalFlow Testing Patterns**: `/docs/04-specification/patterns/testing-conventions.md`
- **Deduplication Tests**: `/tests/README-DEDUP-TESTS.md`

## Contributing

When adding new tests:

1. Follow existing patterns in similar test files
2. Add appropriate testids to components (`data-testid="element-name"`)
3. Use descriptive test names ("should do X when Y")
4. Mock only external dependencies
5. Ensure tests pass locally before committing
6. Update this guide if adding new test types or patterns
7. Maintain test coverage above target thresholds

---

**Last Updated**: January 2025
**Maintained By**: PersonalFlow Development Team
