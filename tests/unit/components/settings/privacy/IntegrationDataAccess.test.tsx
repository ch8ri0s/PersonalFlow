// SPDX-License-Identifier: EUPL-1.2
/**
 * IntegrationDataAccess — the manifest surface the consent disclosure dialog
 * renders (Story 62.2 AC11).
 *
 * Load-bearing: the accessed / NOT-accessed split is the disclosure. A
 * silently empty list (manifest still loading, or the fetch failed) must
 * never look like "this integration reads nothing" — hence the explicit
 * skeleton and error assertions.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
// Matcher TYPES (toBeInTheDocument/...): tsconfig excludes tests/**, so the
// global augmentation never reaches this file's program.
import '@testing-library/jest-dom';
import { render, screen, fireEvent } from '@testing-library/react';
import IntegrationDataAccess from '../../../../../src/renderer/src/components/settings/privacy/IntegrationDataAccess';

vi.mock('lucide-react', () => ({
  CheckCircle2: (props: any) => <div data-testid="icon-accessed" {...props} />,
  XCircle: (props: any) => <div data-testid="icon-not-accessed" {...props} />,
  ChevronDown: (props: any) => (
    <div data-testid="icon-chevron-down" {...props} />
  ),
  ChevronUp: (props: any) => <div data-testid="icon-chevron-up" {...props} />,
  ArrowRight: (props: any) => <div data-testid="icon-one-way" {...props} />,
  RefreshCw: (props: any) => <div data-testid="icon-two-way" {...props} />,
}));

// Pass-through UI primitives — the test drives the component without Radix
// portal/animation machinery.
vi.mock('../../../../../src/renderer/src/ui', () => ({
  Skeleton: (props: any) => <div data-testid="skeleton" {...props} />,
  Alert: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  AlertDescription: ({ children }: any) => <div>{children}</div>,
  Button: ({ children, onClick, ...props }: any) => (
    <button onClick={onClick} {...props}>
      {children}
    </button>
  ),
}));

// A context-backed Collapsible so expand/collapse is a real state transition
// rather than an always-rendered body.
vi.mock('../../../../../src/renderer/src/ui/shadcn/collapsible', async () => {
  const react = await import('react');
  const Ctx = react.createContext<{
    open: boolean;
    onOpenChange: (next: boolean) => void;
  }>({ open: false, onOpenChange: () => {} });
  return {
    Collapsible: ({ open, onOpenChange, children }: any) =>
      react.createElement(
        Ctx.Provider,
        { value: { open, onOpenChange } },
        children
      ),
    CollapsibleTrigger: ({ children }: any) => {
      const { open, onOpenChange } = react.useContext(Ctx);
      return react.createElement(
        'div',
        { onClick: () => onOpenChange(!open) },
        children
      );
    },
    CollapsibleContent: ({ children }: any) => {
      const { open } = react.useContext(Ctx);
      return open ? react.createElement('div', null, children) : null;
    },
  };
});

// Return the raw key so assertions target stable literals rather than copy.
vi.mock('../../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    tCommon: (key: string) => key,
    tSettings: (key: string) => key,
  }),
}));

const mockUseIntegrationManifest = vi.fn();
vi.mock(
  '../../../../../src/renderer/src/hooks/privacy/useIntegrationManifest',
  () => ({
    useIntegrationManifest: (integrationType: string) =>
      mockUseIntegrationManifest(integrationType),
  })
);

const gmailManifest = {
  integrationType: 'gmail',
  displayNameKey: 'manifest.gmail.displayName',
  summaryKey: 'manifest.gmail.summary',
  syncDirection: 'read_only',
  syncDirectionKey: 'manifest.syncDirection.readOnly',
  accessedData: [
    {
      labelKey: 'manifest.gmail.accessed.emailHeaders',
      descriptionKey: 'manifest.gmail.accessed.emailHeadersDesc',
    },
    {
      labelKey: 'manifest.gmail.accessed.contactNames',
      descriptionKey: 'manifest.gmail.accessed.contactNamesDesc',
    },
  ],
  notAccessedData: [
    {
      labelKey: 'manifest.gmail.notAccessed.emailBody',
      descriptionKey: 'manifest.gmail.notAccessed.emailBodyDesc',
    },
  ],
  dataFlowDescriptionKey: 'manifest.gmail.dataFlow',
  learnMoreContentKey: 'manifest.gmail.learnMore',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockUseIntegrationManifest.mockReturnValue({
    manifest: gmailManifest,
    isLoading: false,
    error: null,
  });
});

describe('IntegrationDataAccess', () => {
  it('renders skeletons while the manifest is loading', () => {
    mockUseIntegrationManifest.mockReturnValue({
      manifest: null,
      isLoading: true,
      error: null,
    });

    render(<IntegrationDataAccess integrationType="gmail" />);

    expect(
      screen.getByTestId('integration-data-access-gmail-loading')
    ).toBeInTheDocument();
    expect(screen.getAllByTestId('skeleton')).toHaveLength(3);
    // No disclosure claims while the manifest is unknown.
    expect(screen.queryByText('manifest.whatWeAccess')).not.toBeInTheDocument();
  });

  it('renders an alert when the manifest fetch failed', () => {
    mockUseIntegrationManifest.mockReturnValue({
      manifest: null,
      isLoading: false,
      error: 'boom',
    });

    render(<IntegrationDataAccess integrationType="gmail" />);

    expect(
      screen.getByTestId('integration-data-access-gmail-error')
    ).toBeInTheDocument();
    expect(screen.getByText('manifest.loadError')).toBeInTheDocument();
    expect(screen.queryByText('manifest.whatWeAccess')).not.toBeInTheDocument();
  });

  it('renders nothing when there is no manifest and no error', () => {
    mockUseIntegrationManifest.mockReturnValue({
      manifest: null,
      isLoading: false,
      error: null,
    });

    const { container } = render(
      <IntegrationDataAccess integrationType="gmail" />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('renders the accessed and not-accessed lists with descriptions', () => {
    render(<IntegrationDataAccess integrationType="gmail" />);

    expect(screen.getByText('manifest.gmail.summary')).toBeInTheDocument();
    expect(screen.getByText('manifest.whatWeAccess')).toBeInTheDocument();
    expect(screen.getByText('manifest.whatWeDontAccess')).toBeInTheDocument();

    expect(
      screen.getAllByTestId('integration-data-access-gmail-field-accessed')
    ).toHaveLength(2);
    expect(
      screen.getAllByTestId('integration-data-access-gmail-field-not-accessed')
    ).toHaveLength(1);

    expect(
      screen.getByText('manifest.gmail.accessed.emailHeaders')
    ).toBeInTheDocument();
    expect(
      screen.getByText('manifest.gmail.accessed.emailHeadersDesc')
    ).toBeInTheDocument();
    expect(
      screen.getByText('manifest.gmail.notAccessed.emailBody')
    ).toBeInTheDocument();
    expect(screen.getByText('manifest.gmail.dataFlow')).toBeInTheDocument();
  });

  it('renders the sync direction from the manifest key', () => {
    render(<IntegrationDataAccess integrationType="gmail" />);

    expect(
      screen.getByTestId('integration-data-access-gmail-sync-direction')
    ).toBeInTheDocument();
    expect(
      screen.getByText('manifest.syncDirection.readOnly')
    ).toBeInTheDocument();
    expect(screen.getByTestId('icon-one-way')).toBeInTheDocument();
  });

  it('expands and collapses the learn-more section', () => {
    render(<IntegrationDataAccess integrationType="gmail" />);

    const trigger = screen.getByTestId(
      'integration-data-access-gmail-learn-more-trigger'
    );
    expect(screen.getByText('manifest.learnMoreButton')).toBeInTheDocument();
    expect(
      screen.queryByTestId('integration-data-access-gmail-learn-more-content')
    ).not.toBeInTheDocument();

    fireEvent.click(trigger);

    expect(
      screen.getByTestId('integration-data-access-gmail-learn-more-content')
    ).toBeInTheDocument();
    expect(screen.getByText('manifest.gmail.learnMore')).toBeInTheDocument();
    expect(screen.getByText('manifest.hideDetails')).toBeInTheDocument();

    fireEvent.click(
      screen.getByTestId('integration-data-access-gmail-learn-more-trigger')
    );

    expect(
      screen.queryByTestId('integration-data-access-gmail-learn-more-content')
    ).not.toBeInTheDocument();
    expect(screen.getByText('manifest.learnMoreButton')).toBeInTheDocument();
  });

  it('honours an explicit data-testid and requests the given integration type', () => {
    render(
      <IntegrationDataAccess
        integrationType="mac_contacts"
        data-testid="consent-manifest"
      />
    );

    expect(mockUseIntegrationManifest).toHaveBeenCalledWith('mac_contacts');
    expect(screen.getByTestId('consent-manifest')).toBeInTheDocument();
    expect(screen.getByTestId('consent-manifest-accessed')).toBeInTheDocument();
  });
});
