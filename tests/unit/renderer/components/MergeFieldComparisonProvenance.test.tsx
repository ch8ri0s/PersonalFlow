// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Tests for MergeFieldComparison provenance rendering (Story 39.3):
 *   - all-fields-have-provenance → badges, no pre-audit markers
 *   - no-fields-have-provenance  → pre-audit markers, no badges
 *   - mixed case                 → badge for some fields, marker for others
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MergeFieldComparison } from '../../../../src/renderer/src/components/ContactIntelligence/components/MergeFieldComparison';

// Minimal mocks so the component renders without full UI library
vi.mock('../../../../src/renderer/src/components/ui', () => ({
  Card: ({ children }: any) => <div>{children}</div>,
  CardContent: ({ children }: any) => <div>{children}</div>,
  Badge: ({ children }: any) => <span>{children}</span>,
  SimpleTooltip: ({ children }: any) => <>{children}</>,
}));

vi.mock('lucide-react', () => ({
  User: () => <svg />,
  Building2: () => <svg />,
  Mail: () => <svg />,
  Phone: () => <svg />,
  Linkedin: () => <svg />,
  Check: () => <svg />,
  HelpCircle: () => <svg />,
}));

vi.mock(
  '../../../../src/renderer/src/components/ContactIntelligence/utils/mergeModalHelpers',
  () => ({
    getFieldIcon: () => () => <svg />,
    getFieldValue: (contact: any, field: string) => contact?.[field] ?? '',
    formatDate: (iso: string) => `formatted(${iso})`,
  })
);

const tIntelligence = (key: string, params?: Record<string, string>) => {
  if (key === 'provenance.badge.ariaLabel')
    return `Source: ${params?.source}, set on ${params?.date}`;
  if (key === 'provenance.badge.tooltip') return `Set on ${params?.date}`;
  if (key === 'provenance.preAuditMarker.label')
    return 'Imported before provenance log';
  if (key === 'provenance.preAuditMarker.ariaLabel')
    return 'No source recorded — entity predates provenance log';
  return key;
};

const baseProps = {
  primaryContact: { first_name: 'Alice', last_name: 'Smith' },
  duplicateContact: { first_name: 'Alicia', last_name: 'Smith' },
  suggestedMerge: { first_name: 'Alice', last_name: 'Smith' },
  conflictFields: ['first_name'],
  customMerge: {},
  onFieldSelection: vi.fn(),
  tIntelligence,
};

describe('MergeFieldComparison — provenance (Story 39.3)', () => {
  it('all-fields-have-provenance: shows badges, no pre-audit markers', () => {
    const provenance = [
      {
        entity_id: 'e1',
        field: 'first_name',
        source: 'manual',
        confidence: 1.0,
        set_at: 1000,
      },
    ];
    render(
      <MergeFieldComparison
        {...baseProps}
        field="first_name"
        provenance={provenance}
      />
    );
    expect(screen.getByTestId('provenance-source-badge')).toBeInTheDocument();
    expect(
      screen.queryByTestId('provenance-pre-audit-marker')
    ).not.toBeInTheDocument();
  });

  it('no-fields-have-provenance: shows pre-audit marker, no badge', () => {
    render(
      <MergeFieldComparison {...baseProps} field="first_name" provenance={[]} />
    );
    expect(
      screen.getByTestId('provenance-pre-audit-marker')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('provenance-source-badge')
    ).not.toBeInTheDocument();
  });

  it('mixed case: badge for field with provenance, marker for field without', () => {
    const provenance = [
      {
        entity_id: 'e1',
        field: 'first_name',
        source: 'gmail',
        confidence: 1.0,
        set_at: 1000,
      },
    ];
    // first_name has provenance → badge
    const { unmount } = render(
      <MergeFieldComparison
        {...baseProps}
        field="first_name"
        provenance={provenance}
      />
    );
    expect(screen.getByTestId('provenance-source-badge')).toBeInTheDocument();
    expect(
      screen.queryByTestId('provenance-pre-audit-marker')
    ).not.toBeInTheDocument();
    unmount();

    // last_name has no provenance entry → marker
    render(
      <MergeFieldComparison
        {...baseProps}
        field="last_name"
        provenance={provenance}
      />
    );
    expect(
      screen.getByTestId('provenance-pre-audit-marker')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('provenance-source-badge')
    ).not.toBeInTheDocument();
  });

  it('provenance undefined: shows neither badge nor marker (not yet loaded)', () => {
    render(
      <MergeFieldComparison
        {...baseProps}
        field="first_name"
        provenance={undefined}
      />
    );
    expect(
      screen.queryByTestId('provenance-source-badge')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('provenance-pre-audit-marker')
    ).not.toBeInTheDocument();
  });
});
