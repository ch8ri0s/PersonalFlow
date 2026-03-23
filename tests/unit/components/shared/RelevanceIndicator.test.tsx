/**
 * Unit tests for RelevanceIndicator components
 *
 * Story 3.2: Semantic Search Across Knowledge Graph
 * Task 5.2: Component tests for RelevanceIndicator
 */

import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  RelevanceIndicator,
  RelevanceBadge,
  FallbackWarning,
} from '../../../../src/renderer/src/components/shared/RelevanceIndicator';

// Mock i18n
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: any) => {
      const translations: Record<string, string> = {
        'search.textMatchOnly': 'Text match (semantic search unavailable)',
        'search.textMatch': 'Text match',
        'search.text': 'Text',
        'search.fallbackTooltip':
          'This result was found using text search. Semantic relevance is not available.',
        'search.partialResults':
          'Some results may be incomplete. Semantic search is not available for all entities.',
      };
      if (
        key === 'search.relevanceScore' &&
        options?.percentage !== undefined
      ) {
        return `${options.percentage}% relevance`;
      }
      return translations[key] || options?.defaultValue || key;
    },
  }),
}));

describe('RelevanceIndicator', () => {
  describe('Semantic Similarity Display', () => {
    it('should display high relevance correctly', () => {
      render(<RelevanceIndicator similarity={0.95} />);

      expect(screen.getByText('95%')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveAttribute(
        'aria-label',
        '95% relevance'
      );
    });

    it('should display medium relevance correctly', () => {
      render(<RelevanceIndicator similarity={0.7} />);

      expect(screen.getByText('70%')).toBeInTheDocument();
    });

    it('should display low relevance correctly', () => {
      render(<RelevanceIndicator similarity={0.55} />);

      expect(screen.getByText('55%')).toBeInTheDocument();
    });

    it('should round percentage correctly', () => {
      render(<RelevanceIndicator similarity={0.876} />);

      expect(screen.getByText('88%')).toBeInTheDocument();
    });
  });

  describe('Relevance Bar', () => {
    it('should render relevance bar by default', () => {
      const { container } = render(<RelevanceIndicator similarity={0.75} />);

      const bar = container.querySelector('[style*="width"]');
      expect(bar).toBeInTheDocument();
      // Check that the style attribute contains width: 75%
      expect(bar?.getAttribute('style')).toContain('width: 75%');
    });

    it('should hide bar when showBar is false', () => {
      const { container } = render(
        <RelevanceIndicator similarity={0.75} showBar={false} />
      );

      const bar = container.querySelector('[style*="width"]');
      expect(bar).not.toBeInTheDocument();
    });
  });

  describe('Percentage Display', () => {
    it('should show percentage by default', () => {
      render(<RelevanceIndicator similarity={0.85} />);

      expect(screen.getByText('85%')).toBeInTheDocument();
    });

    it('should hide percentage when showPercentage is false', () => {
      render(<RelevanceIndicator similarity={0.85} showPercentage={false} />);

      expect(screen.queryByText('85%')).not.toBeInTheDocument();
    });
  });

  describe('Fallback Indicator', () => {
    it('should show text match indicator when isFallback is true', () => {
      render(<RelevanceIndicator similarity={0.5} isFallback={true} />);

      expect(screen.getByText('Text match')).toBeInTheDocument();
    });

    it('should show text match indicator when similarity is undefined', () => {
      render(<RelevanceIndicator similarity={undefined} />);

      expect(screen.getByText('Text match')).toBeInTheDocument();
    });

    it('should have correct aria-label for fallback', () => {
      render(<RelevanceIndicator similarity={undefined} />);

      expect(screen.getByRole('status')).toHaveAttribute(
        'aria-label',
        'Text match (semantic search unavailable)'
      );
    });
  });

  describe('Sizes', () => {
    it('should apply small size styles', () => {
      render(<RelevanceIndicator similarity={0.8} size="sm" />);

      const percentage = screen.getByText('80%');
      expect(percentage).toHaveClass('text-xs');
    });

    it('should apply medium size styles', () => {
      render(<RelevanceIndicator similarity={0.8} size="md" />);

      const percentage = screen.getByText('80%');
      expect(percentage).toHaveClass('text-sm');
    });

    it('should apply large size styles', () => {
      render(<RelevanceIndicator similarity={0.8} size="lg" />);

      const percentage = screen.getByText('80%');
      expect(percentage).toHaveClass('text-base');
    });
  });

  describe('Styling', () => {
    it('should apply green styles for high relevance', () => {
      render(<RelevanceIndicator similarity={0.9} />);

      const percentage = screen.getByText('90%');
      expect(percentage).toHaveClass('text-success-700');
    });

    it('should apply yellow styles for medium relevance', () => {
      render(<RelevanceIndicator similarity={0.7} />);

      const percentage = screen.getByText('70%');
      expect(percentage).toHaveClass('text-warning-600');
    });

    it('should apply orange styles for low relevance', () => {
      render(<RelevanceIndicator similarity={0.5} />);

      const percentage = screen.getByText('50%');
      expect(percentage).toHaveClass('text-orange-700');
    });

    it('should accept custom className', () => {
      render(<RelevanceIndicator similarity={0.8} className="custom-class" />);

      expect(screen.getByRole('status')).toHaveClass('custom-class');
    });
  });

  describe('Accessibility', () => {
    it('should have role="status"', () => {
      render(<RelevanceIndicator similarity={0.8} />);

      expect(screen.getByRole('status')).toBeInTheDocument();
    });

    it('should have descriptive aria-label', () => {
      render(<RelevanceIndicator similarity={0.85} />);

      expect(screen.getByRole('status')).toHaveAttribute(
        'aria-label',
        '85% relevance'
      );
    });

    it('should mark decorative bar as aria-hidden', () => {
      const { container } = render(<RelevanceIndicator similarity={0.75} />);

      const barContainer = container.querySelector('[aria-hidden="true"]');
      expect(barContainer).toBeInTheDocument();
    });
  });
});

describe('RelevanceBadge', () => {
  describe('Display', () => {
    it('should display percentage in badge', () => {
      render(<RelevanceBadge similarity={0.85} />);

      expect(screen.getByText('85%')).toBeInTheDocument();
    });

    it('should show "Text" for fallback', () => {
      render(<RelevanceBadge similarity={undefined} />);

      expect(screen.getByText('Text')).toBeInTheDocument();
    });

    it('should show "Text" when isFallback is true', () => {
      render(<RelevanceBadge similarity={0.5} isFallback={true} />);

      expect(screen.getByText('Text')).toBeInTheDocument();
    });
  });

  describe('Styling', () => {
    it('should apply green styles for high relevance', () => {
      render(<RelevanceBadge similarity={0.9} />);

      const badge = screen.getByText('90%');
      expect(badge).toHaveClass('bg-success-100');
    });

    it('should apply yellow styles for medium relevance', () => {
      render(<RelevanceBadge similarity={0.7} />);

      const badge = screen.getByText('70%');
      expect(badge).toHaveClass('bg-warning-100');
    });

    it('should apply orange styles for low relevance', () => {
      render(<RelevanceBadge similarity={0.5} />);

      const badge = screen.getByText('50%');
      expect(badge).toHaveClass('bg-orange-100');
    });

    it('should apply muted styles for fallback', () => {
      render(<RelevanceBadge similarity={undefined} />);

      const badge = screen.getByText('Text');
      expect(badge).toHaveClass('bg-muted');
    });

    it('should accept custom className', () => {
      render(<RelevanceBadge similarity={0.8} className="custom-badge" />);

      expect(screen.getByText('80%')).toHaveClass('custom-badge');
    });
  });

  describe('Accessibility', () => {
    it('should have role="status"', () => {
      render(<RelevanceBadge similarity={0.8} />);

      expect(screen.getByRole('status')).toBeInTheDocument();
    });

    it('should have descriptive aria-label', () => {
      render(<RelevanceBadge similarity={0.75} />);

      expect(screen.getByRole('status')).toHaveAttribute(
        'aria-label',
        '75% relevance'
      );
    });
  });
});

describe('FallbackWarning', () => {
  it('should display warning message', () => {
    render(<FallbackWarning />);

    expect(
      screen.getByText(
        'Some results may be incomplete. Semantic search is not available for all entities.'
      )
    ).toBeInTheDocument();
  });

  it('should have role="alert"', () => {
    render(<FallbackWarning />);

    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('should display warning icon', () => {
    const { container } = render(<FallbackWarning />);

    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('should apply yellow warning styles', () => {
    render(<FallbackWarning />);

    expect(screen.getByRole('alert')).toHaveClass('border-warning-200');
    expect(screen.getByRole('alert')).toHaveClass('bg-warning-50');
  });

  it('should accept custom className', () => {
    render(<FallbackWarning className="custom-warning" />);

    expect(screen.getByRole('alert')).toHaveClass('custom-warning');
  });
});
