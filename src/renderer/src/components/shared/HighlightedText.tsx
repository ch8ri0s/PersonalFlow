// SPDX-License-Identifier: EUPL-1.2
/**
 * HighlightedText Component
 *
 * Renders text with highlighted portions based on search match ranges.
 * Used for displaying search results with visual indication of matched text.
 *
 * Story 3.1: Text Search for Contacts
 * - AC #2: Fuzzy matching with highlighted characters
 * - AC #3: Company name highlighting in search results
 */

import React, { useMemo } from 'react';
import { cn } from '../../lib/utils';

/**
 * Highlight range as [startIndex, endIndex) for substring highlighting
 * Start is inclusive, end is exclusive
 */
export type HighlightRange = [number, number];

export interface HighlightedTextProps {
  /** The text to display */
  text: string;
  /** Array of [start, end) ranges to highlight */
  highlightRanges?: HighlightRange[];
  /** Additional CSS classes for the container */
  className?: string;
  /** CSS classes for the highlighted portions */
  highlightClassName?: string;
}

/**
 * Normalize a single range to be within text bounds
 */
function normalizeRange(
  range: HighlightRange,
  textLength: number
): HighlightRange | null {
  let [start, end] = range;

  // Clamp start to valid range
  start = Math.max(0, start);

  // Clamp end to text length
  end = Math.min(end, textLength);

  // Invalid range (end before start, or both out of bounds)
  if (start >= end || start >= textLength) {
    return null;
  }

  return [start, end];
}

/**
 * Merge overlapping ranges and sort them by start position
 */
function mergeAndSortRanges(
  ranges: HighlightRange[],
  textLength: number
): HighlightRange[] {
  // Normalize all ranges
  const normalized = ranges
    .map((r) => normalizeRange(r, textLength))
    .filter((r): r is HighlightRange => r !== null);

  if (normalized.length === 0) return [];

  // Sort by start position
  normalized.sort((a, b) => a[0] - b[0]);

  // Merge overlapping ranges
  const merged: HighlightRange[] = [];
  let current = normalized[0];

  for (let i = 1; i < normalized.length; i++) {
    const next = normalized[i];

    // Check if ranges overlap or are adjacent
    if (next[0] <= current[1]) {
      // Merge by extending current range
      current = [current[0], Math.max(current[1], next[1])];
    } else {
      // No overlap, push current and start new
      merged.push(current);
      current = next;
    }
  }

  // Don't forget the last range
  merged.push(current);

  return merged;
}

/**
 * Split text into segments based on highlight ranges
 */
interface TextSegment {
  text: string;
  isHighlighted: boolean;
  /** Start position in original text - used for stable React keys */
  startPos: number;
}

function splitIntoSegments(
  text: string,
  ranges: HighlightRange[]
): TextSegment[] {
  if (ranges.length === 0) {
    return [{ text, isHighlighted: false, startPos: 0 }];
  }

  const segments: TextSegment[] = [];
  let currentIndex = 0;

  for (const [start, end] of ranges) {
    // Add non-highlighted text before this range (if any)
    if (currentIndex < start) {
      segments.push({
        text: text.slice(currentIndex, start),
        isHighlighted: false,
        startPos: currentIndex,
      });
    }

    // Add highlighted text
    segments.push({
      text: text.slice(start, end),
      isHighlighted: true,
      startPos: start,
    });

    currentIndex = end;
  }

  // Add remaining non-highlighted text (if any)
  if (currentIndex < text.length) {
    segments.push({
      text: text.slice(currentIndex),
      isHighlighted: false,
      startPos: currentIndex,
    });
  }

  return segments;
}

/**
 * HighlightedText component renders text with portions highlighted
 *
 * @example
 * ```tsx
 * <HighlightedText
 *   text="John Doe"
 *   highlightRanges={[[0, 4]]}
 * />
 * // Renders: <span><mark>John</mark> Doe</span>
 * ```
 */
export const HighlightedText: React.FC<HighlightedTextProps> = ({
  text,
  highlightRanges = [],
  className,
  highlightClassName,
}) => {
  // Process and merge ranges
  const mergedRanges = useMemo(
    () => mergeAndSortRanges(highlightRanges, text.length),
    [highlightRanges, text.length]
  );

  // Split text into segments
  const segments = useMemo(
    () => splitIntoSegments(text, mergedRanges),
    [text, mergedRanges]
  );

  // Default highlight styling
  const defaultHighlightClass =
    'bg-warning-200 dark:bg-warning-800 rounded-sm px-0.5';

  return (
    <span className={className}>
      {segments.map((segment) => {
        // Use startPos as stable key - unique per segment position
        const key = `${segment.startPos}-${segment.isHighlighted ? 'h' : 't'}`;
        if (segment.isHighlighted) {
          return (
            <mark
              key={key}
              className={cn(defaultHighlightClass, highlightClassName)}
              role="mark"
            >
              {segment.text}
            </mark>
          );
        }
        return <React.Fragment key={key}>{segment.text}</React.Fragment>;
      })}
    </span>
  );
};

export default HighlightedText;
