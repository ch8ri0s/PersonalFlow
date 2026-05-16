// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PreAuditMarker } from '../../../../src/renderer/src/components/ContactIntelligence/components/PreAuditMarker';

const t = (key: string) => {
  const keys: Record<string, string> = {
    'provenance.preAuditMarker.label': 'Imported before provenance log',
    'provenance.preAuditMarker.ariaLabel':
      'No source recorded — entity predates provenance log',
  };
  return keys[key] ?? key;
};

describe('PreAuditMarker', () => {
  it('renders the label text', () => {
    render(<PreAuditMarker t={t} />);
    expect(screen.getByTestId('provenance-pre-audit-marker').textContent).toBe(
      'Imported before provenance log'
    );
  });

  it('has correct aria-label', () => {
    render(<PreAuditMarker t={t} />);
    expect(
      screen
        .getByTestId('provenance-pre-audit-marker')
        .getAttribute('aria-label')
    ).toBe('No source recorded — entity predates provenance log');
  });

  it('has data-testid provenance-pre-audit-marker', () => {
    render(<PreAuditMarker t={t} />);
    expect(
      screen.getByTestId('provenance-pre-audit-marker')
    ).toBeInTheDocument();
  });
});
