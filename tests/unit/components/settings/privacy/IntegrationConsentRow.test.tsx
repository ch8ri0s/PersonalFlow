// SPDX-License-Identifier: EUPL-1.2
/**
 * IntegrationConsentRow — Story 62.5 unit coverage (AC1–AC4, AC6).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import IntegrationConsentRow from '../../../../../src/renderer/src/components/settings/privacy/IntegrationConsentRow';
import {
  markPendingConsentGrant,
  consumePendingConsentGrant,
  resetPendingConsentGrants,
} from '../../../../../src/renderer/src/hooks/privacy/pendingConsentGrant';

vi.mock('lucide-react', () => ({
  Loader2: (props: any) => <div data-testid="loader-icon" {...props} />,
  ShieldAlert: (props: any) => <div data-testid="shield-alert" {...props} />,
  ShieldCheck: (props: any) => <div data-testid="shield-check" {...props} />,
  ShieldOff: (props: any) => <div data-testid="shield-off" {...props} />,
}));

vi.mock('../../../../../src/renderer/src/ui', () => ({
  Badge: ({ children, ...props }: any) => <span {...props}>{children}</span>,
  Button: ({ children, onClick, disabled, ...props }: any) => (
    <button onClick={onClick} disabled={disabled} {...props}>
      {children}
    </button>
  ),
  AlertDialog: ({ open, children }: any) =>
    open ? <div data-testid="alert-dialog-root">{children}</div> : null,
  AlertDialogContent: ({ children, ...props }: any) => (
    <div {...props}>{children}</div>
  ),
  AlertDialogHeader: ({ children }: any) => <div>{children}</div>,
  AlertDialogTitle: ({ children }: any) => <div>{children}</div>,
  AlertDialogDescription: ({ children, asChild, ...props }: any) =>
    asChild ? (
      <div data-testid="alert-dialog-description" {...props}>
        {children}
      </div>
    ) : (
      <div data-testid="alert-dialog-description" {...props}>
        {children}
      </div>
    ),
  AlertDialogFooter: ({ children }: any) => <div>{children}</div>,
  AlertDialogCancel: ({ children, disabled, ...props }: any) => (
    <button disabled={disabled} {...props}>
      {children}
    </button>
  ),
  AlertDialogAction: ({ children, disabled, onClick, ...props }: any) => (
    <button disabled={disabled} onClick={onClick} {...props}>
      {children}
    </button>
  ),
}));

vi.mock('../../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    tCommon: (key: string) => key,
    tSettings: (key: string) => key,
  }),
}));

vi.mock('../../../../../src/renderer/src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

vi.mock(
  '../../../../../src/renderer/src/components/settings/privacy/IntegrationConsentDialog',
  () => ({
    default: ({ open, onAllow, onCancel, isGranting, error }: any) =>
      open ? (
        <div data-testid="integration-consent-dialog">
          <button
            data-testid="integration-consent-allow"
            onClick={onAllow}
            disabled={isGranting}
          >
            Allow
          </button>
          <button data-testid="integration-consent-cancel" onClick={onCancel}>
            Cancel
          </button>
          {error && (
            <p data-testid="integration-consent-dialog-error">{error}</p>
          )}
        </div>
      ) : null,
  })
);

const grantConsent = vi.fn();
const revokeConsent = vi.fn();
const mockUseConsent = vi.fn();

vi.mock('../../../../../src/renderer/src/hooks/useConsent', () => ({
  useConsent: () => mockUseConsent(),
}));

const declineConsent = vi.fn();
vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  privacyClient: {
    declineConsent: (...args: unknown[]) => declineConsent(...args),
  },
}));

const onDisconnect = vi.fn();

function consentFixture(overrides: Record<string, unknown> = {}) {
  return {
    integrationType: 'gmail',
    granted: false,
    scopes: [],
    grantedAt: null,
    revokedAt: null,
    source: 'user_granted',
    ...overrides,
  };
}

function fullHookReturn(consents: unknown[]) {
  return {
    consents,
    isLoading: false,
    error: null,
    grantConsent,
    revokeConsent,
    hasConsent: vi.fn(),
    refresh: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetPendingConsentGrants();
  grantConsent.mockResolvedValue(undefined);
  revokeConsent.mockResolvedValue(undefined);
  declineConsent.mockResolvedValue({ success: true });
  mockUseConsent.mockReturnValue(fullHookReturn([]));
  (globalThis as any).kg = {
    invoke: vi.fn().mockResolvedValue({ success: true }),
  };
});

describe('IntegrationConsentRow', () => {
  it('renders Revoke when consent is granted', () => {
    mockUseConsent.mockReturnValue(
      fullHookReturn([
        consentFixture({
          granted: true,
          grantedAt: '2025-01-01T00:00:00Z',
        }),
      ])
    );
    render(<IntegrationConsentRow integrationType="gmail" />);

    expect(
      screen.getByTestId('integration-consent-revoke')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('integration-consent-review-and-allow')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('integration-consent-badge')).toHaveTextContent(
      'integrationConsent.stateGranted'
    );
  });

  it('renders Review and allow for a revoked fixture and never consentGranted', () => {
    mockUseConsent.mockReturnValue(
      fullHookReturn([
        consentFixture({
          granted: false,
          grantedAt: '2025-01-01T00:00:00Z',
          revokedAt: '2026-01-01T00:00:00Z',
        }),
      ])
    );
    render(<IntegrationConsentRow integrationType="gmail" />);

    expect(
      screen.getByTestId('integration-consent-review-and-allow')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('integration-consent-revoke')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('integration-consent-badge')).toHaveTextContent(
      'integrationConsent.stateRevoked'
    );
    expect(
      screen.getByTestId('integration-consent-status').textContent
    ).not.toContain('consentGranted');
  });

  it('renders Review and allow when consent is absent', () => {
    mockUseConsent.mockReturnValue(fullHookReturn([]));
    render(<IntegrationConsentRow integrationType="gmail" />);

    expect(
      screen.getByTestId('integration-consent-review-and-allow')
    ).toBeInTheDocument();
    expect(screen.getByTestId('integration-consent-status')).toHaveTextContent(
      'integrationConsent.notGranted'
    );
  });

  it('exposes consent state via textContent, not colour alone', () => {
    mockUseConsent.mockReturnValue(
      fullHookReturn([
        consentFixture({
          granted: true,
          grantedAt: '2025-01-01T00:00:00Z',
        }),
      ])
    );
    const { container } = render(
      <IntegrationConsentRow integrationType="gmail" />
    );
    expect(container.textContent).toContain('integrationConsent.stateGranted');
  });

  it('inconsistent granted+revokedAt surfaces as revoked (interlock parity)', () => {
    mockUseConsent.mockReturnValue(
      fullHookReturn([
        consentFixture({
          granted: true,
          grantedAt: '2025-01-01T00:00:00Z',
          revokedAt: '2026-01-01T00:00:00Z',
        }),
      ])
    );
    render(<IntegrationConsentRow integrationType="gmail" />);
    expect(screen.getByTestId('integration-consent-badge')).toHaveTextContent(
      'integrationConsent.stateRevoked'
    );
    expect(
      screen.getByTestId('integration-consent-review-and-allow')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('integration-consent-revoke')
    ).not.toBeInTheDocument();
  });

  // Epic 62 retro item 23 — the main process lists an integration it cannot
  // read flagged `unreadable`. That row reads "could not verify" (never "Not
  // granted", which would read as a user decision) and offers BOTH actions,
  // because either write rewrites the row; a healthy sibling is untouched.
  it('renders an unreadable row as unavailable with both Revoke and Review-and-allow, leaving a healthy sibling row unchanged', () => {
    mockUseConsent.mockReturnValue(
      fullHookReturn([
        consentFixture({ unreadable: true }),
        consentFixture({
          integrationType: 'mac_contacts',
          granted: true,
          grantedAt: '2025-01-01T00:00:00Z',
        }),
      ])
    );
    render(
      <>
        <IntegrationConsentRow integrationType="gmail" />
        <IntegrationConsentRow integrationType="mac_contacts" />
      </>
    );
    const [gmailRow, macRow] = screen.getAllByTestId('integration-consent-row');

    const gmail = within(gmailRow);
    expect(gmail.getByTestId('integration-consent-badge')).toHaveTextContent(
      'integrationConsent.stateUnavailable'
    );
    // Not ShieldOff: that is what Revoked and Not granted show (FR25).
    expect(gmail.getByTestId('shield-alert')).toBeInTheDocument();
    expect(gmail.queryByTestId('shield-off')).not.toBeInTheDocument();
    expect(gmail.getByTestId('integration-consent-status')).toHaveTextContent(
      'integrationConsent.unavailable'
    );
    expect(gmail.getByTestId('integration-consent-revoke')).toBeEnabled();
    expect(
      gmail.getByTestId('integration-consent-review-and-allow')
    ).toBeEnabled();
    expect(gmailRow.textContent).not.toContain('integrationConsent.notGranted');

    const mac = within(macRow);
    expect(mac.getByTestId('integration-consent-badge')).toHaveTextContent(
      'integrationConsent.stateGranted'
    );
    expect(mac.getByTestId('integration-consent-revoke')).toBeInTheDocument();
    expect(
      mac.queryByTestId('integration-consent-review-and-allow')
    ).not.toBeInTheDocument();
  });

  it.each(['true', 1, null])(
    'renders a present row whose granted is %j as unavailable, never Not granted',
    (granted) => {
      mockUseConsent.mockReturnValue(
        fullHookReturn([consentFixture({ granted })])
      );
      render(<IntegrationConsentRow integrationType="gmail" />);

      expect(screen.getByTestId('integration-consent-badge')).toHaveTextContent(
        'integrationConsent.stateUnavailable'
      );
      expect(
        screen.getByTestId('integration-consent-revoke')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('integration-consent-review-and-allow')
      ).toBeInTheDocument();
    }
  );

  // The heal itself (a readable record afterwards) is pinned against real
  // SQLite by tests/integration/privacy/consent-unreadable-repair.test.ts.
  it('calls revokeConsent from Revoke and grantConsent from Review-and-allow on an unreadable row', async () => {
    mockUseConsent.mockReturnValue(
      fullHookReturn([consentFixture({ unreadable: true })])
    );
    render(<IntegrationConsentRow integrationType="gmail" />);

    fireEvent.click(screen.getByTestId('integration-consent-revoke'));
    fireEvent.click(screen.getByTestId('integration-consent-revoke-confirm'));
    await waitFor(() => {
      expect(revokeConsent).toHaveBeenCalledWith('gmail');
    });

    fireEvent.click(screen.getByTestId('integration-consent-review-and-allow'));
    fireEvent.click(screen.getByTestId('integration-consent-allow'));
    await waitFor(() => {
      expect(grantConsent).toHaveBeenCalledWith('gmail');
    });
  });

  it('ships the unavailable copy in en and fr', () => {
    for (const locale of ['en', 'fr']) {
      const copy = JSON.parse(
        readFileSync(
          join(process.cwd(), `src/renderer/src/i18n/locales/${locale}.json`),
          'utf8'
        )
      ).settings.integrationConsent;
      expect(copy.stateUnavailable).toEqual(expect.any(String));
      expect(copy.unavailable).toEqual(expect.any(String));
    }
  });

  it('cancel review records decline and does not grant', async () => {
    mockUseConsent.mockReturnValue(fullHookReturn([consentFixture()]));
    render(<IntegrationConsentRow integrationType="gmail" />);
    fireEvent.click(screen.getByTestId('integration-consent-review-and-allow'));
    fireEvent.click(screen.getByTestId('integration-consent-cancel'));
    await waitFor(() => {
      expect(declineConsent).toHaveBeenCalledWith({
        integrationType: 'gmail',
      });
    });
    expect(grantConsent).not.toHaveBeenCalled();
  });

  it('revoke confirm calls revokeConsent and never onDisconnect or disconnect IPC', async () => {
    mockUseConsent.mockReturnValue(
      fullHookReturn([
        consentFixture({
          granted: true,
          grantedAt: '2025-01-01T00:00:00Z',
        }),
      ])
    );
    render(<IntegrationConsentRow integrationType="gmail" />);

    fireEvent.click(screen.getByTestId('integration-consent-revoke'));
    fireEvent.click(screen.getByTestId('integration-consent-revoke-confirm'));

    await waitFor(() => {
      expect(revokeConsent).toHaveBeenCalledWith('gmail');
    });
    expect(onDisconnect).not.toHaveBeenCalled();
    const invoke = (globalThis as any).kg.invoke as ReturnType<typeof vi.fn>;
    expect(invoke).not.toHaveBeenCalledWith(
      'gmail:disconnect',
      expect.anything()
    );
    expect(invoke).not.toHaveBeenCalledWith(
      'datasource:gmail:disconnect',
      expect.anything()
    );
  });

  it('Review-and-allow → Allow grants only and leaves pending marker unset', async () => {
    mockUseConsent.mockReturnValue(fullHookReturn([]));
    render(<IntegrationConsentRow integrationType="gmail" />);

    fireEvent.click(screen.getByTestId('integration-consent-review-and-allow'));
    fireEvent.click(screen.getByTestId('integration-consent-allow'));

    await waitFor(() => {
      expect(grantConsent).toHaveBeenCalledWith('gmail');
    });

    const invoke = (globalThis as any).kg.invoke as ReturnType<typeof vi.fn>;
    expect(invoke).not.toHaveBeenCalledWith(
      'gmail:startOAuth',
      expect.anything()
    );
    expect(invoke).not.toHaveBeenCalledWith(
      'macContacts:requestPermission',
      expect.anything()
    );
    expect(consumePendingConsentGrant('gmail')).toBe(false);
    // Prove the helper still works if something had marked it.
    markPendingConsentGrant('gmail', 'test-oauth-state');
    expect(consumePendingConsentGrant('gmail')).toBe(true);
  });

  it('disables both controls while a write is in flight', async () => {
    let resolveRevoke!: () => void;
    revokeConsent.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveRevoke = resolve;
        })
    );
    mockUseConsent.mockReturnValue(
      fullHookReturn([
        consentFixture({
          granted: true,
          grantedAt: '2025-01-01T00:00:00Z',
        }),
      ])
    );
    render(<IntegrationConsentRow integrationType="gmail" />);

    fireEvent.click(screen.getByTestId('integration-consent-revoke'));
    fireEvent.click(screen.getByTestId('integration-consent-revoke-confirm'));

    await waitFor(() => {
      expect(screen.getByTestId('integration-consent-revoke')).toBeDisabled();
    });
    expect(
      screen.getByTestId('integration-consent-revoke-confirm')
    ).toBeDisabled();

    resolveRevoke();
    await waitFor(() => {
      expect(revokeConsent).toHaveBeenCalled();
    });
  });

  it('AC4: revoke body keys render and retain/stop-refresh en.json values avoid forbidden verbs', () => {
    mockUseConsent.mockReturnValue(
      fullHookReturn([
        consentFixture({
          granted: true,
          grantedAt: '2025-01-01T00:00:00Z',
        }),
      ])
    );
    render(<IntegrationConsentRow integrationType="gmail" />);
    fireEvent.click(screen.getByTestId('integration-consent-revoke'));

    expect(
      screen.getByTestId('integration-consent-revoke-retain')
    ).toHaveTextContent('integrationConsent.revokeConfirmRetain');
    expect(
      screen.getByTestId('integration-consent-revoke-stop-refresh')
    ).toHaveTextContent('integrationConsent.revokeConfirmStopRefresh');
    expect(
      screen.getByTestId('integration-consent-revoke-export-or-delete')
    ).toHaveTextContent('integrationConsent.revokeConfirmExportOrDeleteGmail');

    const en = JSON.parse(
      readFileSync(
        join(process.cwd(), 'src/renderer/src/i18n/locales/en.json'),
        'utf8'
      )
    );
    const copy = en.settings.integrationConsent;
    const forbidden = ['remove', 'delete', 'clear', 'erase', 'wipe'];
    for (const key of [
      'revokeConfirmRetain',
      'revokeConfirmStopRefresh',
    ] as const) {
      const value: string = copy[key].toLowerCase();
      for (const verb of forbidden) {
        expect(value).not.toMatch(new RegExp(`\\b${verb}\\w*`));
      }
    }
    expect(copy.revokeConfirmAction.toLowerCase()).toContain('revoke');
    expect(copy.revokeConfirmExportOrDeleteMac).toContain(
      'Delete Imported Contacts'
    );
    expect(copy.revokeConfirmExportOrDeleteGmail.toLowerCase()).toContain(
      'export'
    );
  });
});
