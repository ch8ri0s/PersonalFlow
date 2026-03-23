// SPDX-License-Identifier: EUPL-1.2
/**
 * Custom error classes for the application
 */

export class ValidationError extends Error {
  details: Record<string, any>;

  /**
   * Creates a new ValidationError
   * @param message - Error message
   * @param details - Object with additional error details
   */
  constructor(message: string, details: Record<string, any> = {}) {
    super(message);
    this.name = 'ValidationError';
    this.details = details;

    // Fix prototype chain for ES5 compatibility
    Object.setPrototypeOf(this, ValidationError.prototype);
  }
}

export class DatabaseError extends Error {
  details: Record<string, any>;

  /**
   * Creates a new DatabaseError
   * @param message - Error message
   * @param details - Object with additional error details
   */
  constructor(message: string, details: Record<string, any> = {}) {
    super(message);
    this.name = 'DatabaseError';
    this.details = details;

    // Fix prototype chain for ES5 compatibility
    Object.setPrototypeOf(this, DatabaseError.prototype);
  }
}

export class ServiceError extends Error {
  public code?: string;
  public context?: Record<string, any>;

  constructor(message: string, code?: string, context?: Record<string, any>) {
    super(message);
    this.name = 'ServiceError';
    this.code = code;
    this.context = context;

    // Fix prototype chain for ES5 compatibility
    Object.setPrototypeOf(this, ServiceError.prototype);
  }
}

export class NetworkError extends Error {
  public statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = 'NetworkError';
    this.statusCode = statusCode;

    // Fix prototype chain for ES5 compatibility
    Object.setPrototypeOf(this, NetworkError.prototype);
  }
}

export class AuthenticationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthenticationError';

    // Fix prototype chain for ES5 compatibility
    Object.setPrototypeOf(this, AuthenticationError.prototype);
  }
}

export class SecurityError extends Error {
  public context?: Record<string, any>;

  constructor(message: string, context?: Record<string, any>) {
    super(message);
    this.name = 'SecurityError';
    this.context = context;

    // Fix prototype chain for ES5 compatibility
    Object.setPrototypeOf(this, SecurityError.prototype);
  }
}
