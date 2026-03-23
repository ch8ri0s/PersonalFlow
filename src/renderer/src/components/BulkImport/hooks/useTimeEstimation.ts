// SPDX-License-Identifier: EUPL-1.2
/**
 * useTimeEstimation Hook
 * Calculates elapsed time and estimated time remaining
 */

interface ImportProgress {
  total_rows: number;
  processed_rows: number;
}

export const formatElapsedTime = (ms: number): string => {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  if (minutes > 0) {
    return `${minutes}m ${remainingSeconds}s`;
  }
  return `${seconds}s`;
};

export const useTimeEstimation = (
  progress: ImportProgress | null,
  startTime: number | null
): string => {
  if (!progress || !startTime || progress.processed_rows === 0) {
    return 'Calculating...';
  }

  const elapsed = Date.now() - startTime;
  const rowsRemaining = progress.total_rows - progress.processed_rows;
  const avgTimePerRow = elapsed / progress.processed_rows;
  const estimatedMs = rowsRemaining * avgTimePerRow;

  return formatElapsedTime(estimatedMs);
};

export const getProgressPercentage = (
  progress: ImportProgress | null
): number => {
  if (!progress || progress.total_rows === 0) return 0;
  return Math.round((progress.processed_rows / progress.total_rows) * 100);
};
