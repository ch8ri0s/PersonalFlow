/**
 * Tests for HighlightedText component
 *
 * Covers Story 3.1: Text Search for Contacts
 * - AC #2: Fuzzy matching with highlighted characters
 * - AC #3: Company name highlighting in search results
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HighlightedText } from '../../../../src/renderer/src/components/shared/HighlightedText';

describe('HighlightedText', () => {
  describe('basic rendering', () => {
    it('should render text without highlights when no ranges provided', () => {
      render(<HighlightedText text="John Doe" />);

      expect(screen.getByText('John Doe')).toBeInTheDocument();
    });

    it('should render text without highlights when ranges array is empty', () => {
      render(<HighlightedText text="John Doe" highlightRanges={[]} />);

      expect(screen.getByText('John Doe')).toBeInTheDocument();
    });

    it('should render empty string without errors', () => {
      render(<HighlightedText text="" />);

      // No text should be rendered, but component should not crash
      expect(screen.queryByRole('mark')).not.toBeInTheDocument();
    });
  });

  describe('single highlight', () => {
    it('should highlight a single range at the start', () => {
      render(<HighlightedText text="John Doe" highlightRanges={[[0, 3]]} />);

      const highlight = screen.getByRole('mark');
      expect(highlight).toHaveTextContent('Joh');
      expect(screen.getByText(/n Doe/)).toBeInTheDocument();
    });

    it('should highlight a single range in the middle', () => {
      render(<HighlightedText text="John Doe" highlightRanges={[[2, 5]]} />);

      const highlight = screen.getByRole('mark');
      // Note: toHaveTextContent normalizes whitespace, so we check raw
      expect(highlight.textContent).toBe('hn ');
    });

    it('should highlight a single range at the end', () => {
      render(<HighlightedText text="John Doe" highlightRanges={[[5, 8]]} />);

      const highlight = screen.getByRole('mark');
      expect(highlight).toHaveTextContent('Doe');
    });

    it('should highlight entire text', () => {
      render(<HighlightedText text="John" highlightRanges={[[0, 4]]} />);

      const highlight = screen.getByRole('mark');
      expect(highlight).toHaveTextContent('John');
    });
  });

  describe('multiple highlights', () => {
    it('should render multiple non-overlapping highlights', () => {
      render(
        <HighlightedText
          text="John Smith"
          highlightRanges={[
            [0, 4], // "John"
            [5, 10], // "Smith"
          ]}
        />
      );

      const highlights = screen.getAllByRole('mark');
      expect(highlights).toHaveLength(2);
      expect(highlights[0]).toHaveTextContent('John');
      expect(highlights[1]).toHaveTextContent('Smith');
    });

    it('should handle adjacent highlights by merging them', () => {
      // Adjacent ranges (where end of one equals start of another) are merged
      // This is expected behavior since they create one continuous highlight
      render(
        <HighlightedText
          text="JohnDoe"
          highlightRanges={[
            [0, 4], // "John"
            [4, 7], // "Doe"
          ]}
        />
      );

      const highlights = screen.getAllByRole('mark');
      // Adjacent ranges are merged into one highlight
      expect(highlights).toHaveLength(1);
      expect(highlights[0]).toHaveTextContent('JohnDoe');
    });
  });

  describe('custom styling', () => {
    it('should apply custom highlight class', () => {
      render(
        <HighlightedText
          text="John Doe"
          highlightRanges={[[0, 4]]}
          highlightClassName="bg-warning-200"
        />
      );

      const highlight = screen.getByRole('mark');
      expect(highlight).toHaveClass('bg-warning-200');
    });

    it('should apply default highlight styling', () => {
      render(<HighlightedText text="John Doe" highlightRanges={[[0, 4]]} />);

      const highlight = screen.getByRole('mark');
      // Default styling should be applied
      expect(highlight.className).toBeTruthy();
    });

    it('should apply custom text class to container', () => {
      render(<HighlightedText text="John Doe" className="text-lg font-bold" />);

      const container = screen.getByText('John Doe');
      expect(container).toHaveClass('text-lg', 'font-bold');
    });
  });

  describe('edge cases', () => {
    it('should handle overlapping ranges by merging them', () => {
      render(
        <HighlightedText
          text="John Doe"
          highlightRanges={[
            [0, 4], // "John"
            [2, 6], // "hn D" (overlaps)
          ]}
        />
      );

      // Should merge overlapping ranges to [0, 6] = "John D"
      const highlights = screen.getAllByRole('mark');
      expect(highlights).toHaveLength(1);
      expect(highlights[0]).toHaveTextContent('John D');
    });

    it('should handle unsorted ranges', () => {
      render(
        <HighlightedText
          text="John Smith"
          highlightRanges={[
            [5, 10], // "Smith" (second in text)
            [0, 4], // "John" (first in text)
          ]}
        />
      );

      const highlights = screen.getAllByRole('mark');
      expect(highlights).toHaveLength(2);
      // Should be rendered in text order
      expect(highlights[0]).toHaveTextContent('John');
      expect(highlights[1]).toHaveTextContent('Smith');
    });

    it('should ignore out-of-bounds ranges', () => {
      render(
        <HighlightedText
          text="John"
          highlightRanges={[
            [0, 4], // Valid
            [10, 15], // Out of bounds
          ]}
        />
      );

      const highlights = screen.getAllByRole('mark');
      expect(highlights).toHaveLength(1);
      expect(highlights[0]).toHaveTextContent('John');
    });

    it('should handle negative range start', () => {
      render(<HighlightedText text="John" highlightRanges={[[-1, 4]]} />);

      // Should treat -1 as 0
      const highlight = screen.getByRole('mark');
      expect(highlight).toHaveTextContent('John');
    });

    it('should handle range end exceeding text length', () => {
      render(<HighlightedText text="John" highlightRanges={[[0, 100]]} />);

      // Should clamp to text length
      const highlight = screen.getByRole('mark');
      expect(highlight).toHaveTextContent('John');
    });
  });

  describe('accessibility', () => {
    it('should use semantic mark element for highlights', () => {
      render(<HighlightedText text="John Doe" highlightRanges={[[0, 4]]} />);

      const highlight = screen.getByRole('mark');
      expect(highlight.tagName).toBe('MARK');
    });

    it('should preserve text content for screen readers', () => {
      const { container } = render(
        <HighlightedText text="John Doe" highlightRanges={[[0, 4]]} />
      );

      // Full text should be accessible
      expect(container).toHaveTextContent('John Doe');
    });
  });

  describe('special characters', () => {
    it('should handle text with special characters', () => {
      render(
        <HighlightedText
          text="John & Jane <Partners>"
          highlightRanges={[[0, 4]]}
        />
      );

      const highlight = screen.getByRole('mark');
      expect(highlight).toHaveTextContent('John');
    });

    it('should handle unicode characters', () => {
      render(<HighlightedText text="José García" highlightRanges={[[0, 4]]} />);

      const highlight = screen.getByRole('mark');
      expect(highlight).toHaveTextContent('José');
    });

    it('should handle emoji', () => {
      render(<HighlightedText text="John 👋 Doe" highlightRanges={[[0, 4]]} />);

      const highlight = screen.getByRole('mark');
      expect(highlight).toHaveTextContent('John');
    });
  });
});
