// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SourceProvenanceBadge } from '../../../../src/renderer/src/components/ContactIntelligence/components/SourceProvenanceBadge';

vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/utils/mergeModalHelpers',
  () => ({ formatDate: (iso: string) => `formatted(${iso})` })
);

vi.mock('../../../../src/renderer/src/components/ui', () => ({
  SimpleTooltip: ({ children }: any) => <>{children}</>,
}));

const t = (key: string, params?: Record<string, string>) => {
  if (key === 'provenance.badge.ariaLabel')
    return `Source: ${params?.source}, set on ${params?.date}`;
  if (key === 'provenance.badge.tooltip') return `Set on ${params?.date}`;
  return key;
};

describe('SourceProvenanceBadge', () => {
  it('renders the source name as badge text', () => {
    render(<SourceProvenanceBadge source="linkedin" setAt={1000} t={t} />);
    expect(screen.getByTestId('provenance-source-badge').textContent).toBe(
      'linkedin'
    );
  });

  it('renders underscore sources with spaces', () => {
    render(
      <SourceProvenanceBadge source="apple_contacts" setAt={1000} t={t} />
    );
    expect(screen.getByTestId('provenance-source-badge').textContent).toBe(
      'apple contacts'
    );
  });

  it('has correct aria-label with source and formatted date', () => {
    const iso = new Date(1000).toISOString();
    render(<SourceProvenanceBadge source="gmail" setAt={1000} t={t} />);
    expect(
      screen.getByTestId('provenance-source-badge').getAttribute('aria-label')
    ).toBe(`Source: gmail, set on formatted(${iso})`);
  });

  it('has data-testid provenance-source-badge', () => {
    render(<SourceProvenanceBadge source="manual" setAt={1000} t={t} />);
    expect(screen.getByTestId('provenance-source-badge')).toBeInTheDocument();
  });

  it('is keyboard-focusable (native button element)', () => {
    render(<SourceProvenanceBadge source="csv" setAt={1000} t={t} />);
    const el = screen.getByTestId('provenance-source-badge');
    expect(el.tagName).toBe('BUTTON');
  });
});
