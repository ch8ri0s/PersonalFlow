// SPDX-License-Identifier: EUPL-1.2
export const getProgressMessage = (progress: number): string => {
  if (progress < 20) return 'Initializing...';
  if (progress < 60) return 'Processing companies...';
  if (progress < 90) return 'Analyzing relationships...';
  return 'Finalizing...';
};

export const shouldShowTimeMessage = (progress: number): boolean => {
  return progress > 0 && progress < 100;
};
