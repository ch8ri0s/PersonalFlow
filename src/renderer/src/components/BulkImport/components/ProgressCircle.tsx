// SPDX-License-Identifier: EUPL-1.2
/**
 * Progress Circle Component
 * Circular progress indicator with percentage display
 */

import React from 'react';

interface ProgressCircleProps {
  percentage: number;
  'data-testid'?: string;
}

export const ProgressCircle: React.FC<ProgressCircleProps> = ({
  percentage,
  'data-testid': dataTestId,
}) => {
  const radius = 40;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="relative inline-block" data-testid={dataTestId}>
      <div className="w-24 h-24 mx-auto">
        <svg className="transform -rotate-90 w-24 h-24">
          <circle
            cx="48"
            cy="48"
            r={radius}
            stroke="currentColor"
            strokeWidth="8"
            fill="transparent"
            className="text-muted"
          />
          <circle
            cx="48"
            cy="48"
            r={radius}
            stroke="currentColor"
            strokeWidth="8"
            fill="transparent"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - percentage / 100)}
            className="text-primary transition-all duration-300"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-2xl font-bold text-foreground">
            {percentage}%
          </span>
        </div>
      </div>
    </div>
  );
};
