// SPDX-License-Identifier: EUPL-1.2
/**
 * Custom Test Utils
 * Provides standardized testing utilities for PersonalFlow components
 */

import React from 'react';
import {
  render,
  RenderOptions,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router-dom';
import { vi, describe, it, expect, type MockedFunction } from 'vitest';

// Mock providers for testing
const TestProviders = ({ children }: { children: React.ReactNode }) => {
  return <BrowserRouter>{children}</BrowserRouter>;
};

/**
 * Custom render function with all providers
 */
const customRender = (
  ui: React.ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>
) => {
  return render(ui, { wrapper: TestProviders, ...options });
};

/**
 * Standard accessibility tests for components
 */
export const runAccessibilityTests = (getComponent: () => HTMLElement) => {
  describe('Accessibility', () => {
    it('should be keyboard navigable', () => {
      const component = getComponent();
      component.focus();
      expect(component).toHaveFocus();
    });

    it('should have proper ARIA attributes', () => {
      const component = getComponent();
      // Check for common ARIA attributes
      expect(component).toHaveAttribute('role');
    });

    it('should support Enter key activation', () => {
      const component = getComponent();
      const mockFn = vi.fn();

      if (component.tagName === 'BUTTON') {
        component.onclick = mockFn;
        fireEvent.keyDown(component, { key: 'Enter' });
        expect(mockFn).toHaveBeenCalled();
      }
    });
  });
};

/**
 * Standard loading state tests
 */
export const testLoadingStates = async (
  renderComponent: (props: any) => void,
  loadingTestId: string = 'loading'
) => {
  describe('Loading States', () => {
    it('should show loading state', () => {
      renderComponent({ loading: true });
      expect(screen.getByTestId(loadingTestId)).toBeInTheDocument();
    });

    it('should hide loading state when not loading', () => {
      renderComponent({ loading: false });
      expect(screen.queryByTestId(loadingTestId)).not.toBeInTheDocument();
    });
  });
};

/**
 * Standard error state tests
 */
export const testErrorStates = (
  renderComponent: (props: any) => void,
  errorTestId: string = 'error'
) => {
  describe('Error States', () => {
    it('should show error message', () => {
      const errorMessage = 'Something went wrong';
      renderComponent({ error: errorMessage });
      expect(screen.getByText(errorMessage)).toBeInTheDocument();
    });

    it('should hide error when no error', () => {
      renderComponent({ error: null });
      expect(screen.queryByTestId(errorTestId)).not.toBeInTheDocument();
    });
  });
};

/**
 * Standard form interaction tests
 */
export const testFormInteractions = async (
  getForm: () => HTMLFormElement,
  submitHandler: MockedFunction<any>
) => {
  describe('Form Interactions', () => {
    it('should handle form submission', async () => {
      const form = getForm();
      fireEvent.submit(form);
      await waitFor(() => {
        expect(submitHandler).toHaveBeenCalled();
      });
    });

    it('should validate required fields', async () => {
      const form = getForm();
      const requiredInputs = form.querySelectorAll(
        'input[required], textarea[required], select[required]'
      );

      requiredInputs.forEach((input) => {
        fireEvent.change(input, { target: { value: '' } });
        fireEvent.blur(input);
      });

      fireEvent.submit(form);

      // Check for validation messages
      await waitFor(() => {
        const validationMessages = form.querySelectorAll(
          '[role="alert"], .error-message, [data-testid*="error"]'
        );
        expect(validationMessages.length).toBeGreaterThan(0);
      });
    });
  });
};

/**
 * Test component with different prop combinations
 */
export const testPropCombinations = (
  Component: React.ComponentType<any>,
  propCombinations: Record<string, any>[]
) => {
  describe('Prop Combinations', () => {
    propCombinations.forEach((props, index) => {
      it(`should render with prop combination ${index + 1}`, () => {
        expect(() => customRender(<Component {...props} />)).not.toThrow();
      });
    });
  });
};

/**
 * Test component edge cases
 */
export const testEdgeCases = (
  Component: React.ComponentType<any>,
  edgeCaseProps: Record<string, any>[]
) => {
  describe('Edge Cases', () => {
    edgeCaseProps.forEach((props, index) => {
      it(`should handle edge case ${index + 1}`, () => {
        expect(() => customRender(<Component {...props} />)).not.toThrow();
      });
    });
  });
};

/**
 * Utility to wait for async operations
 */
export const waitForAsync = async (
  callback: () => Promise<void> | void,
  timeout: number = 5000
) => {
  await waitFor(
    async () => {
      await callback();
    },
    { timeout }
  );
};

/**
 * Mock user interactions
 */
export const mockUser = userEvent.setup();

/**
 * Helper to get elements by test id with error message
 */
export const getByTestIdWithError = (testId: string) => {
  try {
    return screen.getByTestId(testId);
  } catch (error) {
    const availableTestIds = screen.getAllByTestId(/.*/);
    throw new Error(
      `Element with test id "${testId}" not found. Available test ids: ${availableTestIds
        .map((el) => el.getAttribute('data-testid'))
        .join(', ')}`
    );
  }
};

/**
 * Helper to check if element has specific classes
 */
export const expectElementToHaveClasses = (
  element: HTMLElement,
  classes: string[]
) => {
  classes.forEach((className) => {
    expect(element).toHaveClass(className);
  });
};

/**
 * Helper to test component cleanup
 */
export const testCleanup = (
  renderComponent: () => ReturnType<typeof customRender>,
  cleanupAssertions: () => void
) => {
  describe('Cleanup', () => {
    it('should cleanup properly on unmount', () => {
      const { unmount } = renderComponent();
      unmount();
      cleanupAssertions();
    });
  });
};

// Re-export everything from testing library
export * from '@testing-library/react';
export { customRender as render };

// Export common test patterns
export const TEST_IDS = {
  LOADING: 'loading-indicator',
  ERROR: 'error-message',
  SUCCESS: 'success-message',
  FORM: 'test-form',
  BUTTON: 'test-button',
  INPUT: 'test-input',
  MODAL: 'modal',
  DROPDOWN: 'dropdown',
  TABLE: 'data-table',
  CARD: 'card',
  HEADER: 'header',
  FOOTER: 'footer',
  SIDEBAR: 'sidebar',
  MAIN_CONTENT: 'main-content',
} as const;

export const COMMON_PROPS = {
  loading: [true, false],
  disabled: [true, false],
  variant: ['primary', 'secondary', 'danger'],
  size: ['small', 'medium', 'large'],
} as const;
