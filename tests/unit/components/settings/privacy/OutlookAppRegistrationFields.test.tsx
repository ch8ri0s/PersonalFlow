// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * OutlookAppRegistrationFields against the shipped locale strings.
 *
 * The dialog and hook tests translate with an identity function, so they
 * cannot tell a misspelt key from a real one. Here `tSettings` resolves keys
 * in the shipped `settings` namespace and throws on a missing key, so every
 * key the component uses must exist; the French locale must define the same
 * keys.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import enLocale from '../../../../../src/renderer/src/i18n/locales/en.json';
import frLocale from '../../../../../src/renderer/src/i18n/locales/fr.json';
import { OutlookAppRegistrationFields } from '../../../../../src/renderer/src/components/settings/privacy/OutlookAppRegistrationFields';

function resolveSettingsKey(key: string): string {
  let node: unknown = enLocale.settings;
  for (const part of key.split('.')) {
    node =
      typeof node === 'object' && node !== null
        ? (node as Record<string, unknown>)[part]
        : undefined;
  }
  if (typeof node !== 'string') {
    throw new Error(`Missing settings translation key: ${key}`);
  }
  return node;
}

vi.mock('../../../../../src/renderer/src/hooks/app/useTranslation', () => ({
  useTranslation: () => ({ tSettings: resolveSettingsKey }),
}));

const en = enLocale.settings.consentDialog.outlookSetup;

function renderFields(clientId: string) {
  return render(
    <OutlookAppRegistrationFields
      values={{ clientId, tenant: '' }}
      disabled={false}
      onChange={() => undefined}
    />
  );
}

describe('OutlookAppRegistrationFields with shipped strings', () => {
  it('labels both fields and explains the tenant with the English copy', () => {
    renderFields('');

    expect(screen.getByText('Microsoft application')).toBeInTheDocument();
    expect(screen.getByText(en.description)).toBeInTheDocument();
    expect(screen.getByLabelText('Application (client) ID')).toHaveAttribute(
      'placeholder',
      '00000000-0000-0000-0000-000000000000'
    );
    expect(screen.getByLabelText('Tenant (optional)')).toBeInTheDocument();
    expect(screen.getByText(en.tenantHelp)).toBeInTheDocument();
  });

  it('shows the English invalid-ID message for a malformed ID', () => {
    renderFields('not-a-guid');

    expect(
      screen.getByTestId('outlook-app-registration-client-id-invalid')
    ).toHaveTextContent(
      'Enter a valid application ID, for example 00000000-0000-0000-0000-000000000000.'
    );
  });

  it('has a non-empty French string for every English key', () => {
    const fr: Record<string, string> =
      frLocale.settings.consentDialog.outlookSetup;

    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en)) {
      expect(fr[key].trim()).not.toBe('');
    }
  });
});
