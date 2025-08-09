# Testing Strategy & Standards

## Overview
This document defines the mandatory testing standards for PersonalFlow to ensure code quality, maintainability, and reliability.

## Test Requirements

### 📋 Coverage Requirements
- **Minimum Coverage**: 80% for new components
- **Critical Functions**: 95% coverage for business logic
- **UI Components**: Must test all user interactions and edge cases
- **Services**: 100% coverage for public methods

### 🏗️ Standard Test Structure

Every component/service test must follow this structure:

```typescript
describe('ComponentName', () => {
  // Test setup
  beforeEach(() => {
    // Reset mocks, setup common state
  });

  afterEach(() => {
    // Cleanup
  });

  describe('Rendering', () => {
    it('should render with default props', () => { /* */ });
    it('should render with minimal props', () => { /* */ });
    it('should handle loading states', () => { /* */ });
    it('should handle error states', () => { /* */ });
  });

  describe('User Interactions', () => {
    it('should handle clicks', () => { /* */ });
    it('should handle form submissions', () => { /* */ });
    it('should handle keyboard navigation', () => { /* */ });
  });

  describe('API Integration', () => {
    it('should handle successful API calls', () => { /* */ });
    it('should handle API errors', () => { /* */ });
    it('should show loading states during API calls', () => { /* */ });
  });

  describe('Edge Cases', () => {
    it('should handle empty data', () => { /* */ });
    it('should handle invalid props', () => { /* */ });
    it('should handle network failures', () => { /* */ });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA attributes', () => { /* */ });
    it('should support keyboard navigation', () => { /* */ });
    it('should have semantic HTML', () => { /* */ });
  });
});
```

### 🎯 Component Testing Checklist

For every React component, ensure:

#### ✅ Rendering Tests
- [ ] Renders with default props
- [ ] Renders with all possible prop combinations
- [ ] Handles missing/undefined props gracefully
- [ ] Shows loading states appropriately
- [ ] Displays error states correctly

#### ✅ Interaction Tests  
- [ ] All clickable elements work
- [ ] Form submissions are handled
- [ ] Keyboard navigation works
- [ ] Hover states are tested
- [ ] Focus management is correct

#### ✅ State Management Tests
- [ ] Initial state is correct
- [ ] State updates work as expected
- [ ] Props changes trigger re-renders
- [ ] Cleanup occurs on unmount

#### ✅ Integration Tests
- [ ] API calls are made correctly
- [ ] Error handling works
- [ ] Loading states are shown
- [ ] Success states are displayed
- [ ] Data flows correctly

#### ✅ Accessibility Tests
- [ ] ARIA attributes are present
- [ ] Semantic HTML is used
- [ ] Keyboard navigation works
- [ ] Screen reader compatibility
- [ ] Color contrast is adequate

### 🔧 Service Testing Checklist

For every service class, ensure:

#### ✅ Method Tests
- [ ] All public methods are tested
- [ ] Return values are correct
- [ ] Error cases are handled
- [ ] Parameter validation works
- [ ] Side effects are tested

#### ✅ Integration Tests
- [ ] Database interactions work
- [ ] API calls are correct
- [ ] Error handling is robust
- [ ] Transactions are managed
- [ ] Cleanup occurs properly

#### ✅ Performance Tests
- [ ] Large datasets are handled
- [ ] Memory leaks are prevented
- [ ] Concurrent access works
- [ ] Caching is effective
- [ ] Timeouts are handled

## Test Utilities

### 🛠️ Component Test Template

Create this file: `src/utils/test-utils.tsx`

```typescript
import React from 'react';
import { render, RenderOptions } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';

// Add providers as needed
const AllTheProviders = ({ children }: { children: React.ReactNode }) => {
  return (
    <BrowserRouter>
      {children}
    </BrowserRouter>
  );
};

const customRender = (
  ui: React.ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>
) => render(ui, { wrapper: AllTheProviders, ...options });

export * from '@testing-library/react';
export { customRender as render };
```

### 🎭 Mock Utilities

Create this file: `src/utils/test-mocks.ts`

```typescript
// Standard API mock
export const mockApi = {
  invoke: jest.fn(),
};

// Standard contact mock
export const mockContact = {
  id: 'test-id',
  first_name: 'John',
  last_name: 'Doe',
  email: 'john@example.com',
  // ... other standard fields
};

// Common setup function
export const setupApiMocks = () => {
  Object.defineProperty(window, 'api', {
    value: mockApi,
    writable: true,
  });
  
  beforeEach(() => {
    jest.clearAllMocks();
  });
};
```

## Enforcement

### 🚫 Automatic Checks
- **Pre-commit Hook**: Runs test coverage check
- **CI Pipeline**: Blocks merge if coverage < 80%
- **Code Review**: Manual check for test quality

### 📊 Coverage Reports
- **HTML Reports**: Generated in `/coverage` directory
- **CI Integration**: Coverage posted to PR comments
- **Trending**: Track coverage over time

### 🎯 Quality Metrics
- **Test-to-Code Ratio**: Aim for 1:1 or better
- **Test Complexity**: Keep tests simple and focused
- **Test Performance**: Tests should run in < 5 seconds
- **Test Reliability**: No flaky tests allowed

## Best Practices

### ✅ DO
- Write tests before fixing bugs (TDD)
- Test behavior, not implementation
- Use descriptive test names
- Keep tests focused and small
- Mock external dependencies
- Test edge cases and error conditions

### ❌ DON'T
- Test implementation details
- Write overly complex tests
- Ignore failing tests
- Skip edge cases
- Mock everything
- Write tests without assertions

## File Organization

```
src/
├── components/
│   ├── Button/
│   │   ├── Button.tsx
│   │   ├── Button.test.tsx          # Component tests
│   │   └── Button.stories.tsx       # Storybook stories
├── services/
│   ├── ContactService.ts
│   ├── ContactService.test.ts       # Service tests
│   └── ContactService.integration.test.ts  # Integration tests
├── utils/
│   ├── test-utils.tsx              # Test utilities
│   └── test-mocks.ts               # Common mocks
└── __tests__/
    ├── setup.ts                    # Test configuration
    └── global.d.ts                 # Global test types
```

## Examples

### Component Test Example
```typescript
import { render, screen, fireEvent } from '../utils/test-utils';
import { Button } from './Button';

describe('Button', () => {
  describe('Rendering', () => {
    it('should render with default props', () => {
      render(<Button>Click me</Button>);
      expect(screen.getByRole('button')).toHaveTextContent('Click me');
    });
  });

  describe('User Interactions', () => {
    it('should call onClick when clicked', () => {
      const handleClick = jest.fn();
      render(<Button onClick={handleClick}>Click me</Button>);
      
      fireEvent.click(screen.getByRole('button'));
      expect(handleClick).toHaveBeenCalledTimes(1);
    });
  });

  describe('Accessibility', () => {
    it('should support keyboard navigation', () => {
      render(<Button>Click me</Button>);
      const button = screen.getByRole('button');
      
      button.focus();
      expect(button).toHaveFocus();
      
      fireEvent.keyDown(button, { key: 'Enter' });
      // Assert expected behavior
    });
  });
});
```

### Service Test Example
```typescript
import { ContactService } from './ContactService';

describe('ContactService', () => {
  let service: ContactService;
  
  beforeEach(() => {
    service = new ContactService();
  });

  describe('create', () => {
    it('should create contact successfully', async () => {
      const contactData = { first_name: 'John', last_name: 'Doe' };
      const result = await service.create(contactData);
      
      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('id');
    });

    it('should handle validation errors', async () => {
      const result = await service.create({});
      
      expect(result.success).toBe(false);
      expect(result.error).toContain('required');
    });
  });
});
```

## Migration Guide

### For Existing Components
1. Identify components without tests
2. Add tests using the standard structure
3. Achieve minimum coverage requirements
4. Refactor complex components if needed

### For New Components
1. Write tests alongside component development
2. Follow the testing checklist
3. Ensure coverage meets requirements
4. Include accessibility tests

---

**Remember**: Good tests are an investment in code quality and developer productivity. They catch bugs early, enable confident refactoring, and serve as living documentation.