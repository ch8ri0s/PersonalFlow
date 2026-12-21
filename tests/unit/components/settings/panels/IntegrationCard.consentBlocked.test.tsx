// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.6 — IntegrationCard consent-blocked surfacing (AC1, AC2, AC4, AC9).
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import IntegrationCard from '../../../../../src/renderer/src/components/settings/panels/IntegrationCard';
import type { IntegrationService } from '../../../../../src/renderer/src/components/settings/types';
import en from '../../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../../src/renderer/src/i18n/locales/fr.json';
import { Mail } from 'lucide-react';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../../../src/services/kg/privacy/consentInterlock';

function gmailService(
  status: IntegrationService['status']
): IntegrationService {
  return {
    id: 'gmail',
    name: 'Gmail',
    description: 'Gmail integration',
    icon: Mail,
    status,
  };
}

describe('IntegrationCard — consent blocked (Story 62.6)', () => {
  it('AC1/AC4/AC9 — connected + consentBlocked shows both signals and affordance sibling', () => {
    const onViewDetails = vi.fn();
    const { container } = render(
      <IntegrationCard
        service={gmailService({
          connected: true,
          email: 'user@example.com',
          consentBlocked: true,
          consentBlockReason: CONSENT_REQUIRED_CODE,
          consentWithdrawn: true,
        })}
        onConnect={vi.fn()}
        onViewDetails={onViewDetails}
      />
    );

    const text = container.textContent ?? '';
    expect(text).toContain(en.settings.connected);
    expect(text).toContain(en.settings.integrations.consentBlockedLabel);
    expect(text).toContain(en.settings.integrations.consentRequiredMessage);
    expect(text).not.toContain('Not connected to');

    const affordance = screen.getByTestId('gmail-manage-consent');
    expect(affordance).toHaveAccessibleName(/Manage consent for Gmail/i);

    // Affordance must NOT be nested inside the root connected <button>
    const rootButton = screen.getByTestId('gmail-view-details-trigger');
    expect(rootButton.contains(affordance)).toBe(false);
    expect(
      rootButton.querySelector(
        'button, a[href], [role="button"], input, select, textarea'
      )
    ).toBeNull();

    fireEvent.click(affordance);
    expect(onViewDetails).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'gmail' }),
      'consent'
    );
  });

  it('AC2 — consent store failure uses the unavailable explanation', () => {
    render(
      <IntegrationCard
        service={gmailService({
          connected: true,
          email: 'user@example.com',
          consentBlocked: true,
          consentBlockReason: CONSENT_UNAVAILABLE_CODE,
        })}
        onConnect={vi.fn()}
        onViewDetails={vi.fn()}
      />
    );

    expect(
      screen.getByTestId('gmail-consent-blocked-message')
    ).toHaveTextContent(en.settings.integrations.consentUnavailableMessage);
  });

  it('AC4 negative — connected without consentBlocked shows no consent copy or affordance', () => {
    render(
      <IntegrationCard
        service={gmailService({
          connected: true,
          email: 'user@example.com',
          consentBlocked: false,
        })}
        onConnect={vi.fn()}
        onViewDetails={vi.fn()}
      />
    );

    expect(screen.queryByTestId('gmail-consent-blocked-message')).toBeNull();
    expect(screen.queryByTestId('gmail-manage-consent')).toBeNull();
    expect(screen.getByTestId('gmail-status-badge').textContent).toContain(
      en.settings.connected
    );
  });

  // DW-258 — a blocked card whose consent was never given must not claim it
  // was withdrawn; it points at Manage consent instead.
  it.each([false, undefined])(
    'DW-258 — required but not withdrawn (%s) says consent has not been given yet',
    (consentWithdrawn) => {
      render(
        <IntegrationCard
          service={gmailService({
            connected: true,
            email: 'user@example.com',
            consentBlocked: true,
            consentBlockReason: CONSENT_REQUIRED_CODE,
            consentWithdrawn,
          })}
          onConnect={vi.fn()}
          onViewDetails={vi.fn()}
        />
      );

      const message = screen.getByTestId('gmail-consent-blocked-message');
      expect(message).toHaveTextContent(
        en.settings.integrations.consentNotGrantedMessage
      );
      expect(message).not.toHaveTextContent(
        en.settings.integrations.consentRequiredMessage
      );
      expect(screen.getByTestId('gmail-manage-consent')).toBeInTheDocument();
    }
  );

  it('DW-258 — an unreadable consent keeps the unavailable copy even when withdrawn is set', () => {
    render(
      <IntegrationCard
        service={gmailService({
          connected: true,
          email: 'user@example.com',
          consentBlocked: true,
          consentBlockReason: CONSENT_UNAVAILABLE_CODE,
          consentWithdrawn: true,
        })}
        onConnect={vi.fn()}
        onViewDetails={vi.fn()}
      />
    );

    expect(
      screen.getByTestId('gmail-consent-blocked-message')
    ).toHaveTextContent(en.settings.integrations.consentUnavailableMessage);
  });

  it('DW-258 — the never-granted copy exists in fr and differs from en', () => {
    expect(fr.settings.integrations.consentNotGrantedMessage).toBe(
      "Le consentement pour cette intégration n'a pas encore été donné. Utilisez Gérer le consentement pour l'autoriser."
    );
    expect(fr.settings.integrations.consentNotGrantedMessage).not.toBe(
      en.settings.integrations.consentNotGrantedMessage
    );
  });

  it('AC2 — five en message values are pairwise distinct by value', () => {
    const values = [
      en.settings.integrations.consentRequiredMessage,
      en.settings.integrations.consentNotGrantedMessage,
      en.settings.integrations.consentUnavailableMessage,
      en.companies.integrationConnectionFailed,
      en.companies.notConnectedTo,
    ];
    expect(new Set(values).size).toBe(5);
  });
});
