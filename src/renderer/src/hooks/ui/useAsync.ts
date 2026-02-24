// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useRef, useEffect } from 'react';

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
 * Custom hook for handling async operations with loading/error states.
 * Uses refs to store callbacks to avoid stale closure issues.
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
 */
export function useAsync<T, Args extends any[] = []>(
  asyncFunction: (...args: Args) => Promise<T>,
  options?: UseAsyncOptions<T>
): UseAsyncReturn<T, Args> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  // Use refs to store latest values - avoids stale closure issues
  const asyncFnRef = useRef(asyncFunction);
  const optionsRef = useRef(options);
  const mountedRef = useRef(true);

  // Keep refs up to date
  useEffect(() => {
    asyncFnRef.current = asyncFunction;
  }, [asyncFunction]);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  // Track mounted state to prevent state updates after unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleSuccess = useCallback((result: T) => {
    if (!mountedRef.current) return;
    setData(result);
    optionsRef.current?.onSuccess?.(result);
  }, []);

  const handleError = useCallback((err: unknown) => {
    const error = err instanceof Error ? err : new Error(String(err));
    if (!mountedRef.current) return;
    setError(error);
    optionsRef.current?.onError?.(error);
  }, []);

  const execute = useCallback(
    async (...args: Args) => {
      if (mountedRef.current) {
        setLoading(true);
        setError(null);
      }

      try {
        const result = await asyncFnRef.current(...args);
        handleSuccess(result);
      } catch (err) {
        handleError(err);
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    },
    [handleSuccess, handleError]
  );

  const reset = useCallback(() => {
    if (mountedRef.current) {
      setData(null);
      setError(null);
      setLoading(false);
    }
  }, []);

  return { execute, data, loading, error, reset };
}
