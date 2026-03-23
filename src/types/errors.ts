// SPDX-License-Identifier: EUPL-1.2
/**
 * TypeScript definitions for error-related types
 */

export interface ErrorDetails {
  message: string;
  code?: string | number;
  stack?: string;
  cause?: Error | any;
  context?: Record<string, any>;
  timestamp?: string;
}

export interface ErrorResponse {
  success: false;
  error: ErrorDetails;
}

export interface ValidationErrorDetails extends ErrorDetails {
  validationErrors?: Record<string, string>;
  field?: string;
  value?: any;
}

export interface DatabaseErrorDetails extends ErrorDetails {
  query?: string;
  params?: any[];
  table?: string;
}

export interface ServiceErrorDetails extends ErrorDetails {
  service: string;
  operation: string;
  data?: Record<string, any>;
}

export interface NetworkErrorDetails extends ErrorDetails {
  statusCode?: number;
  url?: string;
  method?: string;
  response?: any;
}

export interface AuthenticationErrorDetails extends ErrorDetails {
  userId?: string;
  operation?: string;
  requiredPermissions?: string[];
}
