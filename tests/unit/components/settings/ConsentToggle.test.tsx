/**
 * ConsentToggle Component Tests
 * Story 6-4: Manage Consent Per Integration
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mockGrantConsent = vi.fn().mockResolvedValue(undefined);
const mockRevokeConsent = vi.fn().mockResolvedValue(undefined);

let mockConsents: any[];
let mockIsLoading: boolean;
let mockError: string | null;

vi.mock('../../../../src/renderer/src/hooks/useConsent', () => ({
  useConsent: () => ({
    consents: mockConsents,
    isLoading: mockIsLoading,
    error: mockError,
    grantConsent: mockGrantConsent,
    revokeConsent: mockRevokeConsent,
    hasConsent: (type: string) => mockConsents.some((c: any) => c.integrationType === type && c.granted),
    refresh: vi.fn(),
  }),
}));

vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tSettings: (key: string) => key,
    tCommon: (key: string) => key,
  }),
}));

vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/IntegrationDataAccess',
  () => ({
    default: () => <div data-testid="integration-data-access">IntegrationDataAccess</div>,
  })
);

vi.mock('lucide-react', () => ({
  Mail: (props: any) => <span data-testid="icon-mail" {...props} />,
  BookUser: (props: any) => <span data-testid="icon-book-user" {...props} />,
  Linkedin: (props: any) => <span data-testid="icon-linkedin" {...props} />,
  AlertTriangle: (props: any) => <span data-testid="icon-alert-triangle" {...props} />,
}));

vi.mock('../../../../src/renderer/src/ui', () => ({
  Card: ({ children, ...props }: any) => <div data-testid={props['data-testid']} {...props}>{children}</div>,
  CardContent: ({ children, ...props }: any) => <div data-testid={props['data-testid']} {...props}>{children}</div>,
  CardDescription: ({ children }: any) => <div>{children}</div>,
  CardHeader: ({ children }: any) => <div>{children}</div>,
  CardTitle: ({ children }: any) => <div>{children}</div>,
  Switch: ({ checked, onCheckedChange, ...props }: any) => (
    <input
      type="checkbox"
      data-testid={props['data-testid']}
      checked={checked || false}
      onChange={(e) => onCheckedChange?.(e.target.checked)}
      disabled={props.disabled}
    />
  ),
  Label: ({ children, ...props }: any) => <label {...props}>{children}</label>,
  Skeleton: ({ ...props }: any) => <div data-testid="skeleton" {...props} />,
  Alert: ({ children, ...props }: any) => <div data-testid={props['data-testid']} {...props}>{children}</div>,
  AlertDescription: ({ children }: any) => <div>{children}</div>,
  Dialog: ({ children, open }: any) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children, ...props }: any) => <div data-testid={props['data-testid']} {...props}>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <div>{children}</div>,
  DialogDescription: ({ children }: any) => <div>{children}</div>,
  DialogFooter: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  Button: ({ children, onClick, disabled, ...props }: any) => (
    <button data-testid={props['data-testid']} onClick={onClick} disabled={disabled}>{children}</button>
  ),
}));

import ConsentToggle from '../../../../src/renderer/src/components/settings/privacy/ConsentToggle';

describe('ConsentToggle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConsents = [
      { integrationType: 'gmail', granted: false, scopes: [], grantedAt: null, revokedAt: null },
      { integrationType: 'mac_contacts', granted: false, scopes: [], grantedAt: null, revokedAt: null },
      { integrationType: 'linkedin', granted: false, scopes: [], grantedAt: null, revokedAt: null },
    ];
    mockIsLoading = false;
    mockError = null;
  });

  it('should render 3 integration toggles when loaded', () => {
    render(<ConsentToggle />);

    expect(screen.getByTestId('consent-toggle')).toBeInTheDocument();
    expect(screen.getByTestId('consent-toggle-gmail')).toBeInTheDocument();
    expect(screen.getByTestId('consent-toggle-mac_contacts')).toBeInTheDocument();
    expect(screen.getByTestId('consent-toggle-linkedin')).toBeInTheDocument();
  });

  it('should show loading skeletons', () => {
    mockIsLoading = true;
    render(<ConsentToggle />);

    expect(screen.getByTestId('consent-toggle-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('consent-toggle-gmail')).not.toBeInTheDocument();
  });

  it('should show error alert', () => {
    mockError = 'Failed to load';
    render(<ConsentToggle />);

    expect(screen.getByTestId('consent-toggle-error')).toBeInTheDocument();
  });

  it('should grant consent when toggle is switched on', async () => {
    render(<ConsentToggle />);

    fireEvent.click(screen.getByTestId('consent-toggle-gmail-switch'));

    await waitFor(() => {
      expect(mockGrantConsent).toHaveBeenCalledWith('gmail');
    });
  });

  it('should show revoke dialog when toggle is switched off', () => {
    mockConsents = [
      { integrationType: 'gmail', granted: true, scopes: [], grantedAt: '2026-02-15T10:00:00.000Z', revokedAt: null },
      { integrationType: 'mac_contacts', granted: false, scopes: [], grantedAt: null, revokedAt: null },
      { integrationType: 'linkedin', granted: false, scopes: [], grantedAt: null, revokedAt: null },
    ];

    render(<ConsentToggle />);
    fireEvent.click(screen.getByTestId('consent-toggle-gmail-switch'));

    expect(screen.getByTestId('consent-toggle-revoke-dialog')).toBeInTheDocument();
  });

  it('should confirm revoke', async () => {
    mockConsents = [
      { integrationType: 'gmail', granted: true, scopes: [], grantedAt: '2026-02-15T10:00:00.000Z', revokedAt: null },
      { integrationType: 'mac_contacts', granted: false, scopes: [], grantedAt: null, revokedAt: null },
      { integrationType: 'linkedin', granted: false, scopes: [], grantedAt: null, revokedAt: null },
    ];

    render(<ConsentToggle />);
    fireEvent.click(screen.getByTestId('consent-toggle-gmail-switch'));
    fireEvent.click(screen.getByTestId('consent-toggle-revoke-confirm'));

    await waitFor(() => {
      expect(mockRevokeConsent).toHaveBeenCalledWith('gmail');
    });
  });

  it('should cancel revoke without revoking', () => {
    mockConsents = [
      { integrationType: 'gmail', granted: true, scopes: [], grantedAt: '2026-02-15T10:00:00.000Z', revokedAt: null },
      { integrationType: 'mac_contacts', granted: false, scopes: [], grantedAt: null, revokedAt: null },
      { integrationType: 'linkedin', granted: false, scopes: [], grantedAt: null, revokedAt: null },
    ];

    render(<ConsentToggle />);
    fireEvent.click(screen.getByTestId('consent-toggle-gmail-switch'));
    fireEvent.click(screen.getByTestId('consent-toggle-revoke-cancel'));

    expect(screen.queryByTestId('consent-toggle-revoke-dialog')).not.toBeInTheDocument();
    expect(mockRevokeConsent).not.toHaveBeenCalled();
  });
});
