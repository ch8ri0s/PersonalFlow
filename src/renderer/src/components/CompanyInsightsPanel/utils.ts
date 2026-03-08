// SPDX-License-Identifier: EUPL-1.2
import type { CompanyInsight } from './types';

export const getInsightColor = (
  type: CompanyInsight['type'],
  priority: CompanyInsight['priority']
): string => {
  if (type === 'risk') return 'bg-error-100 text-error-700 border-error-300';
  if (priority === 'high') return 'bg-info-100 text-info-700 border-info-200';
  if (priority === 'medium')
    return 'bg-warning-100 text-warning-800 border-warning-200';
  return 'bg-muted text-foreground border-border';
};

export const getPriorityBadgeColor = (
  priority: CompanyInsight['priority']
): string => {
  switch (priority) {
    case 'high':
      return 'bg-error-100 text-error-700';
    case 'medium':
      return 'bg-warning-100 text-warning-800';
    case 'low':
      return 'bg-success-100 text-success-800';
  }
};
