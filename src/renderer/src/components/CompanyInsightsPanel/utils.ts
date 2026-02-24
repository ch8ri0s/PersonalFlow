// SPDX-License-Identifier: EUPL-1.2
import type { CompanyInsight } from './types';

export const getInsightColor = (
  type: CompanyInsight['type'],
  priority: CompanyInsight['priority']
): string => {
  if (type === 'risk') return 'bg-red-100 text-red-800 border-red-200';
  if (priority === 'high') return 'bg-blue-100 text-blue-800 border-blue-200';
  if (priority === 'medium')
    return 'bg-yellow-100 text-yellow-800 border-yellow-200';
  return 'bg-muted text-foreground border-border';
};

export const getPriorityBadgeColor = (
  priority: CompanyInsight['priority']
): string => {
  switch (priority) {
    case 'high':
      return 'bg-red-100 text-red-800';
    case 'medium':
      return 'bg-yellow-100 text-yellow-800';
    case 'low':
      return 'bg-green-100 text-green-800';
  }
};
