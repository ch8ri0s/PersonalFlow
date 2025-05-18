import React from 'react';

interface ConfidenceIndicatorProps {
  score: number; // 0-1
  size?: 'small' | 'medium' | 'large';
  showLabel?: boolean;
}

export const ConfidenceIndicator: React.FC<ConfidenceIndicatorProps> = ({
  score,
  size = 'medium',
  showLabel = true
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
      case 'small': return 'confidence-small';
      case 'large': return 'confidence-large';
      default: return '';
    }
  };
  
  return (
    <div className={`confidence-indicator ${getColor()} ${getSizeClass()}`}>
      <div className="confidence-bar-container">
        <div 
          className="confidence-bar" 
          style={{ width: `${normalizedScore * 100}%` }}
        ></div>
      </div>
      {showLabel && (
        <span className="confidence-label">
          {getLabel()} ({Math.round(normalizedScore * 100)}%)
        </span>
      )}
    </div>
  );
};