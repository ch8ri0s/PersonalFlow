// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaPlus, FaMinus, FaExclamationCircle } from 'react-icons/fa';

// ============================================================================
// Types
// ============================================================================

export type DiffType = 'added' | 'removed' | 'modified' | 'unchanged';

export interface DiffHighlighterProps {
  /**
   * Type of difference
   */
  type: DiffType;

  /**
   * Value to display
   */
  value: any;

  /**
   * Optional label for the field
   */
  label?: string;

  /**
   * Show icon indicator (default: true)
   */
  showIcon?: boolean;

  /**
   * Compact mode (less padding, smaller text)
   */
  compact?: boolean;

  /**
   * Additional CSS classes
   */
  className?: string;
}

// ============================================================================
// Helpers
// ============================================================================

interface DiffStyles {
  bg: string;
  border: string;
  text: string;
  icon: React.ReactNode;
  iconBg: string;
  iconText: string;
}

const DIFF_STYLES: Record<DiffType, DiffStyles> = {
  added: {
    bg: 'bg-green-50',
    border: 'border-green-200',
    text: 'text-green-900',
    icon: <FaPlus className="h-3 w-3" />,
    iconBg: 'bg-green-100',
    iconText: 'text-green-800',
  },
  removed: {
    bg: 'bg-red-50',
    border: 'border-red-200',
    text: 'text-red-900',
    icon: <FaMinus className="h-3 w-3" />,
    iconBg: 'bg-red-100',
    iconText: 'text-red-800',
  },
  modified: {
    bg: 'bg-yellow-50',
    border: 'border-yellow-200',
    text: 'text-yellow-900',
    icon: <FaExclamationCircle className="h-3 w-3" />,
    iconBg: 'bg-yellow-100',
    iconText: 'text-yellow-800',
  },
  unchanged: {
    bg: 'bg-background',
    border: 'border-border',
    text: 'text-foreground',
    icon: null,
    iconBg: '',
    iconText: '',
  },
};

const formatValue = (val: any): string => {
  if (val === null || val === undefined || val === '') {
    return '(empty)';
  }
  if (typeof val === 'object') {
    return JSON.stringify(val, null, 2);
  }
  return String(val);
};

// ============================================================================
// Component
// ============================================================================

/**
 * DiffHighlighter - Accessible visual highlighting for entity field differences
 *
 * Features:
 * - Color coding + icon indicators (not just color for accessibility)
 * - Supports: added, removed, modified, unchanged
 * - Empty value handling
 * - Complex value formatting (objects, arrays)
 *
 * @example
 * ```tsx
 * <DiffHighlighter type="modified" value="John" label="First Name" />
 * <DiffHighlighter type="added" value="john@example.com" label="Email" />
 * <DiffHighlighter type="removed" value="555-1234" label="Phone" />
 * ```
 */
export const DiffHighlighter: React.FC<DiffHighlighterProps> = ({
  type,
  value,
  label,
  showIcon = true,
  compact = false,
  className = '',
}) => {
  const styles = DIFF_STYLES[type];
  const padding = compact ? 'p-2' : 'p-3';
  const textSize = compact ? 'text-sm' : 'text-base';
  const displayValue = formatValue(value);
  const isEmpty = value === null || value === undefined || value === '';

  return (
    <div
      className={`rounded-md border ${styles.bg} ${styles.border} ${padding} ${className}`}
    >
      <div className="flex items-start gap-2">
        {/* Icon Indicator */}
        {showIcon && styles.icon && (
          <div
            className={`flex h-5 w-5 items-center justify-center rounded-full ${styles.iconBg} ${styles.iconText} flex-shrink-0 mt-0.5`}
          >
            {styles.icon}
          </div>
        )}

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Label */}
          {label && (
            <div
              className={`font-medium mb-1 ${compact ? 'text-xs' : 'text-sm'}`}
            >
              {label}
            </div>
          )}

          {/* Value */}
          <div
            className={`${styles.text} ${textSize} ${
              isEmpty ? 'italic text-muted-foreground' : ''
            } ${typeof value === 'object' ? 'font-mono whitespace-pre-wrap' : ''}`}
          >
            {displayValue}
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// Diff Badge Component
// ============================================================================

export interface DiffBadgeProps {
  type: DiffType;
  label?: string;
}

/**
 * DiffBadge - Compact badge for showing diff status
 *
 * @example
 * ```tsx
 * <DiffBadge type="modified" label="Changed" />
 * <DiffBadge type="added" />
 * ```
 */
export const DiffBadge: React.FC<DiffBadgeProps> = ({ type, label }) => {
  const getBadgeStyles = () => {
    switch (type) {
      case 'added':
        return {
          bg: 'bg-green-100',
          text: 'text-green-800',
          icon: <FaPlus className="h-3 w-3" />,
          defaultLabel: 'Added',
        };
      case 'removed':
        return {
          bg: 'bg-red-100',
          text: 'text-red-800',
          icon: <FaMinus className="h-3 w-3" />,
          defaultLabel: 'Removed',
        };
      case 'modified':
        return {
          bg: 'bg-yellow-100',
          text: 'text-yellow-800',
          icon: <FaExclamationCircle className="h-3 w-3" />,
          defaultLabel: 'Modified',
        };
      case 'unchanged':
      default:
        return {
          bg: 'bg-gray-100',
          text: 'text-gray-800',
          icon: null,
          defaultLabel: 'Unchanged',
        };
    }
  };

  const styles = getBadgeStyles();
  const displayLabel = label || styles.defaultLabel;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${styles.bg} ${styles.text}`}
    >
      {styles.icon}
      {displayLabel}
    </span>
  );
};

// ============================================================================
// Inline Diff Component
// ============================================================================

export interface InlineDiffProps {
  /**
   * Old value (before change)
   */
  oldValue: any;

  /**
   * New value (after change)
   */
  newValue: any;

  /**
   * Optional label
   */
  label?: string;

  /**
   * Show both values side-by-side (default: true)
   */
  showBoth?: boolean;
}

/**
 * InlineDiff - Shows old vs new values inline
 *
 * @example
 * ```tsx
 * <InlineDiff
 *   label="Email"
 *   oldValue="old@example.com"
 *   newValue="new@example.com"
 * />
 * ```
 */
export const InlineDiff: React.FC<InlineDiffProps> = ({
  oldValue,
  newValue,
  label,
  showBoth = true,
}) => {
  const formatValue = (val: any): string => {
    if (val === null || val === undefined || val === '') {
      return '(empty)';
    }
    if (typeof val === 'object') {
      return JSON.stringify(val);
    }
    return String(val);
  };

  const oldFormatted = formatValue(oldValue);
  const newFormatted = formatValue(newValue);
  const hasChanged = oldFormatted !== newFormatted;

  if (!hasChanged && !showBoth) {
    return (
      <div className="text-sm">
        {label && <span className="font-medium mr-2">{label}:</span>}
        <span>{newFormatted}</span>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {label && <div className="text-sm font-medium">{label}</div>}
      <div className="flex items-center gap-3 text-sm">
        {/* Old Value */}
        <div className="flex items-center gap-2 flex-1">
          <FaMinus className="h-3 w-3 text-red-600 flex-shrink-0" />
          <span className="text-red-900 line-through">{oldFormatted}</span>
        </div>

        {/* Arrow */}
        <div className="text-muted-foreground">→</div>

        {/* New Value */}
        <div className="flex items-center gap-2 flex-1">
          <FaPlus className="h-3 w-3 text-green-600 flex-shrink-0" />
          <span className="text-green-900 font-medium">{newFormatted}</span>
        </div>
      </div>
    </div>
  );
};
