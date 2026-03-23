// SPDX-License-Identifier: EUPL-1.2
/**
 * Extract error message from various error types
 */
export const extractErrorMessage = (err: unknown): string => {
  if (err instanceof Error) {
    return err.message;
  }
  return 'Unknown error occurred';
};

/**
 * Handle API response and extract data or error
 */
export const handleApiResponse = <T>(
  response: { success: boolean; data?: T; error?: string },
  errorMessage: string
): { data: T | null; error: string | null } => {
  if (response.success && response.data) {
    return { data: response.data, error: null };
  }

  const error = response.error || errorMessage;
  return { data: null, error };
};

/**
 * Extract history list data with safe defaults
 */
export interface HistoryListData {
  history: unknown[];
  totalCount: number;
  hasMore: boolean;
}

export const extractHistoryListData = (data: unknown): HistoryListData => {
  const typedData = data as {
    history?: unknown[];
    total_count?: number;
    has_more?: boolean;
  };
  return {
    history: typedData.history ?? [],
    totalCount: typedData.total_count ?? 0,
    hasMore: typedData.has_more ?? false,
  };
};

/**
 * Extract recent merges data as array
 */
export const extractRecentMergesData = (data: unknown): unknown[] => {
  if (Array.isArray(data)) {
    return data;
  }
  const typedData = data as { merges?: unknown[]; history?: unknown[] };
  return typedData.merges ?? typedData.history ?? [];
};
