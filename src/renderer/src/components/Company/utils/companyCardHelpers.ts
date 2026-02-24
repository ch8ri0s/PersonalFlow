// SPDX-License-Identifier: EUPL-1.2
export const getFinancialHealthColor = (health?: string): string => {
  switch (health) {
    case 'strong':
      return 'bg-green-50 text-green-800';
    case 'moderate':
      return 'bg-yellow-50 text-yellow-800';
    case 'weak':
      return 'bg-red-50 text-red-800';
    default:
      return 'bg-muted text-muted-foreground';
  }
};

export const getTrendColor = (trend?: string): string => {
  switch (trend) {
    case 'growing':
      return 'text-green-600';
    case 'stable':
      return 'text-blue-primary';
    case 'declining':
      return 'text-red-600';
    default:
      return 'text-muted-foreground';
  }
};
