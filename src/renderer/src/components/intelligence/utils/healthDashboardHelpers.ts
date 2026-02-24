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
      bg: 'bg-green-100',
      text: 'text-green-800',
      border: 'border-green-200',
    };
  if (score >= 80)
    return {
      bg: 'bg-blue-100',
      text: 'text-blue-800',
      border: 'border-blue-200',
    };
  if (score >= 70)
    return {
      bg: 'bg-amber-100',
      text: 'text-amber-800',
      border: 'border-amber-200',
    };
  if (score >= 60)
    return {
      bg: 'bg-orange-100',
      text: 'text-orange-800',
      border: 'border-orange-200',
    };
  return { bg: 'bg-red-100', text: 'text-red-800', border: 'border-red-200' };
}

/**
 * Get trend display configuration
 */
export function getTrendDisplay(direction: string, significance: string) {
  const isMajor = significance === 'major';

  if (direction === 'up') {
    return {
      color: isMajor ? 'text-green-600' : 'text-green-500',
      iconType: 'up',
    };
  } else if (direction === 'down') {
    return {
      color: isMajor ? 'text-red-600' : 'text-red-500',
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
      return 'bg-red-100 text-red-800';
    case 'medium':
      return 'bg-amber-100 text-amber-800';
    case 'low':
      return 'bg-blue-100 text-blue-800';
    default:
      return 'bg-gray-100 text-gray-600';
  }
}
