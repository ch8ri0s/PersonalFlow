# PersonalFlow Testing Strategy Document

This document outlines the comprehensive testing approach for the PersonalFlow CRM application, ensuring reliability and maintainability across all layers of the codebase.

## 1. Testing Philosophy

PersonalFlow follows a pyramid testing strategy with a robust base of unit tests, complemented by integration tests for critical system boundaries, and a targeted set of end-to-end tests for key user flows. All tests should be:

- **Fast**: Tests should run quickly to facilitate rapid development cycles
- **Reliable**: Tests should not be flaky or dependent on external services
- **Isolated**: Tests should not interfere with each other
- **Maintainable**: Tests should be easy to understand and modify as the codebase evolves

## 2. Test Types and Tools

### 2.1 Unit Tests

- **Purpose**: Validate individual functions, components, and classes in isolation
- **Primary Tools**:
  - **Vitest** - Fast, ESM-native test runner compatible with Vite and TypeScript
  - **React Testing Library** - Component testing with a focus on user behavior
  - **vi.mock()** - For mocking dependencies
- **Mocking Strategy**:
  - **MSW** (Mock Service Worker) for HTTP/IMAP service mocking
  - **memfs** or **mock-fs** for filesystem operations
  - **vi.fn()** for simple function mocks
- **Coverage Target**: 80-90% overall, 90%+ for critical business logic
- **File Organization**: Co-locate test files with source code
  - Example: `src/renderer/src/components/ContactCard.tsx` → `src/renderer/src/components/ContactCard.test.tsx`
- **Naming Convention**: `*.test.ts` or `*.test.tsx`

### 2.2 Integration (System) Tests

- **Purpose**: Verify interactions between multiple components and subsystems
- **Focus Areas**:
  - IPC messaging between main and renderer processes
  - Database access layer (DAOs, repositories)
  - Service interactions
  - Background job processing
- **Tools**:
  - **Vitest** with custom environment configuration
  - **better-sqlite3** with in-memory or temp-dir database
  - **Playwright's Electron launcher** for headless Electron testing
- **File Organization**: Stored in dedicated test directories based on system boundary
  - Example: `tests/system/ipc/contact-handlers.spec.ts`
- **Naming Convention**: `*.spec.system.ts`

### 2.3 End-to-End Tests

- **Purpose**: Validate complete user flows from UI to database
- **Primary Tool**: Playwright with Electron support
- **Focus**: Critical user journeys only (~10-15 key flows)
- **File Organization**: `tests/e2e/flows/`
- **Naming Convention**: `*.spec.e2e.ts`

## 3. Implementation Guidelines

### 3.1 Unit Test Best Practices

```typescript
// ContactCard.test.tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import ContactCard from './ContactCard';

describe('ContactCard', () => {
  const mockContact = {
    id: '123',
    first_name: 'John',
    last_name: 'Doe',
    email: 'john@example.com'
  };
  
  it('renders contact name and email', () => {
    render(<ContactCard contact={mockContact} />);
    
    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('john@example.com')).toBeInTheDocument();
  });
  
  it('calls onEdit when edit button is clicked', async () => {
    const onEdit = vi.fn();
    render(<ContactCard contact={mockContact} onEdit={onEdit} />);
    
    await userEvent.click(screen.getByRole('button', { name: /edit/i }));
    
    expect(onEdit).toHaveBeenCalledWith('123');
  });
});
```

### 3.2 Integration Test Examples

```typescript
// tests/system/db/contact-repository.spec.system.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ContactRepository } from '../../../src/main/services/contact/ContactRepository';
import { DatabaseService } from '../../../src/main/services/db/DatabaseService';

describe('ContactRepository', () => {
  let db: DatabaseService;
  let repository: ContactRepository;
  
  beforeEach(async () => {
    // Initialize in-memory database
    db = new DatabaseService(':memory:');
    await db.initialize();
    
    repository = new ContactRepository(db);
  });
  
  afterEach(async () => {
    await db.close();
  });
  
  it('creates and retrieves a contact', async () => {
    const contact = {
      first_name: 'Jane',
      last_name: 'Smith',
      email: 'jane@example.com',
    };
    
    const id = await repository.create(contact);
    expect(id).toBeTruthy();
    
    const retrieved = await repository.getById(id);
    expect(retrieved).toMatchObject(contact);
  });
});
```

### 3.3 IPC Messaging Tests

```typescript
// tests/system/ipc/contact-handlers.spec.system.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { _electron as electron } from 'playwright';
import { startTestElectron } from '../../utils/electron-test-utils';

describe('Contact IPC Handlers', () => {
  let app;
  
  beforeEach(async () => {
    app = await startTestElectron({
      args: ['--test-mode'],
      env: { NODE_ENV: 'test', DB_PATH: ':memory:' }
    });
  });
  
  afterEach(async () => {
    if (app) await app.close();
  });
  
  it('handles contact:create IPC message', async () => {
    const result = await app.evaluate(({ ipcMain }) => {
      return ipcMain.invoke('contact:create', {
        first_name: 'Alice',
        last_name: 'Johnson',
        email: 'alice@example.com'
      });
    });
    
    expect(result.success).toBe(true);
    expect(result.data.id).toBeTruthy();
    expect(result.data.first_name).toBe('Alice');
  });
});
```

### 3.4 End-to-End Test Example

```typescript
// tests/e2e/flows/contact-creation.spec.e2e.ts
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';

test('User can create a new contact', async () => {
  // Launch the app
  const app = await electron.launch({ args: ['main.js'] });
  const page = await app.firstWindow();
  
  // Navigate to contacts page
  await page.getByRole('link', { name: 'Contacts' }).click();
  
  // Click add contact button
  await page.getByRole('button', { name: 'Add Contact' }).click();
  
  // Fill out form
  await page.getByLabel('First Name').fill('Bob');
  await page.getByLabel('Last Name').fill('Smith');
  await page.getByLabel('Email').fill('bob@example.com');
  
  // Save the contact
  await page.getByRole('button', { name: 'Save' }).click();
  
  // Verify the contact was created
  await expect(page.getByText('Bob Smith')).toBeVisible();
  
  // Close the app
  await app.close();
});
```

## 4. CI/CD Integration

- **Test Execution**: All tests run on every PR via GitHub Actions
- **Coverage Reports**: Generated and uploaded as artifacts
- **Performance Metrics**: Test execution time tracked over time
- **Priority**:
  1. Fast unit tests run first (fail fast)
  2. Integration tests follow
  3. E2E tests run last (and only on key branches)

## 5. Repository Structure

```
PersonalFlow/
├── src/
│   ├── main/
│   │   ├── **/*.ts
│   │   └── **/*.test.ts      # Main process unit tests
│   └── renderer/
│       ├── src/
│       │   ├── components/
│       │   │   ├── ComponentName.tsx
│       │   │   └── ComponentName.test.tsx  # Co-located component tests
│       │   └── utils/
│       │       ├── utility.ts
│       │       └── utility.test.ts        # Co-located utility tests
├── tests/
│   ├── mocks/                  # Shared mock objects and fixtures
│   ├── system/                 # Integration tests
│   │   ├── db/
│   │   ├── ipc/
│   │   └── services/
│   ├── e2e/                   # End-to-end tests
│   │   ├── flows/
│   │   └── utils/
│   └── utils/                 # Test helpers
├── vitest.config.ts           # Unit test configuration
├── vitest.system.config.ts    # System test configuration
└── playwright.config.ts       # E2E test configuration
```

## 6. Conclusion

This testing strategy ensures PersonalFlow maintains high quality while enabling rapid development. The approach balances thorough testing with development efficiency through a combination of:

- Co-located unit tests for rapid feedback
- Focused integration tests at system boundaries
- Strategic E2E tests for critical user flows

Implementation of this strategy should result in a robust, maintainable codebase with fewer regressions and higher developer confidence. 