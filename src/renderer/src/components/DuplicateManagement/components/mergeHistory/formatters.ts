// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaUndo, FaCheck } from 'react-icons/fa';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';

/**
 * Format a date string for display
 */
export const formatDate = (dateStr: string): string => {
  const date = new Date(dateStr);
  return date.toLocaleString();
};

/**
 * Get status badge configuration for a merge
 */
export const getStatusBadgeConfig = (
  merge: MergeHistory
): {
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  className: string;
} => {
  const baseClasses =
    'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium';

  if (merge.is_undone) {
    return {
      label: 'Undone',
      Icon: FaUndo,
      className: `${baseClasses} bg-gray-100 text-gray-800`,
    };
  }

  return {
    label: 'Completed',
    Icon: FaCheck,
    className: `${baseClasses} bg-success-100 text-success-800`,
  };
};

/**
 * Get strategy badge configuration
 */
export const getStrategyBadgeConfig = (
  strategy: string
): { label: string; className: string } => {
  const baseClasses =
    'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium';

  const strategyConfig: Record<string, { bg: string; label: string }> = {
    manual: { bg: 'bg-info-100 text-info-700', label: 'Manual' },
    auto: { bg: 'bg-purple-100 text-purple-800', label: 'Automatic' },
    ai_assisted: { bg: 'bg-indigo-100 text-indigo-800', label: 'AI Assisted' },
  };

  const config = strategyConfig[strategy] || {
    bg: 'bg-gray-100 text-gray-800',
    label: strategy,
  };

  return {
    label: config.label,
    className: `${baseClasses} ${config.bg}`,
  };
};

/**
 * Format a list of strings for display with ellipsis for long lists
 */
export const formatListWithEllipsis = (
  items: string[],
  maxDisplay: number = 3
): string => {
  const displayed = items.slice(0, maxDisplay).join(', ');
  const remaining = items.length - maxDisplay;

  if (remaining > 0) {
    return `${displayed} +${remaining} more`;
  }

  return displayed;
};

/** @deprecated Use formatListWithEllipsis */
export const formatEntityNames = formatListWithEllipsis;
