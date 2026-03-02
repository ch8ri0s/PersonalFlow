// SPDX-License-Identifier: EUPL-1.2
/**
 * Error Handling Decision Matrix and Guide
 *
 * This module provides a clear decision framework for choosing the appropriate
 * error handling pattern in PersonalFlow CRM based on context.
 */

import { logger } from './logger';

export enum ErrorContext {
  IPC_HANDLER = 'ipc_handler',
  SERVICE_METHOD = 'service_method',
  DATABASE_OPERATION = 'database_operation',
  API_CALL = 'api_call',
  COMPONENT = 'component',
  VALIDATION = 'validation',
  BASE_SERVICE = 'base_service',
}

export enum ErrorPattern {
  HANDLER_FACTORY = 'UnifiedHandlerFactory.createCustomHandler',
  SERVICE_ERROR_HANDLING = 'withServiceErrorHandling',
  DATABASE_TRANSACTION = 'DatabaseTransactionMixin.withTransaction',
  API_ERROR_HANDLING = 'withApiErrorHandling',
  COMPONENT_ERROR_HANDLING = 'withComponentErrorHandling',
  VALIDATION_ERROR_HANDLING = 'withValidationErrorHandling',
  BASE_SERVICE = 'BaseService.withErrorHandling',
}

/**
 * Decision matrix for error handling patterns
 */
export class ErrorHandlingDecision {
  /**
   * Get the recommended error handling pattern based on context
   */
  static getRecommendedPattern(context: ErrorContext): ErrorPattern {
    switch (context) {
      case ErrorContext.IPC_HANDLER:
        return ErrorPattern.HANDLER_FACTORY;

      case ErrorContext.SERVICE_METHOD:
        return ErrorPattern.SERVICE_ERROR_HANDLING;

      case ErrorContext.DATABASE_OPERATION:
        return ErrorPattern.DATABASE_TRANSACTION;

      case ErrorContext.API_CALL:
        return ErrorPattern.API_ERROR_HANDLING;

      case ErrorContext.COMPONENT:
        return ErrorPattern.COMPONENT_ERROR_HANDLING;

      case ErrorContext.VALIDATION:
        return ErrorPattern.VALIDATION_ERROR_HANDLING;

      case ErrorContext.BASE_SERVICE:
      default:
        return ErrorPattern.BASE_SERVICE;
    }
  }

  /**
   * Get usage guidance for a specific pattern
   */
  static getUsageGuidance(pattern: ErrorPattern): string {
    switch (pattern) {
      case ErrorPattern.HANDLER_FACTORY:
        return `
Use UnifiedHandlerFactory.createCustomHandler for IPC handlers:

import { UnifiedHandlerFactory } from './UnifiedHandlerFactory';

const handler = UnifiedHandlerFactory.createCustomHandler(
  ipcMain,
  'event-name',
  (params) => serviceMethod(params),
  {
    context: 'Handler Context',
    operation: 'Operation Description',
    requiredParams: ['param1', 'param2'],
    validateParams: (args) => validateFunction(args)
  }
);
        `;

      case ErrorPattern.SERVICE_ERROR_HANDLING:
        return `
Use withServiceErrorHandling for service methods:

import { withServiceErrorHandling, createErrorContext } from '../utils/errorHandling';

async serviceMethod(params): Promise<ServiceResult<T>> {
  return withServiceErrorHandling(async () => {
    // Service logic here
    return result;
  }, createErrorContext('operation name', 'ServiceName', { additionalData }));
}
        `;

      case ErrorPattern.DATABASE_TRANSACTION:
        return `
Use DatabaseTransactionMixin for database operations:

class MyService extends DatabaseTransactionMixin {
  async databaseOperation(params): Promise<ServiceResult<T>> {
    return this.withTransaction(async (db) => {
      // Database operations here
      const result = await db.dbRun('SQL', params);
      return result;
    });
  }
}
        `;

      case ErrorPattern.API_ERROR_HANDLING:
        return `
Use withApiErrorHandling for external API calls:

import { withApiErrorHandling, createErrorContext } from '../utils/errorHandling';

async callExternalApi(params): Promise<ServiceResult<T>> {
  return withApiErrorHandling(async () => {
    // API call logic here
    return apiResult;
  }, createErrorContext('API operation', 'ServiceName'), 'API Name');
}
        `;

      case ErrorPattern.COMPONENT_ERROR_HANDLING:
        return `
Use withComponentErrorHandling for React components:

import { withComponentErrorHandling } from '../utils/errorHandling';

const MyComponent = () => {
  const data = withComponentErrorHandling(() => {
    // Component logic that might throw
    return processData();
  }, 'MyComponent', fallbackValue);
  
  return <div>{data}</div>;
};
        `;

      case ErrorPattern.VALIDATION_ERROR_HANDLING:
        return `
Use withValidationErrorHandling for validation operations:

import { withValidationErrorHandling, createErrorContext } from '../utils/errorHandling';

validateInput(data): ServiceResult<T> {
  return withValidationErrorHandling(() => {
    // Validation logic here
    if (!isValid(data)) {
      throw new Error('Validation failed');
    }
    return cleanedData;
  }, createErrorContext('validate input', 'ValidationService'));
}
        `;

      case ErrorPattern.BASE_SERVICE:
        return `
Use BaseService.withErrorHandling for legacy compatibility:

import { BaseService } from '../services/BaseService';

class MyService extends BaseService {
  async legacyMethod(params): Promise<any> {
    return this.withErrorHandling(async () => {
      // Legacy service logic here
      return result;
    }, 'operation name');
  }
}
        `;

      default:
        return 'No guidance available for this pattern.';
    }
  }

  /**
   * Validate that a service is using the correct error handling pattern
   */
  static validatePattern(
    filePath: string,
    content: string,
    expectedContext: ErrorContext
  ): { isValid: boolean; issues: string[]; recommendations: string[] } {
    const issues: string[] = [];
    const recommendations: string[] = [];
    const expectedPattern = this.getRecommendedPattern(expectedContext);

    const hasDeprecatedPattern = this.checkDeprecatedPatterns(content);
    const hasModernPattern = this.checkModernPatterns(content);

    if (hasDeprecatedPattern && !hasModernPattern) {
      issues.push(`File uses deprecated error handling patterns`);
      recommendations.push(`Migrate to ${expectedPattern}`);
      recommendations.push(this.getUsageGuidance(expectedPattern));
    }

    this.validateContextSpecificPatterns(
      content,
      expectedContext,
      issues,
      recommendations
    );

    return {
      isValid: issues.length === 0,
      issues,
      recommendations,
    };
  }

  /**
   * Check for deprecated patterns in content
   */
  private static checkDeprecatedPatterns(content: string): boolean {
    const deprecatedPatterns = [
      'try { catch',
      'catch (error)',
      '.catch(',
      'Promise.reject',
    ];

    return deprecatedPatterns.some(
      (pattern) =>
        content.includes(pattern) && !content.includes(`// Legacy: ${pattern}`)
    );
  }

  /**
   * Check for modern patterns in content
   */
  private static checkModernPatterns(content: string): boolean {
    const modernPatterns = [
      'withServiceErrorHandling',
      'withDatabaseErrorHandling',
      'withApiErrorHandling',
      'UnifiedHandlerFactory',
      'withTransaction',
    ];

    return modernPatterns.some((pattern) => content.includes(pattern));
  }

  /**
   * Validate context-specific patterns
   */
  private static validateContextSpecificPatterns(
    content: string,
    expectedContext: ErrorContext,
    issues: string[],
    recommendations: string[]
  ): void {
    const validators: Record<ErrorContext, () => void> = {
      [ErrorContext.IPC_HANDLER]: () =>
        this.validateIpcHandlerPattern(content, issues, recommendations),
      [ErrorContext.SERVICE_METHOD]: () =>
        this.validateServiceMethodPattern(content, issues, recommendations),
      [ErrorContext.DATABASE_OPERATION]: () =>
        this.validateDatabaseOperationPattern(content, issues, recommendations),
      [ErrorContext.API_CALL]: () => {},
      [ErrorContext.COMPONENT]: () => {},
      [ErrorContext.VALIDATION]: () => {},
      [ErrorContext.BASE_SERVICE]: () => {},
    };

    validators[expectedContext]?.();
  }

  /**
   * Validate IPC handler pattern
   */
  private static validateIpcHandlerPattern(
    content: string,
    issues: string[],
    recommendations: string[]
  ): void {
    if (
      !content.includes('UnifiedHandlerFactory') &&
      content.includes('ipcMain.handle')
    ) {
      issues.push('IPC handlers should use UnifiedHandlerFactory pattern');
      recommendations.push('Use UnifiedHandlerFactory.createCustomHandler()');
    }
  }

  /**
   * Validate service method pattern
   */
  private static validateServiceMethodPattern(
    content: string,
    issues: string[],
    recommendations: string[]
  ): void {
    if (
      !content.includes('withServiceErrorHandling') &&
      content.includes('export class') &&
      content.includes('Service')
    ) {
      issues.push(
        'Service methods should use withServiceErrorHandling pattern'
      );
      recommendations.push(
        'Wrap async methods with withServiceErrorHandling()'
      );
    }
  }

  /**
   * Validate database operation pattern
   */
  private static validateDatabaseOperationPattern(
    content: string,
    issues: string[],
    recommendations: string[]
  ): void {
    if (!content.includes('withTransaction') && content.includes('db.dbRun')) {
      issues.push('Database operations should use transaction wrapper');
      recommendations.push('Use DatabaseTransactionMixin.withTransaction()');
    }
  }

  /**
   * Generate a migration plan for a file to use proper error handling
   */
  static generateMigrationPlan(
    filePath: string,
    currentContext: ErrorContext,
    targetPattern?: ErrorPattern
  ): {
    pattern: ErrorPattern;
    steps: string[];
    effort: 'LOW' | 'MEDIUM' | 'HIGH';
    risk: 'LOW' | 'MEDIUM' | 'HIGH';
  } {
    const pattern = targetPattern || this.getRecommendedPattern(currentContext);
    const steps: string[] = [];
    let effort: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';
    let risk: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';

    switch (pattern) {
      case ErrorPattern.HANDLER_FACTORY:
        steps.push('1. Import UnifiedHandlerFactory');
        steps.push('2. Replace manual ipcMain.handle calls');
        steps.push('3. Add validation configuration');
        steps.push('4. Test IPC handler functionality');
        effort = 'MEDIUM';
        risk = 'LOW';
        break;

      case ErrorPattern.SERVICE_ERROR_HANDLING:
        steps.push('1. Import withServiceErrorHandling and createErrorContext');
        steps.push('2. Wrap service methods with error handling');
        steps.push('3. Replace try-catch blocks');
        steps.push('4. Update return types to ServiceResult<T>');
        steps.push('5. Update calling code to handle ServiceResult');
        effort = 'HIGH';
        risk = 'MEDIUM';
        break;

      case ErrorPattern.DATABASE_TRANSACTION:
        steps.push('1. Extend DatabaseTransactionMixin');
        steps.push('2. Replace direct database calls');
        steps.push('3. Wrap operations in withTransaction');
        steps.push('4. Test transaction rollback scenarios');
        effort = 'MEDIUM';
        risk = 'MEDIUM';
        break;

      default:
        steps.push('1. Identify specific error handling needs');
        steps.push('2. Choose appropriate pattern');
        steps.push('3. Implement pattern-specific changes');
        steps.push('4. Test error scenarios');
        effort = 'MEDIUM';
        risk = 'LOW';
    }

    return { pattern, steps, effort, risk };
  }
}

/**
 * Utility functions for error handling analysis
 */
export class ErrorHandlingAnalyzer {
  /**
   * Analyze error handling patterns in a codebase directory
   */
  static async analyzeDirectory(_directoryPath: string): Promise<{
    totalFiles: number;
    patternUsage: Record<ErrorPattern, number>;
    recommendations: Array<{
      file: string;
      context: ErrorContext;
      issues: string[];
      migrationPlan: ReturnType<
        typeof ErrorHandlingDecision.generateMigrationPlan
      >;
    }>;
  }> {
    // This would be implemented to scan files and analyze patterns
    // For now, return a structure that can be used by other tools
    return {
      totalFiles: 0,
      patternUsage: {} as Record<ErrorPattern, number>,
      recommendations: [],
    };
  }

  /**
   * Generate a report of error handling consistency
   */
  static generateConsistencyReport(): {
    overallScore: number;
    patternDistribution: Record<ErrorPattern, number>;
    recommendations: string[];
  } {
    logger.info('Generating error handling consistency report');

    return {
      overallScore: 0,
      patternDistribution: {} as Record<ErrorPattern, number>,
      recommendations: [
        'Use ErrorHandlingDecision.getRecommendedPattern() for new code',
        'Migrate legacy patterns using generated migration plans',
        'Add error handling validation to code review process',
      ],
    };
  }
}

/**
 * Example usage and migration examples
 */
export const ErrorHandlingExamples = {
  // IPC Handler Migration
  legacyIpcHandler: `
// LEGACY PATTERN - DON'T USE
ipcMain.handle('contact:create', async (event, data) => {
  try {
    const result = await contactService.create(data);
    return { success: true, data: result };
  } catch (error) {
    logger.error('Contact creation failed:', error);
    return { success: false, error: error.message };
  }
});
  `,

  modernIpcHandler: `
// MODERN PATTERN - USE THIS
const createContactEvent = UnifiedHandlerFactory.createCustomHandler(
  ipcMain,
  'contact:create',
  (data: CreateContactData) => contactService.create(data),
  {
    context: 'Contact Handler',
    operation: 'Create Contact',
    requiredParams: ['firstName', 'lastName'],
    validateParams: (args) => validateContactData(args[0])
  }
);
  `,

  // Service Method Migration
  legacyServiceMethod: `
// LEGACY PATTERN - DON'T USE
async createContact(data: ContactData): Promise<Contact> {
  try {
    const validated = await this.validateData(data);
    const result = await this.db.insert(validated);
    return result;
  } catch (error) {
    logger.error('Contact creation failed:', error);
    throw new Error(\`Failed to create contact: \${error.message}\`);
  }
}
  `,

  modernServiceMethod: `
// MODERN PATTERN - USE THIS
async createContact(data: ContactData): Promise<ServiceResult<Contact>> {
  return withServiceErrorHandling(async () => {
    const validated = await this.validateData(data);
    const result = await this.db.insert(validated);
    return result;
  }, createErrorContext('create contact', 'ContactService', { dataKeys: Object.keys(data) }));
}
  `,
};

export default ErrorHandlingDecision;
