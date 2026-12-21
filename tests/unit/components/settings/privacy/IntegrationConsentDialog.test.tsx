// SPDX-License-Identifier: EUPL-1.2
/**
 * IntegrationConsentDialog — the disclosure a user sees before an integration
 * is connected (Story 62.2 AC2, AC3, AC4, AC6, AC10).
 *
 * Load-bearing: the consent record this dialog leads to is what 62.3/62.4
 * gate on, so the dialog must actually disclose the manifest, name the audit
 * log, keep Cancel reachable, and never present a grant failure as a
 * connection failure.
 *
 * `IntegrationDataAccess` is rendered for real (only its manifest fetch is
 * mocked) — AC11 requires the dialog to reuse it rather than grow a second
 * copy of the accessed / not-accessed markup.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import { render, screen, fireEvent } from '@testing-library/react';
import IntegrationConsentDialog from '../../../../../src/renderer/src/components/settings/privacy/IntegrationConsentDialog';

vi.mock('lucide-react', () => ({
  Loader2: (props: any) => <div data-testid="loader-icon" {...props} />,
  CheckCircle2: (props: any) => <div data-testid="icon-accessed" {...props} />,
  XCircle: (props: any) => <div data-testid="icon-not-accessed" {...props} />,
  ChevronDown: (props: any) => <div {...props} />,
  ChevronUp: (props: any) => <div {...props} />,
  ArrowRight: (props: any) => <div data-testid="icon-one-way" {...props} />,
  RefreshCw: (props: any) => <div data-testid="icon-two-way" {...props} />,
}));

// Every rendered `disabled` value of Allow, so a test can prove Allow was
// never enabled — not even for one frame before an effect corrected it.
const { allowRenders } = vi.hoisted(() => ({ allowRenders: [] as boolean[] }));

vi.mock('../../../../../src/renderer/src/ui', () => ({
  Skeleton: (props: any) => <div data-testid="skeleton" {...props} />,
  Input: (props: any) => <input {...props} />,
  Label: ({ children, ...props }: any) => <label {...props}>{children}</label>,
  Alert: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  AlertDescription: ({ children }: any) => <div>{children}</div>,
  Button: ({ children, onClick, disabled, ...props }: any) => {
    if (props['data-testid'] === 'integration-consent-allow') {
      allowRenders.push(Boolean(disabled));
    }
    return (
      <button onClick={onClick} disabled={disabled} {...props}>
        {children}
      </button>
    );
  },
  // The dismiss button stands in for Escape / overlay click so the
  // onOpenChange path is exercised without Radix.
  Dialog: ({ open, onOpenChange, children }: any) =>
    open ? (
      <div data-testid="dialog-root">
        <button
          data-testid="dialog-dismiss"
          onClick={() => onOpenChange?.(false)}
        >
          dismiss
        </button>
        {children}
      </div>
    ) : null,
  DialogContent: ({ children, ...props }: any) => (
    <div {...props}>{children}</div>
  ),
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <div>{children}</div>,
  DialogDescription: ({ children }: any) => (
    <div data-testid="dialog-description">{children}</div>
  ),
  DialogFooter: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('../../../../../src/renderer/src/ui/shadcn/collapsible', () => ({
  Collapsible: ({ children }: any) => <div>{children}</div>,
  CollapsibleTrigger: ({ children }: any) => <div>{children}</div>,
  CollapsibleContent: () => null,
}));

// Interpolate params so the audit-log path assertion sees real substitution
// rather than a bare key.
const translate = (key: string, params?: Record<string, unknown>) =>
  params?.path ? `${key}|${String(params.path)}` : key;

vi.mock('../../../../../src/renderer/src/hooks/app/useTranslation', () => ({
  useTranslation: () => ({ t: translate, tSettings: translate }),
  default: () => ({ t: translate, tSettings: translate }),
}));

vi.mock('../../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    t: translate,
    tCommon: translate,
    tSettings: translate,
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

const manifest = {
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

const onAllow = vi.fn();
const onCancel = vi.fn();

function renderDialog(overrides: Record<string, unknown> = {}) {
  return render(
    <IntegrationConsentDialog
      open
      integrationType="gmail"
      isGranting={false}
      error={null}
      onAllow={onAllow}
      onCancel={onCancel}
      {...overrides}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUseIntegrationManifest.mockReturnValue({
    manifest,
    isLoading: false,
    error: null,
  });
});

describe('IntegrationConsentDialog', () => {
  it('renders nothing while closed', () => {
    renderDialog({ open: false });

    expect(screen.queryByTestId('integration-consent-dialog')).toBeNull();
  });

  it('AC2: discloses accessed and not-accessed data from the manifest', () => {
    renderDialog();

    expect(mockUseIntegrationManifest).toHaveBeenCalledWith('gmail');
    expect(screen.getByText('manifest.whatWeAccess')).toBeInTheDocument();
    expect(screen.getByText('manifest.whatWeDontAccess')).toBeInTheDocument();
    expect(
      screen.getByText('manifest.gmail.accessed.emailHeaders')
    ).toBeInTheDocument();
    expect(
      screen.getByText('manifest.gmail.notAccessed.emailBody')
    ).toBeInTheDocument();
  });

  it('AC2: renders the mac_contacts manifest when that is the pending integration', () => {
    renderDialog({ integrationType: 'mac_contacts' });

    expect(mockUseIntegrationManifest).toHaveBeenCalledWith('mac_contacts');
  });

  it('AC3: shows all three "You can" statements', () => {
    renderDialog();

    expect(
      screen.getByTestId('integration-consent-you-can')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('integration-consent-you-can-revoke')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('integration-consent-you-can-auditLog')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('integration-consent-you-can-export')
    ).toBeInTheDocument();
  });

  it('keeps deletion copy only for mac_contacts', () => {
    renderDialog({ integrationType: 'mac_contacts' });

    expect(
      screen.getByTestId('integration-consent-you-can-exportOrDelete')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('integration-consent-you-can-export')
    ).toBeNull();
  });

  it('offers Outlook export only — it has no delete path until Story 54.2', () => {
    renderDialog({ integrationType: 'outlook' });

    expect(mockUseIntegrationManifest).toHaveBeenCalledWith('outlook');
    expect(
      screen.getByTestId('integration-consent-you-can-export')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('integration-consent-you-can-exportOrDelete')
    ).not.toBeInTheDocument();
  });

  it('AC4: names the audit log path in the "You can" copy', () => {
    renderDialog();

    expect(
      screen.getByTestId('integration-consent-you-can-auditLog')
    ).toHaveTextContent(
      'consentDialog.youCanViewAuditLog|consentDialog.auditLogPath'
    );
  });

  it('AC10: has a DialogDescription and a Cancel affordance', () => {
    renderDialog();

    expect(screen.getByTestId('dialog-description')).toHaveTextContent(
      'consentDialog.description'
    );
    expect(
      screen.getByTestId('integration-consent-cancel')
    ).toBeInTheDocument();
  });

  it('AC5: Allow delegates the grant to the gate', () => {
    renderDialog();

    fireEvent.click(screen.getByTestId('integration-consent-allow'));

    expect(onAllow).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('AC7: Cancel reports the decline to the gate', () => {
    renderDialog();

    fireEvent.click(screen.getByTestId('integration-consent-cancel'));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onAllow).not.toHaveBeenCalled();
  });

  it('AC6: renders a consent-specific error and stays open, with Cancel usable', () => {
    renderDialog({ error: 'consentDialog.grantFailed' });

    const error = screen.getByTestId('integration-consent-error');
    expect(error).toHaveTextContent('consentDialog.grantFailed');
    expect(error).toHaveAttribute('role', 'alert');
    expect(
      screen.getByTestId('integration-consent-dialog')
    ).toBeInTheDocument();

    const cancel = screen.getByTestId('integration-consent-cancel');
    expect(cancel).not.toBeDisabled();
    fireEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('locks both decisions while the grant is in flight', () => {
    renderDialog({ isGranting: true });

    const allow = screen.getByTestId('integration-consent-allow');
    expect(allow).toBeDisabled();
    expect(allow).toHaveTextContent('consentDialog.granting');
    expect(screen.getByTestId('loader-icon')).toBeInTheDocument();
    expect(screen.getByTestId('integration-consent-cancel')).toBeDisabled();
    fireEvent.click(screen.getByTestId('dialog-dismiss'));
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('disables Allow until the manifest has loaded successfully', () => {
    mockUseIntegrationManifest.mockReturnValue({
      manifest: null,
      isLoading: true,
      error: null,
    });
    renderDialog();

    expect(screen.getByTestId('integration-consent-allow')).toBeDisabled();
    fireEvent.click(screen.getByTestId('integration-consent-allow'));
    expect(onAllow).not.toHaveBeenCalled();
  });

  it("on reopen, keeps Allow disabled until this open's manifest is ready", () => {
    // A row's dialog stays mounted and only toggles `open`.
    const { rerender } = renderDialog();
    expect(screen.getByTestId('integration-consent-allow')).not.toBeDisabled();
    const props = {
      integrationType: 'gmail',
      isGranting: false,
      error: null,
      onAllow,
      onCancel,
    };
    rerender(<IntegrationConsentDialog open={false} {...props} />);

    mockUseIntegrationManifest.mockReturnValue({
      manifest: null,
      isLoading: true,
      error: null,
    });
    allowRenders.length = 0;
    rerender(<IntegrationConsentDialog open {...props} />);

    // Never enabled from the previous open's readiness, not even one frame.
    expect(allowRenders.length).toBeGreaterThan(0);
    expect(allowRenders.every((disabled) => disabled)).toBe(true);
    fireEvent.click(screen.getByTestId('integration-consent-allow'));
    expect(onAllow).not.toHaveBeenCalled();

    mockUseIntegrationManifest.mockReturnValue({
      manifest,
      isLoading: false,
      error: null,
    });
    rerender(<IntegrationConsentDialog open {...props} />);
    expect(screen.getByTestId('integration-consent-allow')).not.toBeDisabled();
  });

  it('keeps Allow disabled when the manifest failed to load', () => {
    mockUseIntegrationManifest.mockReturnValue({
      manifest: null,
      isLoading: false,
      error: 'Failed to load integration manifest',
    });
    renderDialog();

    expect(
      screen.getByTestId('integration-consent-data-access-error')
    ).toBeInTheDocument();
    expect(screen.getByTestId('integration-consent-allow')).toBeDisabled();
  });

  describe('connect-time setup (the Outlook application ID)', () => {
    const CLIENT_ID = '11111111-2222-3333-4444-555555555555';
    const setupProps = {
      integrationType: 'outlook',
      setup: {
        kind: 'outlookAppRegistration',
        initialValues: { clientId: '', tenant: '' },
      },
    };

    it('shows no application fields when no setup is needed', () => {
      renderDialog();

      expect(screen.queryByTestId('outlook-app-registration')).toBeNull();
      fireEvent.click(screen.getByTestId('integration-consent-allow'));
      expect(onAllow).toHaveBeenCalledWith(undefined);
    });

    it('keeps Allow disabled until the application ID is a GUID', () => {
      renderDialog(setupProps);

      const allow = screen.getByTestId('integration-consent-allow');
      const clientId = screen.getByTestId('outlook-app-registration-client-id');
      expect(allow).toBeDisabled();

      fireEvent.change(clientId, { target: { value: 'not-a-guid' } });
      expect(allow).toBeDisabled();
      expect(
        screen.getByTestId('outlook-app-registration-client-id-invalid')
      ).toHaveTextContent('consentDialog.outlookSetup.clientIdInvalid');
      expect(clientId).toHaveAttribute('aria-invalid', 'true');

      fireEvent.change(clientId, { target: { value: CLIENT_ID } });
      expect(allow).not.toBeDisabled();
      expect(
        screen.queryByTestId('outlook-app-registration-client-id-invalid')
      ).toBeNull();
    });

    it('starts from the previously entered registration, ready to allow or correct', () => {
      renderDialog({
        integrationType: 'outlook',
        setup: {
          kind: 'outlookAppRegistration',
          initialValues: { clientId: CLIENT_ID, tenant: 'organizations' },
        },
      });

      expect(
        screen.getByTestId('outlook-app-registration-client-id')
      ).toHaveValue(CLIENT_ID);
      expect(screen.getByTestId('outlook-app-registration-tenant')).toHaveValue(
        'organizations'
      );
      expect(
        screen.getByTestId('integration-consent-allow')
      ).not.toBeDisabled();
    });

    it('hands the entered application ID and tenant to onAllow', () => {
      renderDialog(setupProps);

      fireEvent.change(
        screen.getByTestId('outlook-app-registration-client-id'),
        { target: { value: CLIENT_ID } }
      );
      fireEvent.change(screen.getByTestId('outlook-app-registration-tenant'), {
        target: { value: 'contoso.onmicrosoft.com' },
      });
      fireEvent.click(screen.getByTestId('integration-consent-allow'));

      expect(onAllow).toHaveBeenCalledWith({
        clientId: CLIENT_ID,
        tenant: 'contoso.onmicrosoft.com',
      });
    });

    it('labels both fields and locks them while the grant is being written', () => {
      renderDialog({ ...setupProps, isGranting: true });

      expect(
        screen.getByLabelText('consentDialog.outlookSetup.clientIdLabel')
      ).toBeDisabled();
      expect(
        screen.getByLabelText('consentDialog.outlookSetup.tenantLabel')
      ).toBeDisabled();
      expect(
        screen.getByText('consentDialog.outlookSetup.tenantHelp')
      ).toBeInTheDocument();
    });
  });

  it('treats dismissing the dialog as a cancel, never as an allow', () => {
    // Escape / overlay click must reach the decline path, not silently drop
    // the decision.
    renderDialog();

    fireEvent.click(screen.getByTestId('dialog-dismiss'));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onAllow).not.toHaveBeenCalled();
  });
});
