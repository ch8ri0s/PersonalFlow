// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Tags, Target, Building, Users } from 'lucide-react';

/**
 * Returns the appropriate icon for a tag category.
 */
export function getCategoryIcon(category: string): React.ReactElement {
  switch (category) {
    case 'skill':
      return <Target className="h-3 w-3" />;
    case 'industry':
      return <Building className="h-3 w-3" />;
    case 'role':
    case 'relationship':
      return <Users className="h-3 w-3" />;
    default:
      return <Tags className="h-3 w-3" />;
  }
}

/**
 * Returns Tailwind classes for a confidence score badge.
 */
export function getConfidenceColor(score: number): string {
  if (score >= 0.8) return 'bg-success-100 text-success-800';
  if (score >= 0.6) return 'bg-info-100 text-info-700';
  if (score >= 0.4) return 'bg-warning-100 text-warning-800';
  return 'bg-gray-100 text-gray-600';
}
