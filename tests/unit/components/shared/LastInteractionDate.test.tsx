/**
 * LastInteractionDate Component Tests (Story 3-4)
 *
 * Tests the component that displays last interaction dates.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LastInteractionDate } from '../../../../src/renderer/src/components/shared/LastInteractionDate';

// Mock i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        'contacts.noInteractions': 'No interactions recorded',
        'common.note': 'Note',
        'contacts.meeting': 'Meeting',
        'contacts.call': 'Call',
        'contacts.interaction': 'Interaction',
        'companies.lastInteraction': 'Last interaction',
      };
      return translations[key] || key;
    },
  }),
}));

// Mock dateFormatters
vi.mock('../../../../src/renderer/src/utils/dateFormatters', () => ({
  formatRelativeTime: vi.fn((date: string) => {
    if (!date) return '';
    // Return simple relative time for testing
    const d = new Date(date);
    const now = new Date();
    const diffDays = Math.floor(
      (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    return `${diffDays} days ago`;
  }),
  formatShortDate: vi.fn((date: string) => {
    if (!date) return '';
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }),
}));

describe('LastInteractionDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-02-08T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('rendering with no interaction', () => {
    it('should show "no interactions" when lastInteraction is null', () => {
      render(<LastInteractionDate lastInteraction={null} />);

      expect(screen.getByText('No interactions recorded')).toBeInTheDocument();
    });

    it('should show "no interactions" when lastInteraction is undefined', () => {
      render(<LastInteractionDate lastInteraction={undefined} />);

      expect(screen.getByText('No interactions recorded')).toBeInTheDocument();
    });

    it('should show "no interactions" when date is null', () => {
      render(
        <LastInteractionDate lastInteraction={{ date: null, type: null }} />
      );

      expect(screen.getByText('No interactions recorded')).toBeInTheDocument();
    });
  });

  describe('rendering with interaction', () => {
    it('should render relative time for Note interaction', () => {
      const yesterday = new Date('2026-02-07T12:00:00Z').toISOString();

      render(
        <LastInteractionDate
          lastInteraction={{
            date: yesterday,
            type: 'Note',
            summary: 'Follow up call',
          }}
        />
      );

      expect(screen.getByText('Yesterday')).toBeInTheDocument();
    });

    it('should render relative time for Meeting interaction', () => {
      const twoDaysAgo = new Date('2026-02-06T12:00:00Z').toISOString();

      render(
        <LastInteractionDate
          lastInteraction={{
            date: twoDaysAgo,
            type: 'Meeting',
            summary: 'Sprint planning',
          }}
        />
      );

      expect(screen.getByText('2 days ago')).toBeInTheDocument();
    });

    it('should render relative time for Call interaction', () => {
      const today = new Date('2026-02-08T10:00:00Z').toISOString();

      render(
        <LastInteractionDate
          lastInteraction={{
            date: today,
            type: 'Call',
            summary: 'Quick sync',
          }}
        />
      );

      expect(screen.getByText('Today')).toBeInTheDocument();
    });
  });

  describe('icon rendering', () => {
    it('should show icon by default', () => {
      render(
        <LastInteractionDate
          lastInteraction={{
            date: '2026-02-07T12:00:00Z',
            type: 'Note',
          }}
        />
      );

      // Check that there's an SVG element (icon)
      const container = screen.getByText('Yesterday').parentElement;
      const svg = container?.querySelector('svg');
      expect(svg).toBeInTheDocument();
    });

    it('should hide icon when showIcon is false', () => {
      render(
        <LastInteractionDate
          lastInteraction={{
            date: '2026-02-07T12:00:00Z',
            type: 'Note',
          }}
          showIcon={false}
        />
      );

      const container = screen.getByText('Yesterday').parentElement;
      const svg = container?.querySelector('svg');
      expect(svg).not.toBeInTheDocument();
    });
  });

  describe('type label rendering', () => {
    it('should not show type label by default', () => {
      render(
        <LastInteractionDate
          lastInteraction={{
            date: '2026-02-07T12:00:00Z',
            type: 'Note',
          }}
        />
      );

      expect(screen.queryByText('(Note)')).not.toBeInTheDocument();
    });

    it('should show type label when showType is true', () => {
      render(
        <LastInteractionDate
          lastInteraction={{
            date: '2026-02-07T12:00:00Z',
            type: 'Note',
          }}
          showType
        />
      );

      expect(screen.getByText('(Note)')).toBeInTheDocument();
    });
  });

  describe('compact mode', () => {
    it('should apply compact styles when compact is true', () => {
      render(
        <LastInteractionDate
          lastInteraction={{
            date: '2026-02-07T12:00:00Z',
            type: 'Note',
          }}
          compact
        />
      );

      const element = screen.getByText('Yesterday');
      expect(element.parentElement).toHaveClass('text-xs');
    });

    it('should apply normal styles when compact is false', () => {
      render(
        <LastInteractionDate
          lastInteraction={{
            date: '2026-02-07T12:00:00Z',
            type: 'Note',
          }}
          compact={false}
        />
      );

      const element = screen.getByText('Yesterday');
      expect(element.parentElement).toHaveClass('text-sm');
    });
  });

  describe('custom className', () => {
    it('should apply custom className', () => {
      render(
        <LastInteractionDate
          lastInteraction={{
            date: '2026-02-07T12:00:00Z',
            type: 'Note',
          }}
          className="custom-class"
        />
      );

      const element = screen.getByText('Yesterday');
      expect(element.parentElement).toHaveClass('custom-class');
    });
  });
});
