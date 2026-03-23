// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Check } from 'lucide-react';

export const useConfidenceBadge = () => {
  const getConfidenceBadge = (confidence: number): React.ReactNode => {
    if (confidence >= 90) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-success-600/10 text-success-700 dark:text-success-400 border border-success-600/30">
          <Check className="w-3 h-3 mr-1" />
          High
        </span>
      );
    }

    if (confidence >= 70) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-warning-600/10 text-warning-600 dark:text-warning-400 border border-warning-600/30">
          Medium
        </span>
      );
    }

    if (confidence > 0) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-orange-500/10 text-orange-700 dark:text-orange-400 border border-orange-500/30">
          Low
        </span>
      );
    }

    return null;
  };

  return { getConfidenceBadge };
};
