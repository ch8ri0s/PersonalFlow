import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  ConfidenceBadge,
  ConfidenceIndicator,
} from '../../../../src/renderer/src/components/ai/ConfidenceBadge';

describe('ConfidenceBadge', () => {
  describe('rendering', () => {
    it('should render high confidence badge', () => {
      render(<ConfidenceBadge confidence={0.9} />);
      expect(screen.getByRole('status')).toHaveTextContent('High');
    });

    it('should render medium confidence badge', () => {
      render(<ConfidenceBadge confidence={0.7} />);
      expect(screen.getByRole('status')).toHaveTextContent('Medium');
    });

    it('should render low confidence badge with review hint', () => {
      render(<ConfidenceBadge confidence={0.4} />);
      expect(screen.getByRole('status')).toHaveTextContent('Low');
      expect(screen.getByRole('status')).toHaveTextContent('Review');
    });
  });

  describe('percentage display', () => {
    it('should show percentage when showPercentage is true', () => {
      render(<ConfidenceBadge confidence={0.85} showPercentage />);
      expect(screen.getByRole('status')).toHaveTextContent('85%');
    });

    it('should show label by default', () => {
      render(<ConfidenceBadge confidence={0.85} />);
      expect(screen.getByRole('status')).toHaveTextContent('High');
      expect(screen.queryByText('85%')).not.toBeInTheDocument();
    });
  });

  describe('review hint', () => {
    it('should show review hint for low confidence', () => {
      render(<ConfidenceBadge confidence={0.4} showReviewHint />);
      expect(screen.getByRole('status')).toHaveTextContent('Review');
    });

    it('should not show review hint when disabled', () => {
      render(<ConfidenceBadge confidence={0.4} showReviewHint={false} />);
      expect(screen.getByRole('status')).not.toHaveTextContent('Review');
    });

    it('should not show review hint for high confidence', () => {
      render(<ConfidenceBadge confidence={0.9} />);
      expect(screen.getByRole('status')).not.toHaveTextContent('Review');
    });
  });

  describe('accessibility', () => {
    it('should have appropriate aria-label for high confidence', () => {
      render(<ConfidenceBadge confidence={0.85} />);
      const badge = screen.getByRole('status');
      expect(badge).toHaveAttribute(
        'aria-label',
        'Confidence: 85% (high confidence)'
      );
    });

    it('should have appropriate aria-label for medium confidence', () => {
      render(<ConfidenceBadge confidence={0.65} />);
      const badge = screen.getByRole('status');
      expect(badge).toHaveAttribute(
        'aria-label',
        'Confidence: 65% (medium confidence)'
      );
    });

    it('should have appropriate aria-label for low confidence', () => {
      render(<ConfidenceBadge confidence={0.45} />);
      const badge = screen.getByRole('status');
      expect(badge).toHaveAttribute(
        'aria-label',
        'Confidence: 45% (low confidence)'
      );
    });

    it('should have title for low confidence items', () => {
      render(<ConfidenceBadge confidence={0.4} />);
      const badge = screen.getByRole('status');
      expect(badge).toHaveAttribute('title');
    });
  });

  describe('icon display', () => {
    it('should show icon by default', () => {
      render(<ConfidenceBadge confidence={0.9} />);
      const badge = screen.getByRole('status');
      // Icon should be present (check for SVG)
      expect(badge.querySelector('svg')).toBeInTheDocument();
    });

    it('should hide icon when showIcon is false', () => {
      render(<ConfidenceBadge confidence={0.9} showIcon={false} />);
      const badge = screen.getByRole('status');
      expect(badge.querySelector('svg')).not.toBeInTheDocument();
    });
  });

  describe('size variants', () => {
    it('should apply small size classes', () => {
      render(<ConfidenceBadge confidence={0.9} size="sm" />);
      const badge = screen.getByRole('status');
      expect(badge).toHaveClass('px-1.5');
    });

    it('should apply medium size classes by default', () => {
      render(<ConfidenceBadge confidence={0.9} />);
      const badge = screen.getByRole('status');
      expect(badge).toHaveClass('px-2.5');
    });

    it('should apply large size classes', () => {
      render(<ConfidenceBadge confidence={0.9} size="lg" />);
      const badge = screen.getByRole('status');
      expect(badge).toHaveClass('px-3');
    });
  });

  describe('custom className', () => {
    it('should apply custom className', () => {
      render(<ConfidenceBadge confidence={0.9} className="custom-class" />);
      const badge = screen.getByRole('status');
      expect(badge).toHaveClass('custom-class');
    });
  });
});

describe('ConfidenceIndicator', () => {
  it('should render percentage', () => {
    render(<ConfidenceIndicator confidence={0.85} />);
    expect(screen.getByRole('status')).toHaveTextContent('85%');
  });

  it('should have appropriate aria-label', () => {
    render(<ConfidenceIndicator confidence={0.85} />);
    const indicator = screen.getByRole('status');
    expect(indicator).toHaveAttribute(
      'aria-label',
      'Confidence: 85% (high confidence)'
    );
  });

  it('should apply custom className', () => {
    render(<ConfidenceIndicator confidence={0.85} className="custom-class" />);
    const indicator = screen.getByRole('status');
    expect(indicator).toHaveClass('custom-class');
  });

  it('should apply green color for high confidence', () => {
    render(<ConfidenceIndicator confidence={0.9} />);
    const indicator = screen.getByRole('status');
    expect(indicator).toHaveClass('text-success-600');
  });

  it('should apply yellow color for medium confidence', () => {
    render(<ConfidenceIndicator confidence={0.7} />);
    const indicator = screen.getByRole('status');
    expect(indicator).toHaveClass('text-warning-600');
  });

  it('should apply red color for low confidence', () => {
    render(<ConfidenceIndicator confidence={0.4} />);
    const indicator = screen.getByRole('status');
    expect(indicator).toHaveClass('text-error-600');
  });
});
