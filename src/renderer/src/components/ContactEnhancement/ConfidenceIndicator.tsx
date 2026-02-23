// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface ConfidenceIndicatorProps {
  score: number; // 0-1
  size?: 'small' | 'medium' | 'large';
  showLabel?: boolean;
  'data-testid'?: string;
}

export const ConfidenceIndicator: React.FC<ConfidenceIndicatorProps> = ({
  score,
  size = 'medium',
  showLabel = true,
  'data-testid': dataTestId,
}) => {
  // Ensure score is between 0 and 1
  const normalizedScore = Math.max(0, Math.min(1, score));

  // Get color based on score
  const getColor = () => {
    if (normalizedScore >= 0.8) return 'high';
    if (normalizedScore >= 0.5) return 'medium';
    return 'low';
  };

  // Get label text
  const getLabel = () => {
    if (normalizedScore >= 0.8) return 'High confidence';
    if (normalizedScore >= 0.5) return 'Medium confidence';
    return 'Low confidence';
  };

  // Size classes
  const getSizeClass = () => {
    switch (size) {
      case 'small':
        return 'confidence-small';
      case 'large':
        return 'confidence-large';
      default:
        return '';
    }
  };

  return (
    <div
      data-testid={dataTestId || 'confidence-indicator'}
      className={`confidence-indicator ${getColor()} ${getSizeClass()}`}
    >
      <div
        data-testid={
          dataTestId
            ? `${dataTestId}-bar-container`
            : 'confidence-indicator-bar-container'
        }
        className="confidence-bar-container"
      >
        <div
          data-testid={
            dataTestId ? `${dataTestId}-bar` : 'confidence-indicator-bar'
          }
          className="confidence-bar"
          style={{ width: `${normalizedScore * 100}%` }}
        ></div>
      </div>
      {showLabel && (
        <span
          data-testid={
            dataTestId ? `${dataTestId}-label` : 'confidence-indicator-label'
          }
          className="confidence-label"
        >
          {getLabel()} ({Math.round(normalizedScore * 100)}%)
        </span>
      )}
    </div>
  );
};
