// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-312 — GmailScanConsentCta hands `onConsentGranted` to the Gmail consent
 * row, so a host (the Suggestions inbox banner) can clear its consent-stopped
 * state after a grant. The row's own grant/revoke behaviour is covered by
 * IntegrationConsentRow.test; here it is stubbed to expose the callbacks.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom';
import { render, screen, fireEvent } from '@testing-library/react';
import { GmailScanConsentCta } from '../../../../src/renderer/src/components/integrations/GmailScan/GmailScanConsentCta';

vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/IntegrationConsentRow',
  () => ({
    default: ({
      integrationType,
      onConsentGranted,
      onConsentChange,
    }: {
      integrationType: string;
      onConsentGranted?: () => void;
      onConsentChange?: () => void;
    }) => (
      <div data-testid="stub-consent-row" data-integration={integrationType}>
        <button
          type="button"
          data-testid="stub-row-grant"
          onClick={() => onConsentGranted?.()}
        >
          Grant
        </button>
        <button
          type="button"
          data-testid="stub-row-change"
          onClick={() => onConsentChange?.()}
        >
          Change
        </button>
      </div>
    ),
  })
);

describe('GmailScanConsentCta — onConsentGranted (DW-312)', () => {
  it('passes onConsentGranted to the gmail consent row', () => {
    const onConsentGranted = vi.fn();
    render(<GmailScanConsentCta onConsentGranted={onConsentGranted} />);

    expect(screen.queryByTestId('stub-consent-row')).toBeNull();
    fireEvent.click(screen.getByTestId('gmail-scan-manage-consent'));
    expect(screen.getByTestId('stub-consent-row')).toHaveAttribute(
      'data-integration',
      'gmail'
    );

    fireEvent.click(screen.getByTestId('stub-row-grant'));
    expect(onConsentGranted).toHaveBeenCalledTimes(1);
  });

  it('works without a callback', () => {
    render(<GmailScanConsentCta />);
    fireEvent.click(screen.getByTestId('gmail-scan-manage-consent'));

    expect(() =>
      fireEvent.click(screen.getByTestId('stub-row-grant'))
    ).not.toThrow();
  });

  it('passes onConsentChange to the gmail consent row (DW-321)', () => {
    const onConsentChange = vi.fn();
    render(<GmailScanConsentCta onConsentChange={onConsentChange} />);
    fireEvent.click(screen.getByTestId('gmail-scan-manage-consent'));

    fireEvent.click(screen.getByTestId('stub-row-change'));
    expect(onConsentChange).toHaveBeenCalledTimes(1);
  });
});
