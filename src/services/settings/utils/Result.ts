import { SettingsError, SettingsErrorCode } from '../errors/SettingsErrors';
import { ServiceResult } from '../../../types/services';

/**
 * Modern Result pattern for error handling
 * Inspired by Rust's Result<T, E> and functional programming patterns
 */

export type Result<T, E = SettingsError> = Success<T> | Failure<E>;

export class Success<T> {
  readonly success = true;
  readonly failure = false;

  constructor(public readonly data: T) {}

  map<U>(fn: (data: T) => U): Result<U, never> {
    return new Success(fn(this.data));
  }

  flatMap<U, E>(fn: (data: T) => Result<U, E>): Result<U, E> {
    return fn(this.data);
  }

  mapError<E2>(_fn: (error: any) => E2): Result<T, E2> {
    return new Success(this.data);
  }

  unwrap(): T {
    return this.data;
  }

  unwrapOr(_defaultValue: T): T {
    return this.data;
  }

  unwrapOrElse(_fn: (error: any) => T): T {
    return this.data;
  }

  match<U>(onSuccess: (data: T) => U, _onFailure: (error: any) => U): U {
    return onSuccess(this.data);
  }
}

export class Failure<E = SettingsError> {
  readonly success = false;
  readonly failure = true;

  constructor(public readonly error: E) {}

  map<U>(_fn: (data: any) => U): Result<U, E> {
    return new Failure(this.error);
  }

  flatMap<U, E2>(_fn: (data: any) => Result<U, E2>): Result<U, E> {
    return new Failure(this.error);
  }

  mapError<E2>(fn: (error: E) => E2): Result<any, E2> {
    return new Failure(fn(this.error));
  }

  unwrap(): never {
    throw this.error;
  }

  unwrapOr<T>(defaultValue: T): T {
    return defaultValue;
  }

  unwrapOrElse<T>(fn: (error: E) => T): T {
    return fn(this.error);
  }

  match<U>(_onSuccess: (data: any) => U, onFailure: (error: E) => U): U {
    return onFailure(this.error);
  }
}

/**
 * Factory functions for creating Results
 */
export const ResultFactory = {
  success<T>(data: T): Success<T> {
    return new Success(data);
  },

  failure<E = SettingsError>(error: E): Failure<E> {
    return new Failure(error);
  },

  /**
   * Wrap a function that might throw into a Result
   */
  try<T>(fn: () => T): Result<T, SettingsError> {
    try {
      return ResultFactory.success(fn());
    } catch (error) {
      if (error instanceof SettingsError) {
        return ResultFactory.failure(error);
      }
      return ResultFactory.failure(new SettingsError(
        SettingsErrorCode.UNKNOWN_ERROR,
        error instanceof Error ? error.message : String(error),
        { operation: 'try_wrapper' },
        { cause: error instanceof Error ? error : undefined }
      ));
    }
  },

  /**
   * Wrap an async function that might throw into a Result
   */
  async tryAsync<T>(fn: () => Promise<T>): Promise<Result<T, SettingsError>> {
    try {
      const data = await fn();
      return ResultFactory.success(data);
    } catch (error) {
      if (error instanceof SettingsError) {
        return ResultFactory.failure(error);
      }
      return ResultFactory.failure(new SettingsError(
        SettingsErrorCode.UNKNOWN_ERROR,
        error instanceof Error ? error.message : String(error),
        { operation: 'try_async_wrapper' },
        { cause: error instanceof Error ? error : undefined }
      ));
    }
  },

  /**
   * Combine multiple Results - all must succeed
   */
  all<T extends readonly unknown[]>(
    results: { [K in keyof T]: Result<T[K], SettingsError> }
  ): Result<T, SettingsError> {
    const values: unknown[] = [];
    
    for (const result of results) {
      if (result.failure) {
        return result as Result<T, SettingsError>;
      }
      if (result.success) {
        values.push(result.data);
      }
    }
    
    return ResultFactory.success(values as unknown as T);
  },

  /**
   * Return the first successful Result
   */
  any<T>(results: Result<T, SettingsError>[]): Result<T, SettingsError> {
    const errors: SettingsError[] = [];
    
    for (const result of results) {
      if (result.success) {
        return result;
      }
      if (result.failure) {
        errors.push(result.error);
      }
    }
    
    // If all failed, return the first error
    return ResultFactory.failure(errors[0] || new SettingsError(
      SettingsErrorCode.UNKNOWN_ERROR,
      'All operations failed',
      { operation: 'any_combinator' }
    ));
  },

  /**
   * Convert a Promise<T> to Promise<Result<T, SettingsError>>
   */
  async fromPromise<T>(promise: Promise<T>): Promise<Result<T, SettingsError>> {
    return ResultFactory.tryAsync(() => promise);
  },

  /**
   * Convert existing ServiceResult to modern Result
   */
  fromServiceResult<T>(serviceResult: ServiceResult<T>): Result<T, SettingsError> {
    if (serviceResult.success && serviceResult.data !== undefined) {
      return ResultFactory.success(serviceResult.data);
    }
    
    return ResultFactory.failure(new SettingsError(
      SettingsErrorCode.UNKNOWN_ERROR,
      serviceResult.error || serviceResult.message || 'Operation failed',
      { 
        operation: 'legacy_conversion',
        metadata: { 
          code: serviceResult.code,
          message: serviceResult.message 
        }
      }
    ));
  },

  /**
   * Convert Result to existing ServiceResult format for backward compatibility
   */
  toServiceResult<T>(result: Result<T, SettingsError>): ServiceResult<T> {
    if (result.success) {
      return { 
        success: true, 
        data: result.data,
        message: 'Operation completed successfully'
      };
    }
    
    if (result.failure) {
      const error = result.error;
      return { 
        success: false, 
        error: error instanceof SettingsError ? error.getUserMessage() : String(error),
        message: error instanceof SettingsError ? error.message : String(error),
        code: error instanceof SettingsError ? this.mapErrorCodeToNumber(error.code) : 500
      };
    }
    
    // Should never reach here, but TypeScript safety
    return {
      success: false,
      error: 'Unknown error state',
      message: 'Unknown error state'
    };
  },

  /**
   * Map SettingsErrorCode to numeric codes for ServiceResult compatibility
   */
  mapErrorCodeToNumber(code: SettingsErrorCode): number {
    const codeMap: Record<SettingsErrorCode, number> = {
      [SettingsErrorCode.DATABASE_NOT_AVAILABLE]: 503,
      [SettingsErrorCode.DATABASE_CONNECTION_FAILED]: 503,
      [SettingsErrorCode.DATABASE_OPERATION_FAILED]: 500,
      [SettingsErrorCode.DATABASE_INITIALIZATION_FAILED]: 500,
      [SettingsErrorCode.VALIDATION_FAILED]: 400,
      [SettingsErrorCode.INVALID_SETTING_KEY]: 400,
      [SettingsErrorCode.INVALID_SETTING_VALUE]: 400,
      [SettingsErrorCode.REQUIRED_SETTING_MISSING]: 400,
      [SettingsErrorCode.ENCRYPTION_FAILED]: 500,
      [SettingsErrorCode.DECRYPTION_FAILED]: 500,
      [SettingsErrorCode.ENCRYPTION_KEY_MISSING]: 500,
      [SettingsErrorCode.STORAGE_READ_FAILED]: 500,
      [SettingsErrorCode.STORAGE_WRITE_FAILED]: 500,
      [SettingsErrorCode.STORAGE_DELETE_FAILED]: 500,
      [SettingsErrorCode.SERVICE_NOT_INITIALIZED]: 503,
      [SettingsErrorCode.SERVICE_ALREADY_INITIALIZING]: 409,
      [SettingsErrorCode.SERVICE_SHUTDOWN_FAILED]: 500,
      [SettingsErrorCode.INVALID_CONFIGURATION]: 400,
      [SettingsErrorCode.MISSING_REQUIRED_DEPENDENCY]: 503,
      [SettingsErrorCode.MIGRATION_FAILED]: 500,
      [SettingsErrorCode.BACKUP_CREATION_FAILED]: 500,
      [SettingsErrorCode.UNKNOWN_ERROR]: 500,
      [SettingsErrorCode.OPERATION_TIMEOUT]: 408,
    };
    return codeMap[code] ?? 500;
  },
};

/**
 * Utility types for working with Results
 */
export type UnwrapResult<T> = T extends Result<infer U, any> ? U : never;
export type UnwrapResultError<T> = T extends Result<any, infer E> ? E : never;

/**
 * Helper functions for common Result patterns
 */
export const ResultHelpers = {
  /**
   * Chain multiple async operations that return Results
   */
  async chain<A, B, C>(
    initialResult: Result<A, SettingsError>,
    fn1: (a: A) => Promise<Result<B, SettingsError>>,
    fn2: (b: B) => Promise<Result<C, SettingsError>>
  ): Promise<Result<C, SettingsError>> {
    if (initialResult.failure) {
      return initialResult as Result<C, SettingsError>;
    }

    if (initialResult.success) {
      const result1 = await fn1(initialResult.data);
      if (result1.failure) {
        return result1 as Result<C, SettingsError>;
      }
      
      if (result1.success) {
        return fn2(result1.data);
      }
    }
    
    // Fallback - should never reach here
    return ResultFactory.failure(new SettingsError(
      SettingsErrorCode.UNKNOWN_ERROR,
      'Unexpected chain state'
    ));
  },

  /**
   * Retry a function that returns a Result
   */
  async retry<T>(
    fn: () => Promise<Result<T, SettingsError>>,
    attempts: number = 3,
    delay: number = 1000
  ): Promise<Result<T, SettingsError>> {
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const result = await fn();
      
      if (result.success) {
        return result;
      }
      
      // Only retry if the error is retryable and we have attempts left
      if (result.failure &&
          result.error instanceof SettingsError && 
          result.error.isRetryable && 
          attempt < attempts) {
        await new Promise(resolve => setTimeout(resolve, delay * attempt));
        continue;
      }
      
      return result;
    }
    
    return ResultFactory.failure(new SettingsError(
      SettingsErrorCode.OPERATION_TIMEOUT,
      `Operation failed after ${attempts} attempts`,
      { operation: 'retry', metadata: { attempts, delay } }
    ));
  },

  /**
   * Execute a function with timeout
   */
  async withTimeout<T>(
    fn: () => Promise<Result<T, SettingsError>>,
    timeoutMs: number
  ): Promise<Result<T, SettingsError>> {
    return Promise.race([
      fn(),
      new Promise<Result<T, SettingsError>>(resolve => {
        setTimeout(() => {
          resolve(ResultFactory.failure(new SettingsError(
            SettingsErrorCode.OPERATION_TIMEOUT,
            `Operation timed out after ${timeoutMs}ms`,
            { operation: 'timeout', metadata: { timeoutMs } }
          )));
        }, timeoutMs);
      })
    ]);
  },

  /**
   * Convert multiple Results to a single Result with array data
   */
  collect<T>(results: Result<T, SettingsError>[]): Result<T[], SettingsError> {
    const successes: T[] = [];
    
    for (const result of results) {
      if (result.failure) {
        return result as Result<T[], SettingsError>;
      }
      if (result.success) {
        successes.push(result.data);
      }
    }
    
    return ResultFactory.success(successes);
  },
};