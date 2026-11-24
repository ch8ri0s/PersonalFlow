// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-321 — ActivityConsentActions: the message only when the step list does
 * not already show it; the Gmail consent disclosure only for a Gmail source.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ActivityConsentActions } from '../../../../src/renderer/src/components/activity/ActivityConsentActions';

vi.mock(
  '../../../../src/renderer/src/components/integrations/GmailScan/GmailScanConsentCta',
  () => ({
    GmailScanConsentCta: () => <div data-testid="gmail-scan-consent-cta" />,
  })
);

describe('ActivityConsentActions (DW-321)', () => {
  it('shows the message when the step list does not', () => {
    render(<ActivityConsentActions message="Consent off" showMessage />);
    expect(screen.getByText('Consent off')).toBeInTheDocument();
    expect(screen.queryByTestId('gmail-scan-consent-cta')).toBeNull();
  });

  it('omits the message when the step list already shows it', () => {
    render(
      <ActivityConsentActions
        message="Consent off"
        showMessage={false}
        onConsentChange={vi.fn()}
      />
    );
    expect(screen.queryByText('Consent off')).toBeNull();
    expect(screen.getByTestId('gmail-scan-consent-cta')).toBeInTheDocument();
  });

  it('renders nothing when there is neither a message nor a Gmail control', () => {
    const { container } = render(
      <ActivityConsentActions message="Consent off" showMessage={false} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
