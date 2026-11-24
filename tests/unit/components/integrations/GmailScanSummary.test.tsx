// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-202 — GmailScanSummary, consent-stopped scan.
 *
 * A scan the main process stopped for consent (`errorCode` CONSENT_REQUIRED /
 * CONSENT_UNAVAILABLE) shows the Settings consent copy instead of the raw
 * backend English, plus a Manage consent CTA that reveals the Gmail
 * IntegrationConsentRow. Its Review & allow is the existing grant-only path.
 * Any other error keeps today's raw message. Try Again is always offered.
 *
 * The component is unmounted in the app (tests/e2e/settings/
 * gmail-scan-suggestions.spec.ts pins that), so it is verified here at the
 * component surface. The consent row is real; only its data hook and the
 * disclosure dialog are stubbed (same seams as IntegrationConsentRow.test).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import i18n from 'i18next';
import { GmailScanSummary } from '../../../../src/renderer/src/components/integrations/GmailScan/GmailScanSummary';
import type { GmailScanProgress } from '../../../../src/renderer/src/hooks/integrations/useGmailScan';

vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/IntegrationConsentDialog',
  () => ({
    default: ({ open, onAllow, onCancel, isGranting, integrationType }: any) =>
      open ? (
        <div
          data-testid="integration-consent-dialog"
          data-integration={integrationType}
        >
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
        </div>
      ) : null,
  })
);

const grantConsent = vi.fn();
const revokeConsent = vi.fn();
const mockUseConsent = vi.fn();

vi.mock('../../../../src/renderer/src/hooks/useConsent', () => ({
  useConsent: () => mockUseConsent(),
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

function lookup(catalog: LocaleCatalog, key: string): unknown {
  let node: unknown = catalog;
  for (const segment of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as LocaleCatalog)[segment];
  }
  return node;
}

const EN = loadLocale('en');
const FR = loadLocale('fr');

const USED_KEYS = [
  'settings.integrations.consentInactiveMessage',
  'settings.integrations.consentUnavailableMessage',
  'settings.integrations.manageConsent',
  'gmail.scan.error',
  'gmail.scan.retry',
] as const;

const enText = (key: (typeof USED_KEYS)[number]) => lookup(EN, key) as string;

const RAW = 'Consent for Gmail is missing or has been withdrawn';

function errorProgress(
  overrides: Partial<GmailScanProgress> = {}
): GmailScanProgress {
  return {
    status: 'error',
    totalEmails: 100,
    scannedEmails: 40,
    discoveredContacts: 2,
    duplicatesSkipped: 0,
    startedAt: '2026-10-16T08:00:00.000Z',
    errorMessage: RAW,
    ...overrides,
  };
}

const onScanAgain = vi.fn();
const onCreateSuggestions = vi.fn();

function renderSummary(progress: GmailScanProgress) {
  return render(
    <GmailScanSummary
      progress={progress}
      onCreateSuggestions={onCreateSuggestions}
      onScanAgain={onScanAgain}
    />
  );
}

function revokedGmailConsent() {
  return {
    consents: [
      {
        integrationType: 'gmail',
        granted: false,
        scopes: [],
        grantedAt: null,
        revokedAt: '2026-10-01T00:00:00Z',
        source: 'user_granted',
      },
    ],
    isLoading: false,
    error: null,
    grantConsent,
    revokeConsent,
    hasConsent: vi.fn(),
    refresh: vi.fn(),
  };
}

beforeEach(async () => {
  vi.clearAllMocks();
  i18n.addResourceBundle('en', 'translation', EN, true, true);
  await i18n.changeLanguage('en');
  grantConsent.mockResolvedValue(undefined);
  revokeConsent.mockResolvedValue(undefined);
  mockUseConsent.mockReturnValue(revokedGmailConsent());
});

describe('GmailScanSummary — consent-stopped scan (DW-202)', () => {
  it('every key the error branch uses exists in en.json and fr.json', () => {
    for (const key of USED_KEYS) {
      expect(typeof lookup(EN, key), `en ${key}`).toBe('string');
      expect(typeof lookup(FR, key), `fr ${key}`).toBe('string');
    }
  });

  it('CONSENT_REQUIRED: consent copy, no raw message, Manage consent + Try Again', () => {
    renderSummary(errorProgress({ errorCode: 'CONSENT_REQUIRED' }));

    expect(
      screen.getByText(enText('settings.integrations.consentInactiveMessage'))
    ).toBeInTheDocument();
    expect(screen.queryByText(RAW)).not.toBeInTheDocument();
    // DW-281 — the error box is a live region, announced to screen readers.
    expect(screen.getByRole('alert')).toHaveTextContent(
      enText('settings.integrations.consentInactiveMessage')
    );
    expect(screen.getByTestId('gmail-scan-manage-consent')).toHaveTextContent(
      enText('settings.integrations.manageConsent')
    );
    expect(
      screen.getByRole('button', { name: enText('gmail.scan.retry') })
    ).toBeInTheDocument();
  });

  it('CONSENT_UNAVAILABLE: unavailable copy and the same CTA', () => {
    renderSummary(errorProgress({ errorCode: 'CONSENT_UNAVAILABLE' }));

    expect(
      screen.getByText(
        enText('settings.integrations.consentUnavailableMessage')
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(RAW)).not.toBeInTheDocument();
    expect(screen.getByTestId('gmail-scan-manage-consent')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: enText('gmail.scan.retry') })
    ).toBeInTheDocument();
  });

  it('the consent row stays hidden until Manage consent is clicked', () => {
    renderSummary(errorProgress({ errorCode: 'CONSENT_REQUIRED' }));

    const cta = screen.getByTestId('gmail-scan-manage-consent');
    expect(cta).toHaveAttribute('aria-expanded', 'false');
    expect(cta).not.toHaveAttribute('aria-controls');
    expect(
      screen.queryByTestId('integration-consent-row')
    ).not.toBeInTheDocument();
    expect(mockUseConsent).not.toHaveBeenCalled();
  });

  it('Manage consent → Review & allow → Allow grants gmail once, no rescan', async () => {
    renderSummary(errorProgress({ errorCode: 'CONSENT_REQUIRED' }));

    const cta = screen.getByTestId('gmail-scan-manage-consent');
    fireEvent.click(cta);

    expect(cta).toHaveAttribute('aria-expanded', 'true');
    const row = screen.getByTestId('integration-consent-row');
    const regionId = cta.getAttribute('aria-controls');
    expect(regionId).toBeTruthy();
    expect(document.getElementById(regionId!)).toContainElement(row);

    fireEvent.click(screen.getByTestId('integration-consent-review-and-allow'));
    expect(screen.getByTestId('integration-consent-dialog')).toHaveAttribute(
      'data-integration',
      'gmail'
    );
    fireEvent.click(screen.getByTestId('integration-consent-allow'));

    await waitFor(() => {
      expect(
        screen.queryByTestId('integration-consent-dialog')
      ).not.toBeInTheDocument();
    });
    expect(grantConsent).toHaveBeenCalledTimes(1);
    expect(grantConsent).toHaveBeenCalledWith('gmail');
    expect(onScanAgain).not.toHaveBeenCalled();
    // Try Again stays available to rescan once consent is back.
    expect(
      screen.getByRole('button', { name: enText('gmail.scan.retry') })
    ).toBeInTheDocument();
  });

  it('a failed grant is reported by the consent row', async () => {
    grantConsent.mockRejectedValue(new Error('write failed'));
    renderSummary(errorProgress({ errorCode: 'CONSENT_REQUIRED' }));

    fireEvent.click(screen.getByTestId('gmail-scan-manage-consent'));
    fireEvent.click(screen.getByTestId('integration-consent-review-and-allow'));
    fireEvent.click(screen.getByTestId('integration-consent-allow'));

    expect(
      await screen.findByTestId('integration-consent-error')
    ).toBeInTheDocument();
    expect(grantConsent).toHaveBeenCalledTimes(1);
  });

  it('clicking Manage consent again collapses the row', () => {
    renderSummary(errorProgress({ errorCode: 'CONSENT_REQUIRED' }));
    const cta = screen.getByTestId('gmail-scan-manage-consent');

    fireEvent.click(cta);
    fireEvent.click(cta);

    expect(cta).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('integration-consent-row')
    ).not.toBeInTheDocument();
  });

  it('Try Again rescans', () => {
    renderSummary(errorProgress({ errorCode: 'CONSENT_REQUIRED' }));

    fireEvent.click(
      screen.getByRole('button', { name: enText('gmail.scan.retry') })
    );

    expect(onScanAgain).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no code', undefined],
    ['a non-consent code', 'RATE_LIMITED'],
  ])(
    'any other error (%s) keeps the raw message and offers Try Again only',
    (_label, errorCode) => {
      renderSummary(
        errorProgress({ errorCode, errorMessage: 'Rate limit exceeded' })
      );

      expect(screen.getByText('Rate limit exceeded')).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Rate limit exceeded'
      );
      expect(
        screen.queryByText(
          enText('settings.integrations.consentInactiveMessage')
        )
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('gmail-scan-manage-consent')
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: enText('gmail.scan.retry') })
      ).toBeInTheDocument();
    }
  );

  it('a completed scan shows no consent CTA', () => {
    renderSummary(
      errorProgress({
        status: 'completed',
        errorCode: 'CONSENT_REQUIRED',
        errorMessage: undefined,
      })
    );

    expect(
      screen.queryByTestId('gmail-scan-manage-consent')
    ).not.toBeInTheDocument();
  });
});
