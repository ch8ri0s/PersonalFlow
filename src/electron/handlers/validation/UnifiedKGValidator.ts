/**
 * Comprehensive input validation for Unified Knowledge Graph operations
 * 
 * Provides type-safe validation for all KG queries and subscription operations
 * with detailed error reporting and security-focused input sanitization.
 */

import { EntityType, QueryOperation, UnifiedQuery } from '../unifiedKGHandler';

/**
 * Validation error interface
 */
export interface ValidationError {
  field: string;
  message: string;
  received?: any;
}

/**
 * Validation result interface
 */
export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
}

/**
 * Comprehensive validation utilities for unified KG operations
 */
export class UnifiedKGValidator {
  private static readonly VALID_ENTITY_TYPES: EntityType[] = [
    'contact', 'company', 'interaction', 'entity', 'observation', 'relation'
  ];
  
  private static readonly VALID_OPERATIONS: QueryOperation[] = [
    'get', 'create', 'update', 'delete', 'search'
  ];

  private static readonly VALID_SORT_DIRECTIONS = ['asc', 'desc'];
  private static readonly MAX_LIMIT = 1000;
  private static readonly MAX_SUBSCRIBER_ID_LENGTH = 100;
  private static readonly MIN_SUBSCRIBER_ID_LENGTH = 3;

  /**
   * Validate a unified query object
   */
  static validateQuery(query: any): ValidationResult {
    const errors: ValidationError[] = [];

    // Check if query exists and is an object
    if (!query || typeof query !== 'object' || Array.isArray(query)) {
      errors.push({
        field: 'query',
        message: 'Query must be a non-null object',
        received: typeof query
      });
      return { isValid: false, errors };
    }

    // Validate entityType
    if (!query.entityType) {
      errors.push({
        field: 'entityType',
        message: 'Entity type is required',
        received: query.entityType
      });
    } else if (!this.VALID_ENTITY_TYPES.includes(query.entityType)) {
      errors.push({
        field: 'entityType',
        message: `Invalid entity type. Must be one of: ${this.VALID_ENTITY_TYPES.join(', ')}`,
        received: query.entityType
      });
    }

    // Validate operation
    if (!query.operation) {
      errors.push({
        field: 'operation',
        message: 'Operation is required',
        received: query.operation
      });
    } else if (!this.VALID_OPERATIONS.includes(query.operation)) {
      errors.push({
        field: 'operation',
        message: `Invalid operation. Must be one of: ${this.VALID_OPERATIONS.join(', ')}`,
        received: query.operation
      });
    }

    // Operation-specific validation
    if (query.operation && query.entityType) {
      const operationErrors = this.validateOperationSpecific(query);
      errors.push(...operationErrors);
    }

    // Validate optional fields
    const optionalFieldErrors = this.validateOptionalFields(query);
    errors.push(...optionalFieldErrors);

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Validate operation-specific requirements
   */
  private static validateOperationSpecific(query: any): ValidationError[] {
    const errors: ValidationError[] = [];

    switch (query.operation) {
      case 'get':
        // ID is optional for get (can fetch all or by filters)
        if (query.id !== undefined && typeof query.id !== 'string') {
          errors.push({
            field: 'id',
            message: 'ID must be a string when provided',
            received: typeof query.id
          });
        }
        break;

      case 'update':
      case 'delete':
        // ID is required for update and delete
        if (!query.id || typeof query.id !== 'string') {
          errors.push({
            field: 'id',
            message: `ID is required for ${query.operation} operation and must be a string`,
            received: query.id
          });
        }
        if (query.operation === 'update' && !query.data) {
          errors.push({
            field: 'data',
            message: 'Data is required for update operation',
            received: query.data
          });
        }
        break;

      case 'create':
        // Data is required for create
        if (!query.data) {
          errors.push({
            field: 'data',
            message: 'Data is required for create operation',
            received: query.data
          });
        }
        break;

      case 'search':
        // Search term is required for search
        if (!query.searchTerm || typeof query.searchTerm !== 'string') {
          errors.push({
            field: 'searchTerm',
            message: 'Search term is required for search operation and must be a string',
            received: query.searchTerm
          });
        }
        break;
    }

    return errors;
  }

  /**
   * Validate optional fields when present
   */
  private static validateOptionalFields(query: any): ValidationError[] {
    const errors: ValidationError[] = [];

    // Validate filters
    if (query.filters !== undefined) {
      if (typeof query.filters !== 'object' || Array.isArray(query.filters) || query.filters === null) {
        errors.push({
          field: 'filters',
          message: 'Filters must be an object when provided',
          received: typeof query.filters
        });
      }
    }

    // Validate relations
    if (query.relations !== undefined) {
      if (!Array.isArray(query.relations)) {
        errors.push({
          field: 'relations',
          message: 'Relations must be an array when provided',
          received: typeof query.relations
        });
      } else if (!query.relations.every(rel => typeof rel === 'string')) {
        errors.push({
          field: 'relations',
          message: 'All relation items must be strings',
          received: 'mixed types'
        });
      }
    }

    // Validate sort
    if (query.sort !== undefined) {
      if (!Array.isArray(query.sort)) {
        errors.push({
          field: 'sort',
          message: 'Sort must be an array when provided',
          received: typeof query.sort
        });
      } else {
        query.sort.forEach((sortItem: any, index: number) => {
          if (!sortItem || typeof sortItem !== 'object') {
            errors.push({
              field: `sort[${index}]`,
              message: 'Sort item must be an object',
              received: typeof sortItem
            });
          } else {
            if (!sortItem.field || typeof sortItem.field !== 'string') {
              errors.push({
                field: `sort[${index}].field`,
                message: 'Sort field is required and must be a string',
                received: sortItem.field
              });
            }
            if (!sortItem.direction || !this.VALID_SORT_DIRECTIONS.includes(sortItem.direction)) {
              errors.push({
                field: `sort[${index}].direction`,
                message: `Sort direction must be one of: ${this.VALID_SORT_DIRECTIONS.join(', ')}`,
                received: sortItem.direction
              });
            }
          }
        });
      }
    }

    // Validate numeric fields
    if (query.limit !== undefined) {
      if (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > this.MAX_LIMIT) {
        errors.push({
          field: 'limit',
          message: `Limit must be an integer between 1 and ${this.MAX_LIMIT}`,
          received: query.limit
        });
      }
    }

    if (query.offset !== undefined) {
      if (!Number.isInteger(query.offset) || query.offset < 0) {
        errors.push({
          field: 'offset',
          message: 'Offset must be a non-negative integer',
          received: query.offset
        });
      }
    }

    return errors;
  }

  /**
   * Validate subscription parameters
   */
  static validateSubscription(params: any): ValidationResult {
    const errors: ValidationError[] = [];

    if (!params || typeof params !== 'object') {
      errors.push({
        field: 'params',
        message: 'Parameters must be an object',
        received: typeof params
      });
      return { isValid: false, errors };
    }

    // Validate entityType
    if (!params.entityType) {
      errors.push({
        field: 'entityType',
        message: 'Entity type is required',
        received: params.entityType
      });
    } else if (!this.VALID_ENTITY_TYPES.includes(params.entityType)) {
      errors.push({
        field: 'entityType',
        message: `Invalid entity type. Must be one of: ${this.VALID_ENTITY_TYPES.join(', ')}`,
        received: params.entityType
      });
    }

    // Validate subscriberId
    if (!params.subscriberId || typeof params.subscriberId !== 'string') {
      errors.push({
        field: 'subscriberId',
        message: 'Subscriber ID is required and must be a string',
        received: params.subscriberId
      });
    } else if (params.subscriberId.length < this.MIN_SUBSCRIBER_ID_LENGTH || 
               params.subscriberId.length > this.MAX_SUBSCRIBER_ID_LENGTH) {
      errors.push({
        field: 'subscriberId',
        message: `Subscriber ID must be between ${this.MIN_SUBSCRIBER_ID_LENGTH} and ${this.MAX_SUBSCRIBER_ID_LENGTH} characters`,
        received: params.subscriberId.length
      });
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Format validation errors for user-friendly display
   */
  static formatErrors(errors: ValidationError[]): string {
    if (errors.length === 0) return '';
    
    const errorMessages = errors.map(error => {
      const received = error.received !== undefined ? ` (received: ${error.received})` : '';
      return `${error.field}: ${error.message}${received}`;
    });

    return `Validation failed: ${errorMessages.join(', ')}`;
  }

  /**
   * Sanitize string inputs to prevent injection attacks
   */
  static sanitizeString(input: string): string {
    if (typeof input !== 'string') return '';
    
    return input
      .replace(/[<>'"]/g, '') // Remove potential script injection characters
      .trim()
      .slice(0, 1000); // Limit length to prevent DoS
  }

  /**
   * Validate and sanitize query data
   */
  static sanitizeQueryData(data: any): any {
    if (!data || typeof data !== 'object') return data;
    
    const sanitized: any = {};
    
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === 'string') {
        sanitized[key] = this.sanitizeString(value);
      } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        sanitized[key] = this.sanitizeQueryData(value);
      } else {
        sanitized[key] = value;
      }
    }
    
    return sanitized;
  }
}