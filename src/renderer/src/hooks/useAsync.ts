// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';

export interface UseAsyncOptions<T> {
  immediate?: boolean;
  onSuccess?: (data: T) => void;
  onError?: (error: Error) => void;
}

export interface UseAsyncReturn<T, Args extends any[]> {
  execute: (...args: Args) => Promise<void>;
  data: T | null;
  loading: boolean;
  error: Error | null;
  reset: () => void;
}

/**
 * Custom hook for handling async operations with loading/error states
 * Reduces boilerplate for API calls and async operations
 *
 * @param asyncFunction - The async function to execute
 * @param options - Configuration options
 * @returns Object with execute function, data, loading, error states, and reset function
 *
 * @example
 * const { execute: fetchUser, data: user, loading, error } = useAsync(
 *   async (userId: string) => {
 *     const response = await fetch(`/api/users/${userId}`)
 *     return response.json()
 *   },
 *   {
 *     onSuccess: (user) => console.log('User loaded:', user),
 *     onError: (error) => console.error('Failed to load user:', error)
 *   }
 * )
 *
 * // Later in your component:
 * <button onClick={() => execute('123')}>Load User</button>
 */
export function useAsync<T, Args extends any[] = []>(
  asyncFunction: (...args: Args) => Promise<T>,
  options?: UseAsyncOptions<T>
): UseAsyncReturn<T, Args> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const execute = useCallback(
    async (...args: Args) => {
      setLoading(true);
      setError(null);

      try {
        const result = await asyncFunction(...args);
        setData(result);
        options?.onSuccess?.(result);
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        setError(error);
        options?.onError?.(error);
      } finally {
        setLoading(false);
      }
    },
    [asyncFunction, options]
  );

  const reset = useCallback(() => {
    setData(null);
    setError(null);
    setLoading(false);
  }, []);

  return { execute, data, loading, error, reset };
}
