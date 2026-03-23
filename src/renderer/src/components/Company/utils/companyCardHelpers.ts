// SPDX-License-Identifier: EUPL-1.2
export const getFinancialHealthColor = (health?: string): string => {
  switch (health) {
    case 'strong':
      return 'bg-success-50 text-success-800';
    case 'moderate':
      return 'bg-warning-50 text-warning-800';
    case 'weak':
      return 'bg-error-50 text-error-700';
    default:
      return 'bg-muted text-muted-foreground';
  }
};

export const getTrendColor = (trend?: string): string => {
  switch (trend) {
    case 'growing':
      return 'text-success-600';
    case 'stable':
      return 'text-action-primary';
    case 'declining':
      return 'text-error-600';
    default:
      return 'text-muted-foreground';
  }
};
