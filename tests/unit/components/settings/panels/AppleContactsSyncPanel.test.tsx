// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for AppleContactsSyncPanel (Story 9-1, Task 8)
 * Tests permission states, import flow, summary display, and non-macOS hiding
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AppleContactsSyncPanel } from '../../../../../src/renderer/src/components/settings/panels/AppleContactsSyncPanel';

const { mockDuplicateDirectClient } = vi.hoisted(() => ({
  mockDuplicateDirectClient: {
    findAll: vi
      .fn()
      .mockResolvedValue({ success: true, data: { total_groups: 2 } }),
  },
}));

vi.mock(
  '../../../../../src/renderer/src/ipc/clients',
  async (importOriginal) => {
    const actual = await importOriginal<Record<string, unknown>>();
    return {
      ...actual,
      duplicateDirectClient: mockDuplicateDirectClient,
    };
  }
);

// Mock the consent disclosure dialog (Story 62.2) — its own contract is
// covered by the dialog's and the gate hook's tests; here it only has to be
// observable and answerable.
vi.mock(
  '../../../../../src/renderer/src/components/settings/privacy/IntegrationConsentDialog',
  () => ({
    default: ({ open, integrationType, onAllow, onCancel }: any) =>
      open ? (
        <div
          data-testid="integration-consent-dialog"
          data-integration-type={integrationType}
        >
          <button data-testid="integration-consent-allow" onClick={onAllow}>
            Allow
          </button>
          <button data-testid="integration-consent-cancel" onClick={onCancel}>
            Cancel
          </button>
        </div>
      ) : null,
  })
);

describe('AppleContactsSyncPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDuplicateDirectClient.findAll.mockResolvedValue({
      success: true,
      data: { total_groups: 2 },
    });
  });

  function mockInvokeWith(responses: Record<string, any>) {
    const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
    invoke.mockImplementation(async (channel: string) => {
      if (channel in responses) {
        return responses[channel];
      }
      return { success: true, data: {} };
    });
  }

  describe('Loading state', () => {
    it('should show skeleton while loading status', () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockReturnValue(new Promise(() => {}));
      render(<AppleContactsSyncPanel />);

      expect(screen.queryByText('Apple Contacts')).toBeNull();
    });
  });

  describe('Non-macOS (AC6)', () => {
    it('should render nothing when not available', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: false, available: false },
        },
        'macContacts:getSyncStates': { success: true, data: [] },
      });

      const { container } = render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(container.innerHTML).toBe('');
      });
    });
  });

  describe('Permission: notDetermined (AC2)', () => {
    function mockNotDetermined(
      hasConsent: boolean,
      requestPermission: unknown = {
        success: true,
        data: { status: 'authorized' },
      }
    ): void {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: {
            connected: false,
            available: true,
            permission: 'notDetermined',
            canRequest: true,
          },
        },
        'macContacts:getSyncStates': { success: true, data: [] },
        'macContacts:requestPermission': requestPermission,
        'kg:privacy:hasConsent': { success: true, data: hasConsent },
        'kg:privacy:grantConsent': { success: true, data: null },
        'kg:privacy:declineConsent': { success: true, data: null },
      });
    }

    beforeEach(() => {
      mockNotDetermined(true);
    });

    it('should show permission request UI', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Permission Required')).toBeTruthy();
      });

      expect(screen.getByText('Grant Access')).toBeTruthy();
    });

    it('should call requestPermission when button clicked', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Grant Access')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Grant Access'));

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'macContacts:requestPermission',
          {}
        );
      });
      expect(screen.queryByTestId('integration-consent-dialog')).toBeNull();
    });

    // DW-209: Grant Access reaches bridge.enable(), so it discloses
    // mac_contacts consent first, exactly like the Integrations card.
    // DW-204: the main-process refusal renders as translated copy, never as
    // the backend English that names the internal mac_contacts id.
    it('shows the translated consent copy when the backend refuses', async () => {
      const backendRefusal =
        'Privacy consent for mac_contacts is missing or has been withdrawn';
      mockNotDetermined(true, {
        success: false,
        error: backendRefusal,
        code: 'CONSENT_REQUIRED',
      });
      render(<AppleContactsSyncPanel />);
      await waitFor(() => {
        expect(screen.getByText('Grant Access')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Grant Access'));

      await waitFor(() => {
        expect(
          screen.getByText(
            'Access is stopped because consent for this integration is not active.'
          )
        ).toBeTruthy();
      });
      expect(screen.queryByText(backendRefusal)).toBeNull();
    });

    describe('without recorded mac_contacts consent', () => {
      beforeEach(() => {
        mockNotDetermined(false);
      });

      async function clickGrantAccess(
        onConsentGranted?: () => Promise<void>
      ): Promise<void> {
        render(<AppleContactsSyncPanel onConsentGranted={onConsentGranted} />);
        await waitFor(() => {
          expect(screen.getByText('Grant Access')).toBeTruthy();
        });
        fireEvent.click(screen.getByText('Grant Access'));
        await waitFor(() => {
          expect(
            screen.getByTestId('integration-consent-dialog')
          ).toBeInTheDocument();
        });
      }

      it('opens the consent disclosure instead of requesting permission', async () => {
        await clickGrantAccess();

        expect(
          screen.getByTestId('integration-consent-dialog')
        ).toHaveAttribute('data-integration-type', 'mac_contacts');
        expect(window.kg.invoke).not.toHaveBeenCalledWith(
          'macContacts:requestPermission',
          expect.anything()
        );
      });

      it('grants consent, then requests permission, on Allow', async () => {
        await clickGrantAccess();

        fireEvent.click(screen.getByTestId('integration-consent-allow'));

        await waitFor(() => {
          expect(window.kg.invoke).toHaveBeenCalledWith(
            'macContacts:requestPermission',
            {}
          );
        });
        const channels = (
          window.kg.invoke as ReturnType<typeof vi.fn>
        ).mock.calls.map((call) => call[0]);
        expect(channels.indexOf('kg:privacy:grantConsent')).toBeGreaterThan(-1);
        expect(channels.indexOf('kg:privacy:grantConsent')).toBeLessThan(
          channels.indexOf('macContacts:requestPermission')
        );
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'kg:privacy:grantConsent',
          expect.objectContaining({ integration_type: 'mac_contacts' })
        );
      });

      // DW-252 — the grant refreshes the Integrations cards' consent snapshot.
      it('runs onConsentGranted once after Allow', async () => {
        const onConsentGranted = vi.fn().mockResolvedValue(undefined);
        await clickGrantAccess(onConsentGranted);

        fireEvent.click(screen.getByTestId('integration-consent-allow'));

        await waitFor(() => {
          expect(window.kg.invoke).toHaveBeenCalledWith(
            'macContacts:requestPermission',
            {}
          );
        });
        expect(onConsentGranted).toHaveBeenCalledTimes(1);
      });

      it('records a decline and requests nothing on Cancel', async () => {
        await clickGrantAccess();

        fireEvent.click(screen.getByTestId('integration-consent-cancel'));

        await waitFor(() => {
          expect(window.kg.invoke).toHaveBeenCalledWith(
            'kg:privacy:declineConsent',
            { integration_type: 'mac_contacts' }
          );
        });
        expect(screen.queryByTestId('integration-consent-dialog')).toBeNull();
        expect(window.kg.invoke).not.toHaveBeenCalledWith(
          'macContacts:requestPermission',
          expect.anything()
        );
        expect(window.kg.invoke).not.toHaveBeenCalledWith(
          'kg:privacy:grantConsent',
          expect.anything()
        );
      });
    });
  });

  describe('Permission: denied (AC5)', () => {
    beforeEach(() => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: false, available: true, permission: 'denied' },
        },
        'macContacts:getSyncStates': { success: true, data: [] },
      });
    });

    it('should show denied UI with System Settings button', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Access Denied')).toBeTruthy();
      });

      expect(screen.getByText('Open System Settings')).toBeTruthy();
    });

    it('should open System Settings when button clicked', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Open System Settings')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Open System Settings'));

      // DW-1326: the dedicated channel — the renderer sends no URL, and
      // system:openExternal (http/https only) is not used.
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'macContacts:openPrivacySettings',
          {}
        );
      });
      expect(window.kg.invoke).not.toHaveBeenCalledWith(
        'system:openExternal',
        expect.anything()
      );
      expect((globalThis as any).__mockToastApi.error).not.toHaveBeenCalled();
    });

    it('tells the user when System Settings could not be opened', async () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      const base = invoke.getMockImplementation()!;
      invoke.mockImplementation(async (channel: string, ...rest: unknown[]) =>
        channel === 'macContacts:openPrivacySettings'
          ? {
              success: false,
              error: 'Could not open System Settings',
              code: 'OPEN_FAILED',
            }
          : base(channel, ...rest)
      );
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Open System Settings')).toBeTruthy();
      });
      fireEvent.click(screen.getByText('Open System Settings'));

      await waitFor(() => {
        expect((globalThis as any).__mockToastApi.error).toHaveBeenCalledWith(
          'Could not open System Settings',
          {
            description:
              'Open System Settings › Privacy & Security › Contacts and turn on PersonalFLOW.',
          }
        );
      });
    });
  });

  describe('Permission: authorized — Import flow (AC1, AC3, AC4)', () => {
    beforeEach(() => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: {
            connected: true,
            available: true,
            permission: 'authorized',
            lastSync: '2026-03-01T12:00:00Z',
          },
        },
        'macContacts:getSyncStates': { success: true, data: [] },
        'macContacts:import': {
          success: true,
          data: {
            total_processed: 42,
            created: 35,
            updated: 5,
            conflicts: 2,
            errors: 0,
            processing_time_ms: 1234,
          },
        },
      });
    });

    it('should show import button when authorized', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Import from Apple Contacts')).toBeTruthy();
      });
    });

    it('should show import summary after successful import', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Import from Apple Contacts')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Import from Apple Contacts'));

      // Confirm the import
      await waitFor(() => {
        expect(screen.getByText('Start Import')).toBeTruthy();
      });
      fireEvent.click(screen.getByText('Start Import'));

      await waitFor(
        () => {
          expect(screen.getByText('Import Complete')).toBeTruthy();
          expect(screen.getByText('35')).toBeTruthy();
          expect(screen.getByText('5')).toBeTruthy();
          expect(screen.getByText('2')).toBeTruthy();
          // Error bucket is hidden when errors === 0 (Story 9-5)
        },
        { timeout: 3000 }
      );
    });

    it('should show conflict count when conflicts > 0', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Import from Apple Contacts')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Import from Apple Contacts'));

      // Confirm the import
      await waitFor(() => {
        expect(screen.getByText('Start Import')).toBeTruthy();
      });
      fireEvent.click(screen.getByText('Start Import'));

      await waitFor(() => {
        // 2 conflicts were returned in mock data
        expect(screen.getByText('2')).toBeTruthy();
      });
    });
  });

  describe('Error handling', () => {
    it('should display error when status fetch fails', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: false,
          error: 'Bridge not available',
        },
        'macContacts:getSyncStates': { success: true, data: [] },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Bridge not available')).toBeTruthy();
      });
    });

    it('should display error when import fails', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: true, available: true, permission: 'authorized' },
        },
        'macContacts:getSyncStates': { success: true, data: [] },
        'macContacts:import': { success: false, error: 'Permission revoked' },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Import from Apple Contacts')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Import from Apple Contacts'));

      // Confirm the import
      await waitFor(() => {
        expect(screen.getByText('Start Import')).toBeTruthy();
      });
      fireEvent.click(screen.getByText('Start Import'));

      await waitFor(() => {
        expect(screen.getByText('Permission revoked')).toBeTruthy();
      });
    });

    it('should allow dismissing errors', async () => {
      mockInvokeWith({
        'macContacts:getStatus': { success: false, error: 'Some error' },
        'macContacts:getSyncStates': { success: true, data: [] },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Some error')).toBeTruthy();
      });

      fireEvent.click(screen.getByLabelText('Dismiss'));

      await waitFor(() => {
        expect(screen.queryByText('Some error')).toBeNull();
      });
    });
  });
});
