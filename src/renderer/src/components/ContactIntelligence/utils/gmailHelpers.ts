// SPDX-License-Identifier: EUPL-1.2
export const formatDate = (date: Date): string => {
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

export const formatFrequency = (frequency: number, source: string): string => {
  if (source === 'gmail') {
    return `${frequency} email${frequency !== 1 ? 's' : ''}`;
  }
  return `${frequency} interaction${frequency !== 1 ? 's' : ''}`;
};

export const getRelevanceScoreClass = (score?: number): string => {
  if (!score) return '';
  if (score >= 0.7) return 'high';
  if (score >= 0.4) return 'medium';
  return 'low';
};

export const formatRelevanceScore = (score?: number): string | null => {
  if (!score) return null;
  return `${Math.round(score * 100)}% relevant`;
};
