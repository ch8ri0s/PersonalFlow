// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
/**
 * PR #966, D2 — write-back on but `mac_contacts` consent refusing: the Apple
 * panel shows a consent banner with the pending count and the consent action,
 * so deferred write-back is never silent.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AppleContactsSyncPanel } from '../../../../../src/renderer/src/components/settings/panels/AppleContactsSyncPanel';

const SEAL_KEY = 'privacy.consentBackfill.v1';

interface Scenario {
  writeBackEnabled: boolean;
  consents: unknown[];
  sealed?: boolean;
  pending?: number;
  hasConsent?: boolean;
}

function mockScenario({
  writeBackEnabled,
  consents,
  sealed = true,
  pending = 3,
  hasConsent = false,
}: Scenario): ReturnType<typeof vi.fn> {
  const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
  invoke.mockImplementation(async (channel: string, payload?: unknown) => {
    switch (channel) {
      case 'macContacts:getStatus':
        return {
          success: true,
          data: { connected: true, available: true, permission: 'authorized' },
        };
      case 'macContacts:getSyncStates':
        return { success: true, data: [] };
      case 'macContacts:getWriteBackStatus':
        return {
          success: true,
          data: {
            pending,
            processing: 0,
            completed: 0,
            failed: 0,
            total: pending,
          },
        };
      case 'macContacts:processWriteBackQueue':
        return {
          success: true,
          data: { processed: pending, succeeded: pending, failed: 0 },
        };
      case 'kg:privacy:getConsents':
        return { success: true, data: consents };
      case 'kg:privacy:hasConsent':
        return { success: true, data: hasConsent };
      case 'kg:settings:get': {
        const key = (payload as { key?: string } | undefined)?.key;
        if (key === 'macContacts.writeBackEnabled') {
          return { success: true, data: writeBackEnabled };
        }
        if (key === SEAL_KEY) return { success: true, data: sealed };
        return { success: true, data: undefined };
      }
      default:
        return { success: true, data: {} };
    }
  });
  return invoke;
}

const granted = {
  integrationType: 'mac_contacts',
  granted: true,
  scopes: [],
  grantedAt: '2026-10-01T10:00:00.000Z',
  revokedAt: null,
  source: 'user_granted',
};

const revoked = {
  ...granted,
  granted: false,
  revokedAt: '2026-10-10T10:00:00.000Z',
};

describe('AppleContactsSyncPanel — write-back consent banner (D2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (window.kg as any).duplicate = {
      findAll: vi
        .fn()
        .mockResolvedValue({ success: true, data: { total_groups: 0 } }),
    };
  });

  it('write-back on + never-granted consent on a sealed store: banner with the pending count and the action', async () => {
    mockScenario({ writeBackEnabled: true, consents: [] });

    render(<AppleContactsSyncPanel />);

    const banner = await screen.findByTestId('write-back-consent-banner');
    expect(banner.getAttribute('role')).toBe('status');
    expect(banner.textContent).toContain(
      '3 changes are waiting to be written to Apple Contacts'
    );
    expect(banner.textContent).not.toMatch(/withdrawn/i);
    expect(screen.getByTestId('write-back-consent-allow').textContent).toBe(
      'Allow access'
    );
  });

  it('uses the singular for one pending change', async () => {
    mockScenario({ writeBackEnabled: true, consents: [revoked], pending: 1 });

    render(<AppleContactsSyncPanel />);

    const banner = await screen.findByTestId('write-back-consent-banner');
    expect(banner.textContent).toContain(
      '1 change is waiting to be written to Apple Contacts'
    );
  });

  it('with nothing pending, says future changes will wait instead of "0 changes"', async () => {
    mockScenario({ writeBackEnabled: true, consents: [], pending: 0 });

    render(<AppleContactsSyncPanel />);

    const banner = await screen.findByTestId('write-back-consent-banner');
    expect(banner.textContent).toContain(
      'New changes will wait here until you allow access.'
    );
    expect(banner.textContent).not.toMatch(/\b0 changes?\b/);
  });

  it('no banner when consent is granted', async () => {
    mockScenario({ writeBackEnabled: true, consents: [granted] });

    render(<AppleContactsSyncPanel />);

    await screen.findByText('Bidirectional Sync');
    await waitFor(() => {
      expect(
        (window.kg.invoke as ReturnType<typeof vi.fn>).mock.calls.some(
          ([channel]) => channel === 'kg:privacy:getConsents'
        )
      ).toBe(true);
    });
    expect(screen.queryByTestId('write-back-consent-banner')).toBeNull();
  });

  it('no banner when write-back is off, even with consent refusing', async () => {
    mockScenario({ writeBackEnabled: false, consents: [] });

    render(<AppleContactsSyncPanel />);

    await screen.findByText('Bidirectional Sync');
    // Let the consent reads settle before asserting the absence.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByTestId('write-back-consent-banner')).toBeNull();
  });

  it('an unreadable consent store also shows the banner (fail closed)', async () => {
    const invoke = mockScenario({ writeBackEnabled: true, consents: [] });
    const base = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (channel: string, payload?: unknown) =>
      channel === 'kg:privacy:getConsents'
        ? { success: false, error: 'store unreadable' }
        : base(channel, payload)
    );

    render(<AppleContactsSyncPanel />);

    expect(await screen.findByTestId('write-back-consent-banner')).toBeTruthy();
  });

  it('the action opens the consent disclosure when consent is not recorded', async () => {
    mockScenario({ writeBackEnabled: true, consents: [], hasConsent: false });

    render(<AppleContactsSyncPanel />);
    fireEvent.click(await screen.findByTestId('write-back-consent-allow'));

    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('when consent is already recorded, the action refreshes and drains the queue', async () => {
    const invoke = mockScenario({
      writeBackEnabled: true,
      consents: [],
      hasConsent: true,
    });

    render(<AppleContactsSyncPanel />);
    fireEvent.click(await screen.findByTestId('write-back-consent-allow'));

    await waitFor(() => {
      expect(
        invoke.mock.calls.some(
          ([channel]) => channel === 'macContacts:processWriteBackQueue'
        )
      ).toBe(true);
    });
  });
});
