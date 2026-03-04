/**
 * @vitest-environment happy-dom
 * Tests for onboarding routing gating in AppRoutes
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';

// Mock useTheme
vi.mock('../../../src/renderer/src/hooks/app/useTheme', () => ({
  useTheme: () => ({ themeMode: 'light', setThemeMode: vi.fn() }),
}));

// Mock uiStore (graph mode off)
vi.mock('../../../src/renderer/src/stores/uiStore', () => ({
  useUIStore: vi.fn(() => 'classic'),
  selectViewMode: vi.fn((state: any) => state.viewMode),
}));

// Mock AppLayout to avoid sidebar complexity
vi.mock('../../../src/renderer/src/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="app-layout">{children}</div>
  ),
}));

// Mock RouteErrorBoundary
vi.mock('../../../src/renderer/src/components/ErrorBoundary', () => ({
  RouteErrorBoundary: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

// Mock pages
vi.mock('../../../src/renderer/src/pages/Dashboard', () => ({
  default: () => <div data-testid="dashboard">Dashboard</div>,
}));

vi.mock('../../../src/renderer/src/pages/Welcome', () => ({
  default: () => <div data-testid="welcome">Welcome</div>,
  Welcome: () => <div data-testid="welcome">Welcome</div>,
}));

describe('Onboarding routing gating', () => {
  beforeEach(async () => {
    vi.resetModules();
    // Reset the module-level cache in useOnboarding
    const { _resetOnboardingCache } =
      await import('../../../src/renderer/src/hooks/app/useOnboarding');
    _resetOnboardingCache();
  });

  describe('AC4: Returning user bypass', () => {
    it('shows dashboard when onboarding is completed', async () => {
      // Returning user: completed=true
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { completed: true, step: 0 },
      });

      const { AppRoutes } =
        await import('../../../src/renderer/src/layout/AppRoutes');

      render(
        <MemoryRouter initialEntries={['/']}>
          <AppRoutes />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('app-layout')).toBeInTheDocument();
      });
    });

    it('shows welcome page when onboarding is not completed', async () => {
      // New user: completed=false
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { completed: false, step: 0 },
      });

      const { AppRoutes } =
        await import('../../../src/renderer/src/layout/AppRoutes');

      render(
        <MemoryRouter initialEntries={['/']}>
          <AppRoutes />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('welcome')).toBeInTheDocument();
      });
    });
  });

  describe('AC5: Welcome route exists', () => {
    it('renders welcome page at /welcome route', async () => {
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { completed: false, step: 0 },
      });

      const { AppRoutes } =
        await import('../../../src/renderer/src/layout/AppRoutes');

      render(
        <MemoryRouter initialEntries={['/welcome']}>
          <AppRoutes />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('welcome')).toBeInTheDocument();
      });
    });
  });
});
