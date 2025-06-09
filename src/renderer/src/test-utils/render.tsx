// Test utilities for PersonalFlow components
import { render, RenderOptions } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ReactElement } from 'react';

// Mock Electron APIs globally
export const mockElectronAPI = {
  knowledgeGraph: {
    getEntityByCompanyId: jest.fn(),
    getEntityNetwork: jest.fn(),
    createEntity: jest.fn(),
    addObservation: jest.fn()
  }
};

export const mockWindowAPI = {
  api: {
    invoke: jest.fn(),
    log: jest.fn()
  }
};

// Provider wrapper for tests
const AllTheProviders = ({ children }: { children: React.ReactNode }) => {
  return (
    <MemoryRouter>
      {children}
    </MemoryRouter>
  );
};

// Custom render function
const customRender = (
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>
) => render(ui, { wrapper: AllTheProviders, ...options });

// Re-export everything
export * from '@testing-library/react';
export { customRender as render };
