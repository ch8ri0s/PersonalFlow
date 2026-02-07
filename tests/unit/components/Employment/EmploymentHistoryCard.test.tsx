/**
 * EmploymentHistoryCard Tests
 * Story 1.9: View Career History Timeline
 *
 * Tests for employment history display including:
 * - Chronological ordering (current first, then by date)
 * - Company name, position, and date range display
 * - "Present" display for current positions
 * - Timeline visual elements
 * - Concurrent position detection
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  EmploymentHistoryCard,
  type EmploymentData,
} from '../../../../src/renderer/src/components/Employment/EmploymentHistoryCard';

// Mock translation function
const mockT = vi.fn((key: string) => {
  const translations: Record<string, string> = {
    'contacts.employmentHistory': 'Employment History',
    'contacts.noEmploymentHistory': 'No employment history',
    'contacts.current': 'Current',
    'contacts.present': 'Present',
    'contacts.concurrent': 'Concurrent',
    'common.edit': 'Edit',
  };
  return translations[key] || key;
});

// Test data factory
const createEmployment = (
  overrides: Partial<EmploymentData> = {}
): EmploymentData => ({
  relationId: `rel-${Math.random().toString(36).substr(2, 9)}`,
  companyId: `company-${Math.random().toString(36).substr(2, 9)}`,
  companyName: 'Test Company',
  position: 'Software Engineer',
  startDate: '2020-01-01',
  endDate: '2022-12-31',
  isCurrent: false,
  ...overrides,
});

const renderCard = (employment: EmploymentData[] = []) => {
  return render(
    <MemoryRouter>
      <EmploymentHistoryCard
        contactId="contact-123"
        employment={employment}
        t={mockT}
        onRefresh={vi.fn()}
      />
    </MemoryRouter>
  );
};

describe('EmploymentHistoryCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Empty State', () => {
    it('shows empty state when no employment history', () => {
      renderCard([]);

      expect(
        screen.getByTestId('employment-history-card-empty')
      ).toBeInTheDocument();
      expect(screen.getByText('No employment history')).toBeInTheDocument();
    });
  });

  describe('Basic Display (AC #1)', () => {
    it('displays company name with link', () => {
      const employment = [
        createEmployment({ companyName: 'Acme Corp', companyId: 'acme-123' }),
      ];
      renderCard(employment);

      const link = screen.getByTestId('employment-company-link-0');
      expect(link).toHaveTextContent('Acme Corp');
      expect(link).toHaveAttribute('href', '/companies/acme-123');
    });

    it('displays job title/position', () => {
      const employment = [createEmployment({ position: 'Senior Developer' })];
      renderCard(employment);

      expect(screen.getByTestId('employment-position-0')).toHaveTextContent(
        'Senior Developer'
      );
    });

    it('displays date range', () => {
      const employment = [
        createEmployment({
          startDate: '2020-01-15',
          endDate: '2022-06-30',
          isCurrent: false,
        }),
      ];
      renderCard(employment);

      const dates = screen.getByTestId('employment-dates-0');
      expect(dates).toHaveTextContent(/Jan 2020/);
      expect(dates).toHaveTextContent(/Jun 2022/);
    });
  });

  describe('Current Position Display (AC #3)', () => {
    it('shows "Present" for current position instead of end date', () => {
      const employment = [
        createEmployment({
          startDate: '2023-01-01',
          isCurrent: true,
          endDate: undefined,
        }),
      ];
      renderCard(employment);

      const dates = screen.getByTestId('employment-dates-0');
      expect(dates).toHaveTextContent('Present');
    });

    it('shows "Current" badge for current position', () => {
      const employment = [createEmployment({ isCurrent: true })];
      renderCard(employment);

      expect(
        screen.getByTestId('employment-current-badge-0')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('employment-current-badge-0')
      ).toHaveTextContent('Current');
    });

    it('highlights current position (appears first)', () => {
      const employment = [
        createEmployment({
          companyName: 'Past Corp',
          startDate: '2022-01-01',
          endDate: '2023-12-31',
          isCurrent: false,
        }),
        createEmployment({
          companyName: 'Current Corp',
          startDate: '2024-01-01',
          isCurrent: true,
        }),
      ];
      renderCard(employment);

      // Current position should be first (index 0) despite being added second
      const firstRecord = screen.getByTestId('employment-record-0');
      expect(firstRecord).toHaveTextContent('Current Corp');
      expect(
        screen.getByTestId('employment-current-badge-0')
      ).toBeInTheDocument();
    });
  });

  describe('Chronological Ordering', () => {
    it('sorts current employment first', () => {
      const employment = [
        createEmployment({
          companyName: 'Old Company',
          startDate: '2018-01-01',
          isCurrent: false,
        }),
        createEmployment({
          companyName: 'Current Company',
          startDate: '2023-01-01',
          isCurrent: true,
        }),
      ];
      renderCard(employment);

      expect(screen.getByTestId('employment-record-0')).toHaveTextContent(
        'Current Company'
      );
      expect(screen.getByTestId('employment-record-1')).toHaveTextContent(
        'Old Company'
      );
    });

    it('sorts past employment by start date descending (most recent first)', () => {
      const employment = [
        createEmployment({
          companyName: 'First Job',
          startDate: '2015-01-01',
          endDate: '2017-12-31',
          isCurrent: false,
        }),
        createEmployment({
          companyName: 'Second Job',
          startDate: '2018-01-01',
          endDate: '2020-12-31',
          isCurrent: false,
        }),
        createEmployment({
          companyName: 'Third Job',
          startDate: '2021-01-01',
          endDate: '2023-12-31',
          isCurrent: false,
        }),
      ];
      renderCard(employment);

      // Most recent past job first
      expect(screen.getByTestId('employment-record-0')).toHaveTextContent(
        'Third Job'
      );
      expect(screen.getByTestId('employment-record-1')).toHaveTextContent(
        'Second Job'
      );
      expect(screen.getByTestId('employment-record-2')).toHaveTextContent(
        'First Job'
      );
    });
  });

  describe('Multiple Employment Entries', () => {
    it('renders all employment entries', () => {
      const employment = [
        createEmployment({ companyName: 'Company A' }),
        createEmployment({ companyName: 'Company B' }),
        createEmployment({ companyName: 'Company C' }),
      ];
      renderCard(employment);

      expect(screen.getByTestId('employment-record-0')).toBeInTheDocument();
      expect(screen.getByTestId('employment-record-1')).toBeInTheDocument();
      expect(screen.getByTestId('employment-record-2')).toBeInTheDocument();
    });
  });

  describe('Timeline Visual Elements (Story 1.9)', () => {
    it('renders timeline dot for each employment entry', () => {
      const employment = [
        createEmployment({ companyName: 'Company A' }),
        createEmployment({ companyName: 'Company B' }),
      ];
      renderCard(employment);

      expect(
        screen.getByTestId('employment-timeline-dot-0')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('employment-timeline-dot-1')
      ).toBeInTheDocument();
    });

    it('renders timeline line when multiple entries exist', () => {
      const employment = [
        createEmployment({ companyName: 'Company A' }),
        createEmployment({ companyName: 'Company B' }),
      ];
      renderCard(employment);

      expect(
        screen.getByTestId('employment-timeline-line')
      ).toBeInTheDocument();
    });

    it('hides timeline line when only one entry exists', () => {
      const employment = [createEmployment({ companyName: 'Only Company' })];
      renderCard(employment);

      expect(
        screen.queryByTestId('employment-timeline-line')
      ).not.toBeInTheDocument();
      // But dot should still be present
      expect(
        screen.getByTestId('employment-timeline-dot-0')
      ).toBeInTheDocument();
    });

    it('styles current position dot with primary color', () => {
      const employment = [createEmployment({ isCurrent: true })];
      renderCard(employment);

      const dot = screen.getByTestId('employment-timeline-dot-0');
      expect(dot).toHaveClass('border-primary');
    });

    it('styles past position dot with muted color', () => {
      const employment = [createEmployment({ isCurrent: false })];
      renderCard(employment);

      const dot = screen.getByTestId('employment-timeline-dot-0');
      expect(dot).toHaveClass('border-muted-foreground/30');
    });
  });

  describe('Concurrent Positions (Story 1.9 AC #2)', () => {
    it('shows concurrent badge for overlapping employment periods', () => {
      const employment = [
        createEmployment({
          companyName: 'Job A',
          startDate: '2020-01-01',
          endDate: '2022-12-31',
          isCurrent: false,
        }),
        createEmployment({
          companyName: 'Job B',
          startDate: '2021-06-01', // Overlaps with Job A
          endDate: '2023-12-31',
          isCurrent: false,
        }),
      ];
      renderCard(employment);

      // Both should show concurrent badge since they overlap
      expect(
        screen.getByTestId('employment-concurrent-badge-0')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('employment-concurrent-badge-1')
      ).toBeInTheDocument();
    });

    it('does not show concurrent badge for non-overlapping periods', () => {
      const employment = [
        createEmployment({
          companyName: 'Job A',
          startDate: '2018-01-01',
          endDate: '2019-12-31',
          isCurrent: false,
        }),
        createEmployment({
          companyName: 'Job B',
          startDate: '2020-01-01', // Starts after Job A ends
          endDate: '2022-12-31',
          isCurrent: false,
        }),
      ];
      renderCard(employment);

      expect(
        screen.queryByTestId('employment-concurrent-badge-0')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('employment-concurrent-badge-1')
      ).not.toBeInTheDocument();
    });

    it('shows concurrent badge when current position overlaps with past', () => {
      const employment = [
        createEmployment({
          companyName: 'Current Job',
          startDate: '2023-01-01',
          isCurrent: true,
        }),
        createEmployment({
          companyName: 'Part-time Job',
          startDate: '2022-06-01', // Started before current job
          isCurrent: true, // Also current
        }),
      ];
      renderCard(employment);

      // Both current positions overlap
      expect(
        screen.getByTestId('employment-concurrent-badge-0')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('employment-concurrent-badge-1')
      ).toBeInTheDocument();
    });
  });

  describe('Edge Cases', () => {
    it('handles employment with no dates', () => {
      const employment = [
        createEmployment({
          startDate: undefined,
          endDate: undefined,
          isCurrent: false,
        }),
      ];
      renderCard(employment);

      // Should render without dates section
      expect(screen.getByTestId('employment-record-0')).toBeInTheDocument();
      expect(
        screen.queryByTestId('employment-dates-0')
      ).not.toBeInTheDocument();
    });

    it('handles employment with only start date', () => {
      const employment = [
        createEmployment({
          startDate: '2020-01-01',
          endDate: undefined,
          isCurrent: false,
        }),
      ];
      renderCard(employment);

      const dates = screen.getByTestId('employment-dates-0');
      expect(dates).toHaveTextContent(/Jan 2020/);
    });

    it('handles employment with no position', () => {
      const employment = [createEmployment({ position: undefined })];
      renderCard(employment);

      expect(
        screen.queryByTestId('employment-position-0')
      ).not.toBeInTheDocument();
    });

    it('handles employment with only end date (no start date)', () => {
      const employment = [
        createEmployment({
          startDate: undefined,
          endDate: '2022-06-30',
          isCurrent: false,
        }),
      ];
      renderCard(employment);

      const dates = screen.getByTestId('employment-dates-0');
      expect(dates).toHaveTextContent(/Until.*Jun 2022/);
    });
  });
});
