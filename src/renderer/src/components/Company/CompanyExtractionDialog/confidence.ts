// SPDX-License-Identifier: EUPL-1.2
export const getConfidenceColor = (score?: number): string => {
  if (!score) return 'bg-gray-500';
  if (score >= 0.8) return 'bg-success-600';
  if (score >= 0.6) return 'bg-warning-600';
  return 'bg-error-500';
};

export const getConfidenceLabel = (score?: number): string => {
  if (!score) return 'Unknown';
  if (score >= 0.8) return 'High';
  if (score >= 0.6) return 'Medium';
  return 'Low';
};
