// SPDX-License-Identifier: EUPL-1.2
/**
 * Health Dashboard Helper Functions
 */

export interface HealthColorConfig {
  bg: string;
  text: string;
  border: string;
}

/**
 * Get health score color based on score value
 */
export function getHealthColor(score: number): HealthColorConfig {
  if (score >= 90)
    return {
      bg: 'bg-success-100',
      text: 'text-success-800',
      border: 'border-success-200',
    };
  if (score >= 80)
    return {
      bg: 'bg-info-100',
      text: 'text-info-700',
      border: 'border-info-200',
    };
  if (score >= 70)
    return {
      bg: 'bg-warning-100',
      text: 'text-warning-800',
      border: 'border-warning-200',
    };
  if (score >= 60)
    return {
      bg: 'bg-orange-100',
      text: 'text-orange-800',
      border: 'border-orange-200',
    };
  return {
    bg: 'bg-error-100',
    text: 'text-error-700',
    border: 'border-error-300',
  };
}

/**
 * Get trend display configuration
 */
export function getTrendDisplay(direction: string, significance: string) {
  const isMajor = significance === 'major';

  if (direction === 'up') {
    return {
      color: isMajor ? 'text-success-600' : 'text-success-600',
      iconType: 'up',
    };
  } else if (direction === 'down') {
    return {
      color: isMajor ? 'text-error-600' : 'text-error-500',
      iconType: 'down',
    };
  } else {
    return {
      color: 'text-gray-500',
      iconType: 'stable',
    };
  }
}

/**
 * Get priority color for recommendations
 */
export function getPriorityColor(priority: string): string {
  switch (priority) {
    case 'high':
      return 'bg-error-100 text-error-700';
    case 'medium':
      return 'bg-warning-100 text-warning-800';
    case 'low':
      return 'bg-info-100 text-info-700';
    default:
      return 'bg-gray-100 text-gray-600';
  }
}
