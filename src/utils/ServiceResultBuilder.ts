// SPDX-License-Identifier: EUPL-1.2
/**
 * Service result type (defined inline to avoid circular dependency)
 */
export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  code?: number | string;
  metadata?: Record<string, any>;
  /**
   * Structured failure detail for the caller — shape depends on `code` (e.g.
   * the stored relation for `DUPLICATE_RELATION`, a `string[]` for the IPC
   * factory's `VALIDATION_ERROR`). Narrow before use.
   */
  details?: unknown;
}

/**
 * Utility class for building consistent ServiceResult objects
 * Reduces code duplication and ensures standardized error handling
 */
export class ServiceResultBuilder {
  /**
   * Create a successful ServiceResult
   */
  static success<T>(data: T): ServiceResult<T> {
    return {
      success: true,
      data,
    };
  }

  /**
   * Create a failed ServiceResult with error message
   */
  static error<T>(error: string): ServiceResult<T> {
    return {
      success: false,
      error,
    };
  }

  /**
   * Create a ServiceResult from a validation result
   */
  static fromValidation<T>(_validationResult: {
    success: boolean;
    error?: string;
  }): ServiceResult<T> {
    if (_validationResult.success) {
      throw new Error(
        'Cannot create error ServiceResult from successful validation'
      );
    }
    return {
      success: false,
      error: _validationResult.error || 'Validation failed',
    };
  }

  /**
   * Transform a ServiceResult from one type to another
   */
  static transform<T, U>(
    sourceResult: ServiceResult<T>,
    transformer: (_data: T) => U
  ): ServiceResult<U> {
    if (!sourceResult.success) {
      return {
        success: false,
        error: sourceResult.error,
      };
    }

    try {
      return this.success(transformer(sourceResult.data!));
    } catch (error) {
      return this.error(
        error instanceof Error ? error.message : 'Transformation failed'
      );
    }
  }

  /**
   * Chain multiple ServiceResult operations
   */
  static chain<T, U>(
    sourceResult: ServiceResult<T>,
    chainFn: (data: T) => ServiceResult<U>
  ): ServiceResult<U> {
    if (!sourceResult.success) {
      return {
        success: false,
        error: sourceResult.error,
      };
    }

    return chainFn(sourceResult.data!);
  }

  /**
   * Create error result from caught exception
   */
  static fromError<T>(
    error: unknown,
    defaultMessage = 'Operation failed'
  ): ServiceResult<T> {
    const message = error instanceof Error ? error.message : defaultMessage;
    return this.error(message);
  }

  /**
   * Create validation error result
   */
  static validationError<T>(errors: string[]): ServiceResult<T> {
    return {
      success: false,
      error: `Validation failed: ${errors.join(', ')}`,
    };
  }
}
