// SPDX-License-Identifier: EUPL-1.2
// Test utilities for PersonalFlow components
import React from 'react';
import { render, RenderOptions } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { vi } from 'vitest';

// Mock electron API
const mockElectron = {
  analytics: {
    trackPageView: vi.fn(),
    trackFeatureUsage: vi.fn(),
    trackClick: vi.fn(),
    trackError: vi.fn(),
  },
  contacts: {
    getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  reminders: {
    getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
  },
};

// @ts-expect-error - Mocking global electron API
global.window.electronAPI = mockElectron;

interface CustomRenderOptions extends Omit<RenderOptions, 'wrapper'> {
  initialEntries?: string[];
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
