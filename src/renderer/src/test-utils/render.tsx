// Test utilities for PersonalFlow components
import React from 'react';
import { render, RenderOptions } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { ReactElement } from 'react';

// Mock electron API
const mockElectron = {
  analytics: {
    trackPageView: jest.fn(),
    trackFeatureUsage: jest.fn(),
    trackClick: jest.fn(),
    trackError: jest.fn(),
  },
  contacts: {
    getAll: jest.fn().mockResolvedValue({ success: true, data: [] }),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  reminders: {
    getAll: jest.fn().mockResolvedValue({ success: true, data: [] }),
  },
};

// @ts-expect-error - Mocking global electron API
global.window.electronAPI = mockElectron;

// Provider wrapper for tests
const AllTheProviders = ({ children }: { children: React.ReactNode }) => {
  return (
    <BrowserRouter>
      {children}
    </BrowserRouter>
  );
};

interface CustomRenderOptions extends Omit<RenderOptions, 'wrapper'> {
  initialEntries?: string[]
}

// Custom render function
const customRender = (
  ui: React.ReactElement,
  options?: CustomRenderOptions
) => {
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <BrowserRouter>{children}</BrowserRouter>
  );

  return render(ui, { wrapper: Wrapper, ...options });
};

// Re-export everything
export * from '@testing-library/react';
export { customRender as render };
