import React, { ReactElement, ReactNode } from 'react';
import { render, RenderOptions, RenderResult } from '@testing-library/react';
import { MemoryRouter, MemoryRouterProps } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from 'i18next';
import { GlobalConfirmationModal } from '../../src/renderer/src/components/GlobalConfirmationModal';

/**
 * Extended render options that support custom providers
 */
interface RenderWithProvidersOptions extends Omit<RenderOptions, 'wrapper'> {
  /**
   * Initial route for MemoryRouter (default: '/')
   */
  route?: string;

  /**
   * Initial entries for MemoryRouter (overrides route if provided)
   */
  initialEntries?: string[];

  /**
   * Additional router props
   */
  routerProps?: Partial<MemoryRouterProps>;

  /**
   * Whether to wrap with ConfirmationModalProvider (default: true)
   */
  withConfirmationModal?: boolean;

  /**
   * Custom i18n instance (uses default test i18n if not provided)
   */
  i18nInstance?: typeof i18n;
}

/**
 * Extended render result that includes helper utilities
 */
interface RenderWithProvidersResult extends RenderResult {
  /**
   * Re-render the component with the same providers
   */
  rerender: (ui: React.ReactElement) => void;
}

/**
 * Renders a React component with all standard test providers.
 *
 * This helper wraps components with:
 * - I18nextProvider (for translations)
 * - MemoryRouter (for routing)
 * - ConfirmationModalProvider (for modal confirmations)
 *
 * @example
 * ```tsx
 * // Basic usage
 * renderWithProviders(<MyComponent />);
 *
 * // With custom route
 * renderWithProviders(<ContactDetail />, { route: '/contacts/123' });
 *
 * // With multiple routes
 * renderWithProviders(<App />, {
 *   initialEntries: ['/contacts', '/companies', '/contacts/123'],
 *   routerProps: { initialIndex: 2 }
 * });
 *
 * // Without confirmation modal provider
 * renderWithProviders(<SimpleComponent />, { withConfirmationModal: false });
 * ```
 */
export function renderWithProviders(
  ui: ReactElement,
  options: RenderWithProvidersOptions = {}
): RenderWithProvidersResult {
  const {
    route = '/',
    initialEntries,
    routerProps = {},
    withConfirmationModal = true,
    i18nInstance = i18n,
    ...renderOptions
  } = options;

  // Determine router initial entries
  const routerInitialEntries = initialEntries || [route];

  /**
   * Wrapper component that provides all necessary test providers
   * Note: ConfirmationModal now uses Zustand store, so we render
   * GlobalConfirmationModal as a sibling rather than wrapping
   */
  function AllTheProviders({ children }: { children: ReactNode }): JSX.Element {
    return (
      <I18nextProvider i18n={i18nInstance}>
        <MemoryRouter initialEntries={routerInitialEntries} {...routerProps}>
          {children}
          {withConfirmationModal && <GlobalConfirmationModal />}
        </MemoryRouter>
      </I18nextProvider>
    );
  }

  const renderResult = render(ui, { wrapper: AllTheProviders, ...renderOptions });

  return {
    ...renderResult,
    // Custom rerender that just re-renders the UI without re-wrapping in providers
    rerender: (rerenderUi: ReactElement) => renderResult.rerender(rerenderUi),
  };
}

/**
 * Helper to create a wrapper component with providers.
 * Useful for React Testing Library's renderHook.
 *
 * @example
 * ```tsx
 * import { renderHook } from '@testing-library/react';
 *
 * const { result } = renderHook(() => useMyHook(), {
 *   wrapper: createProviderWrapper({ route: '/contacts' })
 * });
 * ```
 */
export function createProviderWrapper(
  options: Omit<RenderWithProvidersOptions, 'container' | 'baseElement' | 'hydrate' | 'queries'> = {}
): React.FC<{ children: ReactNode }> {
  const {
    route = '/',
    initialEntries,
    routerProps = {},
    withConfirmationModal = true,
    i18nInstance = i18n,
  } = options;

  const routerInitialEntries = initialEntries || [route];

  return function Wrapper({ children }: { children: ReactNode }): JSX.Element {
    return (
      <I18nextProvider i18n={i18nInstance}>
        <MemoryRouter initialEntries={routerInitialEntries} {...routerProps}>
          {children}
          {withConfirmationModal && <GlobalConfirmationModal />}
        </MemoryRouter>
      </I18nextProvider>
    );
  };
}

/**
 * Re-export for backward compatibility with existing tests
 * @deprecated Use renderWithProviders instead
 */
export const renderWithRouter = renderWithProviders;
