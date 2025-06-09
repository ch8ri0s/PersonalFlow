import React, { ReactNode } from 'react';
import { render, RenderOptions } from '@testing-library/react';
import { MemoryRouter, MemoryRouterProps } from 'react-router-dom';
import { jest } from '@jest/globals';

// Custom render function with router
interface CustomRenderOptions extends Omit<RenderOptions, 'wrapper'> {
  routerProps?: Partial<MemoryRouterProps>;
}

export const renderWithRouter = (
  ui: React.ReactElement,
  options: CustomRenderOptions = {}
) => {
  const { routerProps = {}, ...renderOptions } = options;
  
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={['/contacts']} {...routerProps}>
      {children}
    </MemoryRouter>
  );

  return render(ui, { wrapper: Wrapper, ...renderOptions });
};

// Mock Electron API utilities
export const createMockElectronAPI = (overrides = {}) => ({
  contacts: {
    getAll: jest.fn().mockResolvedValue([]),
    getById: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue({ success: true, data: {} }),
    update: jest.fn().mockResolvedValue({ success: true, data: {} }),
    delete: jest.fn().mockResolvedValue({ success: true }),
    search: jest.fn().mockResolvedValue([]),
    ...overrides.contacts,
  },
  organizations: {
    getAll: jest.fn().mockResolvedValue([]),
    getById: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue({ success: true, data: {} }),
    update: jest.fn().mockResolvedValue({ success: true, data: {} }),
    delete: jest.fn().mockResolvedValue({ success: true }),
    ...overrides.organizations,
  },
  settings: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    getAll: jest.fn().mockResolvedValue({}),
    ...overrides.settings,
  },
  ai: {
    enhanceContact: jest.fn().mockResolvedValue({ enhanced: true }),
    generateOutreach: jest.fn().mockResolvedValue('Generated template'),
    ...overrides.ai,
  },
  dialog: {
    showSaveDialog: jest.fn().mockResolvedValue({ canceled: false, filePath: '/tmp/test.csv' }),
    showOpenDialog: jest.fn().mockResolvedValue({ canceled: false, filePaths: ['/tmp/test.csv'] }),
    showMessageBox: jest.fn().mockResolvedValue({ response: 0 }),
    ...overrides.dialog,
  },
  ...overrides,
});

// Mock context providers
export const createMockContactContext = (overrides = {}) => ({
  contacts: [],
  organizations: [],
  isLoading: false,
  error: null,
  refreshContacts: jest.fn(),
  refreshOrganizations: jest.fn(),
  ...overrides,
});

// Utility for testing components with context
export const renderWithContext = (
  ui: React.ReactElement,
  {
    contextValue = {},
    routerProps = {},
    ...renderOptions
  }: {
    contextValue?: any;
    routerProps?: Partial<MemoryRouterProps>;
  } & Omit<RenderOptions, 'wrapper'> = {}
) => {
  // This would be customized based on your actual context providers
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={['/contacts']} {...routerProps}>
      {/* Add your context providers here when you have them */}
      {children}
    </MemoryRouter>
  );

  return render(ui, { wrapper: Wrapper, ...renderOptions });
};

// User event utilities
export const createUserEventHelpers = () => ({
  fillContactForm: async (user: any, contactData: any) => {
    if (contactData.firstName) {
      const firstNameInput = document.querySelector('input[name="firstName"]') as HTMLInputElement;
      if (firstNameInput) await user.type(firstNameInput, contactData.firstName);
    }
    
    if (contactData.lastName) {
      const lastNameInput = document.querySelector('input[name="lastName"]') as HTMLInputElement;
      if (lastNameInput) await user.type(lastNameInput, contactData.lastName);
    }
    
    if (contactData.email) {
      const emailInput = document.querySelector('input[name="email"]') as HTMLInputElement;
      if (emailInput) await user.type(emailInput, contactData.email);
    }
    
    if (contactData.phone) {
      const phoneInput = document.querySelector('input[name="phone"]') as HTMLInputElement;
      if (phoneInput) await user.type(phoneInput, contactData.phone);
    }
  },
  
  submitForm: async (user: any, formSelector = 'form') => {
    const form = document.querySelector(formSelector) as HTMLFormElement;
    if (form) {
      const submitButton = form.querySelector('button[type="submit"]') as HTMLButtonElement;
      if (submitButton) {
        await user.click(submitButton);
      }
    }
  },
  
  openDropdown: async (user: any, dropdownSelector: string) => {
    const dropdown = document.querySelector(dropdownSelector) as HTMLElement;
    if (dropdown) {
      await user.click(dropdown);
    }
  },
  
  selectDropdownOption: async (user: any, optionText: string) => {
    const option = document.querySelector(`[role="option"]`) as HTMLElement;
    if (option && option.textContent?.includes(optionText)) {
      await user.click(option);
    }
  },
});

// Mock file operations for testing file uploads/downloads
export const createMockFile = (name: string, content: string, type = 'text/plain') => {
  const file = new File([content], name, { type });
  return file;
};

export const createMockFileList = (files: File[]) => {
  const fileList = {
    length: files.length,
    item: (index: number) => files[index] || null,
    ...files,
  };
  
  Object.setPrototypeOf(fileList, FileList.prototype);
  return fileList as FileList;
};

// Test utilities for async operations
export const waitForAsyncOperation = (ms = 100) => {
  return new Promise(resolve => setTimeout(resolve, ms));
};

export const flushPromises = () => {
  return new Promise(resolve => setImmediate(resolve));
};

// Mock intersection observer for components that use it
export const createMockIntersectionObserver = () => {
  const mockIntersectionObserver = jest.fn();
  mockIntersectionObserver.mockReturnValue({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  });
  
  window.IntersectionObserver = mockIntersectionObserver;
  return mockIntersectionObserver;
};

// Mock resize observer for components that use it
export const createMockResizeObserver = () => {
  const mockResizeObserver = jest.fn();
  mockResizeObserver.mockReturnValue({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  });
  
  window.ResizeObserver = mockResizeObserver;
  return mockResizeObserver;
};

// Custom matchers for common assertions
export const customMatchers = {
  toBeValidContact: (received: any) => {
    const required = ['firstName', 'lastName'];
    const missing = required.filter(field => !received[field]);
    
    if (missing.length > 0) {
      return {
        message: () => `Contact is missing required fields: ${missing.join(', ')}`,
        pass: false,
      };
    }

    if (received.email && !isValidEmail(received.email)) {
      return {
        message: () => `Contact has invalid email: ${received.email}`,
        pass: false,
      };
    }

    return {
      message: () => 'Contact is valid',
      pass: true,
    };
  },
  
  toHaveBeenCalledWithContact: (mockFn: jest.Mock, expectedContact: any) => {
    const calls = mockFn.mock.calls;
    const foundCall = calls.find(call => 
      call[0] && 
      call[0].firstName === expectedContact.firstName &&
      call[0].lastName === expectedContact.lastName
    );
    
    return {
      message: () => foundCall 
        ? `Expected mock not to have been called with contact ${expectedContact.firstName} ${expectedContact.lastName}`
        : `Expected mock to have been called with contact ${expectedContact.firstName} ${expectedContact.lastName}`,
      pass: !!foundCall,
    };
  },
};

// Helper to validate email format
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Setup function to extend Jest matchers
export const setupCustomMatchers = () => {
  expect.extend(customMatchers);
};

declare global {
  namespace jest {
    interface Matchers<R> {
      toBeValidContact(): R;
      toHaveBeenCalledWithContact(expectedContact: any): R;
    }
  }
}
