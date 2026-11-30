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

type LocaleCatalog = Record<string, unknown>;

function loadLocale(locale: 'en' | 'fr'): LocaleCatalog {
  return JSON.parse(
    readFileSync(
      join(process.cwd(), `src/renderer/src/i18n/locales/${locale}.json`),
      'utf8'
    )
  );
}

// Null (the default, reset in beforeEach) keeps the identity mock: every
// translator returns the key it was given. A test that sets a real catalog
// gets the stored string instead, namespaced as useTranslation does it:
// tSettings(k) reads `settings.<k>`, tCommon(k) reads `common.<k>`. Params
// are NOT interpolated (`{{date}}` stays raw), and a miss returns the bare
// key rather than i18next's fallback.
let mockLocale: LocaleCatalog | null = null;

function translateFrom(prefix: string | null, key: string): string {
  if (!mockLocale) return key;
  const path = prefix ? `${prefix}.${key}` : key;
  let node: unknown = mockLocale;
  for (const segment of path.split('.')) {
    if (typeof node !== 'object' || node === null) return key;
    node = (node as LocaleCatalog)[segment];
  }
  return typeof node === 'string' ? node : key;
}

vi.mock('../../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    t: (key: string) => translateFrom(null, key),
    tCommon: (key: string) => translateFrom('common', key),
    tSettings: (key: string) => translateFrom('settings', key),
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
    loadError: null,
    grantConsent,
    revokeConsent,
    hasConsent: vi.fn(),
    refresh: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockLocale = null;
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
  // DW-225 — a failed load of the whole list is not "Not granted": the row
  // reads "could not verify" and keeps Revoke reachable.
  it('renders every row unavailable with Revoke and Review-and-allow when the list load fails', () => {
    mockUseConsent.mockReturnValue({
      ...fullHookReturn([]),
      error: 'CONSENT_LOAD_FAILED',
      loadError: 'CONSENT_LOAD_FAILED',
    });
    render(<IntegrationConsentRow integrationType="gmail" />);

    expect(screen.getByTestId('integration-consent-badge')).toHaveTextContent(
      'integrationConsent.stateUnavailable'
    );
    expect(screen.getByTestId('integration-consent-status')).toHaveTextContent(
      'integrationConsent.unavailable'
    );
    expect(screen.getByTestId('integration-consent-revoke')).toBeEnabled();
    expect(
      screen.getByTestId('integration-consent-review-and-allow')
    ).toBeEnabled();
    expect(
      screen.getByTestId('integration-consent-status').textContent
    ).not.toContain('integrationConsent.notGranted');
    // The raw load error is not repeated under the "could not verify" copy.
    expect(screen.queryByTestId('integration-consent-error')).toBeNull();
    expect(document.body.textContent).not.toContain('CONSENT_LOAD_FAILED');
  });

  it.each([
    ['absent', [], 'integrationConsent.stateNotGranted'],
    [
      'granted',
      [consentFixture({ granted: true, grantedAt: '2025-01-01T00:00:00Z' })],
      'integrationConsent.stateGranted',
    ],
  ])(
    'a failed write keeps a %s row in its real state and never shows the raw hook error',
    (_label, consents, badgeKey) => {
      mockUseConsent.mockReturnValue({
        ...fullHookReturn(consents),
        error: 'Failed to grant consent',
        loadError: null,
      });
      render(<IntegrationConsentRow integrationType="gmail" />);

      expect(screen.getByTestId('integration-consent-badge')).toHaveTextContent(
        badgeKey
      );
      expect(screen.queryByTestId('integration-consent-error')).toBeNull();
      expect(document.body.textContent).not.toContain(
        'Failed to grant consent'
      );
    }
  );

  it('shows the translated row error, not the raw hook text, after a failed revoke', async () => {
    revokeConsent.mockRejectedValue(new Error('SQLITE_BUSY: database locked'));
    mockUseConsent.mockReturnValue({
      ...fullHookReturn([
        consentFixture({ granted: true, grantedAt: '2025-01-01T00:00:00Z' }),
      ]),
      error: 'SQLITE_BUSY: database locked',
    });
    render(<IntegrationConsentRow integrationType="gmail" />);

    fireEvent.click(screen.getByTestId('integration-consent-revoke'));
    fireEvent.click(screen.getByTestId('integration-consent-revoke-confirm'));

    await waitFor(() => {
      expect(screen.getByTestId('integration-consent-error')).toHaveTextContent(
        'integrationConsent.error'
      );
    });
    expect(document.body.textContent).not.toContain('SQLITE_BUSY');
  });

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
    for (const locale of ['en', 'fr'] as const) {
      const copy = (loadLocale(locale) as any).settings.integrationConsent;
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

  // DW-312 — onConsentGranted fires only after a grant succeeds.
  it('calls onConsentGranted after a successful grant', async () => {
    const onConsentGranted = vi.fn();
    const onConsentChange = vi.fn();
    render(
      <IntegrationConsentRow
        integrationType="gmail"
        onConsentChange={onConsentChange}
        onConsentGranted={onConsentGranted}
      />
    );

    fireEvent.click(screen.getByTestId('integration-consent-review-and-allow'));
    fireEvent.click(screen.getByTestId('integration-consent-allow'));

    await waitFor(() => {
      expect(onConsentGranted).toHaveBeenCalledTimes(1);
    });
    expect(onConsentChange).toHaveBeenCalledTimes(1);
  });

  it('does not call onConsentGranted when the grant fails', async () => {
    grantConsent.mockRejectedValue(new Error('write refused'));
    const onConsentGranted = vi.fn();
    render(
      <IntegrationConsentRow
        integrationType="gmail"
        onConsentGranted={onConsentGranted}
      />
    );

    fireEvent.click(screen.getByTestId('integration-consent-review-and-allow'));
    fireEvent.click(screen.getByTestId('integration-consent-allow'));

    await waitFor(() => {
      expect(grantConsent).toHaveBeenCalledWith('gmail');
    });
    await waitFor(() => {
      expect(
        screen.getByTestId('integration-consent-dialog-error')
      ).toBeInTheDocument();
    });
    expect(onConsentGranted).not.toHaveBeenCalled();
  });

  it('does not call onConsentGranted after a revoke', async () => {
    mockUseConsent.mockReturnValue(
      fullHookReturn([
        consentFixture({ granted: true, grantedAt: '2025-01-01T00:00:00Z' }),
      ])
    );
    const onConsentGranted = vi.fn();
    const onConsentChange = vi.fn();
    render(
      <IntegrationConsentRow
        integrationType="gmail"
        onConsentChange={onConsentChange}
        onConsentGranted={onConsentGranted}
      />
    );

    fireEvent.click(screen.getByTestId('integration-consent-revoke'));
    fireEvent.click(screen.getByTestId('integration-consent-revoke-confirm'));

    await waitFor(() => {
      expect(onConsentChange).toHaveBeenCalledTimes(1);
    });
    expect(onConsentGranted).not.toHaveBeenCalled();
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

    const copy = (loadLocale('en') as any).settings.integrationConsent;
    // Stems, so inflections (deletion, removal, erasure, wiping) match too.
    const forbidden = ['remov', 'delet', 'clear', 'eras', 'wip'];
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
    // DW-172 / DW-272: the export path only exports. In both clauses,
    // nothing up to and including that path may carry a delete-family verb,
    // so "export or delete … from Contacts → Export" cannot come back.
    // DW-274: the path is the real one (Contacts → Actions → Export Contacts).
    const exportPath = 'Contacts → Actions → Export Contacts';
    for (const key of [
      'revokeConfirmExportOrDeleteGmail',
      'revokeConfirmExportOrDeleteMac',
    ] as const) {
      const clause: string = copy[key];
      expect(clause).toContain(exportPath);
      const exportClause = clause
        .slice(0, clause.indexOf(exportPath) + exportPath.length)
        .toLowerCase();
      expect(exportClause).toContain('export');
      for (const verb of forbidden) {
        expect(exportClause).not.toMatch(new RegExp(`\\b${verb}\\w*`));
      }
    }
    // DW-273: the bulk delete is not in the revoke confirmation itself.
    expect(copy.revokeConfirmExportOrDeleteMac).not.toContain('this dialog');

    // The same guards in French.
    const fr = (loadLocale('fr') as any).settings.integrationConsent;
    const frExportPath = 'Contacts → Actions → Exporter des Contacts';
    const frForbidden = ['supprim', 'effac', 'retir'];
    for (const key of [
      'revokeConfirmExportOrDeleteGmail',
      'revokeConfirmExportOrDeleteMac',
    ] as const) {
      const clause: string = fr[key];
      expect(clause).toContain(frExportPath);
      const exportClause = clause
        .slice(0, clause.indexOf(frExportPath) + frExportPath.length)
        .toLowerCase();
      expect(exportClause).toContain('export');
      for (const verb of frForbidden) {
        expect(exportClause).not.toMatch(new RegExp(`\\b${verb}\\w*`));
      }
    }
    expect(fr.revokeConfirmExportOrDeleteMac).not.toContain(
      'cette boîte de dialogue'
    );
  });
});

// DW-172 / DW-272..274 — FR37 honesty: the revoke clauses name only what
// exists (export from Contacts → Actions → Export Contacts, per-contact removal
// on the Contacts page, and for Mac Contacts the bulk delete in the
// Integration Details window behind the confirmation).
// Rendered through the real catalogs so the surface is pinned, not the key.
describe('IntegrationConsentRow revoke copy (real catalogs)', () => {
  function grantedRow(integrationType: 'gmail' | 'outlook' | 'mac_contacts') {
    mockUseConsent.mockReturnValue(
      fullHookReturn([
        consentFixture({
          integrationType,
          granted: true,
          grantedAt: '2025-01-01T00:00:00Z',
        }),
      ])
    );
    render(<IntegrationConsentRow integrationType={integrationType} />);
    fireEvent.click(screen.getByTestId('integration-consent-revoke'));
    return screen.getByTestId('integration-consent-revoke-export-or-delete')
      .textContent;
  }

  const enNonMacCopy =
    'You can export that data at any time from Contacts → Actions → Export Contacts, or remove individual contacts from the Contacts page.';

  // Outlook falls back to the Gmail key, so it must render the same clause.
  it.each([
    {
      integrationType: 'gmail' as const,
      locale: 'en' as const,
      expected: enNonMacCopy,
      exportOrDelete: 'export or delete',
      macBulkDelete: 'Delete Imported Contacts',
    },
    {
      integrationType: 'gmail' as const,
      locale: 'fr' as const,
      expected:
        'Vous pouvez exporter ces données à tout moment via Contacts → Actions → Exporter des Contacts, ou supprimer des contacts individuellement depuis la page Contacts.',
      exportOrDelete: 'exporter ou supprimer',
      macBulkDelete: 'Supprimer les contacts importés',
    },
    {
      integrationType: 'outlook' as const,
      locale: 'en' as const,
      expected: enNonMacCopy,
      exportOrDelete: 'export or delete',
      macBulkDelete: 'Delete Imported Contacts',
    },
  ])(
    '$integrationType ($locale) names only export and per-contact removal',
    ({ integrationType, locale, expected, exportOrDelete, macBulkDelete }) => {
      mockLocale = loadLocale(locale);
      const clause = grantedRow(integrationType);

      expect(clause).toBe(expected);
      expect(clause?.toLowerCase()).not.toContain(exportOrDelete);
      expect(clause).not.toContain(macBulkDelete);
    }
  );

  it.each([
    {
      locale: 'en' as const,
      expected:
        'You can export that data at any time from Contacts → Actions → Export Contacts, remove individual contacts from the Contacts page, or remove all of them with Delete Imported Contacts in the Integration Details window behind this confirmation.',
      macBulkDelete: 'Delete Imported Contacts',
    },
    {
      locale: 'fr' as const,
      expected:
        "Vous pouvez exporter ces données à tout moment via Contacts → Actions → Exporter des Contacts, supprimer des contacts individuellement depuis la page Contacts, ou tous les supprimer via Supprimer les contacts importés dans la fenêtre Détails de l'intégration, derrière cette confirmation.",
      macBulkDelete: 'Supprimer les contacts importés',
    },
  ])(
    'Mac Contacts ($locale) names export alone and its real bulk-delete location',
    ({ locale, expected, macBulkDelete }) => {
      mockLocale = loadLocale(locale);
      const clause = grantedRow('mac_contacts');

      expect(clause).toBe(expected);
      expect(clause).toContain(macBulkDelete);
    }
  );
});
