/**
 * Validation Service
 *
 * Handles data validation for CSV import (email, phone, required fields, duplicates)
 * Feature: 001-csv-bulk-import
 */

import * as fs from 'fs';
import * as path from 'path';
import { BaseService } from '../../BaseService';
import type { DatabaseService } from '../../../types/services';
import type { RepositoryManager } from '../../../repositories/RepositoryManager';
import type { ServiceResult } from '../../../types/services';
import type {
  ValidationResult,
  ValidationError,
  ContactImportData,
} from '../../../types/bulkImport';
import {
  validateEmail,
  normalizeEmail,
  validatePhone,
  isEmpty,
  validateBatch,
  findDuplicates,
} from '../../../utils/validationUtils';
import { safeExecute } from '../../../utils/modernErrorHandling';

export class ValidationService extends BaseService {
  constructor(db: DatabaseService, repositoryManager: RepositoryManager) {
    super('ValidationService', db, repositoryManager);
  }

  /**
   * Service-specific initialization
   */
  protected async initializeService(): Promise<void> {
    // No additional initialization needed
  }

  /**
   * Validate email address (RFC 5322) (T062)
   */
  validateEmailAddress(email: string): ServiceResult<{
    valid: boolean;
    normalized?: string;
    error?: string;
  }> {
    try {
      if (isEmpty(email)) {
        return {
          success: false,
          error: 'Email is required',
          data: { valid: false, error: 'Email is required' },
        };
      }

      const isValid = validateEmail(email);
      if (!isValid) {
        return {
          success: false,
          error: 'Invalid email format',
          data: { valid: false, error: 'Invalid email format' },
        };
      }

      const normalized = normalizeEmail(email);
      return {
        success: true,
        data: { valid: true, normalized },
      };
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
        data: { valid: false, error: (error as Error).message },
      };
    }
  }

  /**
   * Validate and normalize phone number (T063)
   */
  validatePhoneNumber(
    phone: string,
    defaultCountry: string = 'US'
  ): ServiceResult<{
    valid: boolean;
    normalized?: string;
    display?: string;
    error?: string;
  }> {
    try {
      if (isEmpty(phone)) {
        return {
          success: false,
          error: 'Phone number is required',
          data: { valid: false, error: 'Phone number is required' },
        };
      }

      const result = validatePhone(phone, defaultCountry as any);
      if (!result.is_valid) {
        return {
          success: false,
          error: 'Invalid phone number format',
          data: {
            valid: false,
            display: result.display,
            error: 'Invalid phone number format',
          },
        };
      }

      return {
        success: true,
        data: {
          valid: true,
          normalized: result.normalized || undefined,
          display: result.display,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
        data: { valid: false, error: (error as Error).message },
      };
    }
  }

  /**
   * Normalize phone number to E.164 format (T064)
   */
  normalizePhoneNumber(
    phone: string,
    defaultCountry: string = 'US'
  ): ServiceResult<string> {
    try {
      const result = validatePhone(phone, defaultCountry as any);
      if (!result.is_valid || !result.normalized) {
        return {
          success: false,
          error: 'Cannot normalize invalid phone number',
          data: phone,
        };
      }

      return {
        success: true,
        data: result.normalized,
      };
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
        data: phone,
      };
    }
  }

  /**
   * Validate required fields in contact data (T065)
   */
  validateRequiredFields(
    data: ContactImportData
  ): ServiceResult<{
    valid: boolean;
    errors: Array<{ field: string; error: string }>;
  }> {
    try {
      const errors: Array<{ field: string; error: string }> = [];

      // At least one of first_name, last_name, or email is required
      if (
        isEmpty(data.first_name) &&
        isEmpty(data.last_name) &&
        isEmpty(data.email)
      ) {
        errors.push({
          field: 'contact',
          error:
            'At least one of first_name, last_name, or email is required',
        });
      }

      // If email provided, must be valid
      if (!isEmpty(data.email)) {
        const emailValidation = this.validateEmailAddress(data.email!);
        if (!emailValidation.success) {
          errors.push({
            field: 'email',
            error: emailValidation.error || 'Invalid email',
          });
        }
      }

      // If phone provided, must be valid
      if (!isEmpty(data.phone)) {
        const phoneValidation = this.validatePhoneNumber(data.phone!);
        if (!phoneValidation.success) {
          errors.push({
            field: 'phone',
            error: phoneValidation.error || 'Invalid phone number',
          });
        }
      }

      return {
        success: true,
        data: {
          valid: errors.length === 0,
          errors,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
        data: { valid: false, errors: [] },
      };
    }
  }

  /**
   * Find duplicates within CSV data (T066)
   */
  async findDuplicatesInCSV(
    rows: ContactImportData[]
  ): Promise<
    ServiceResult<
      Array<{
        duplicateKey: string;
        rows: Array<{ index: number; data: ContactImportData }>;
      }>
    >
  > {
    return safeExecute(
      async () => {
        // Find duplicates by email (exact match)
        const emailDuplicates = findDuplicates(
          rows.map((row, index) => ({ index, row })),
          (item) => {
            const email = item.row.email;
            return email && !isEmpty(email) ? normalizeEmail(email) : '';
          }
        );

        // Convert to output format
        const duplicateGroups: Array<{
          duplicateKey: string;
          rows: Array<{ index: number; data: ContactImportData }>;
        }> = [];

        for (const [email, items] of emailDuplicates.entries()) {
          duplicateGroups.push({
            duplicateKey: email,
            rows: items.map((item) => ({
              index: item.index,
              data: item.row,
            })),
          });
        }

        return duplicateGroups;
      },
      {
        service: this.serviceName,
        operation: 'findDuplicatesInCSV',
        context: 'findDuplicatesInCSV',
      }
    );
  }

  /**
   * Validate batch of contacts (T067)
   */
  async validateBatchContacts(
    rows: ContactImportData[],
    options?: {
      check_duplicates?: boolean;
      required_fields?: string[];
    }
  ): Promise<ServiceResult<ValidationResult>> {
    return safeExecute(
      async () => {
        const errors: ValidationError[] = [];
        let validCount = 0;
        let invalidCount = 0;

        // Validate each row
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          let rowValid = true;

          // Validate required fields
          const requiredValidation = this.validateRequiredFields(row);
          if (
            requiredValidation.success &&
            requiredValidation.data &&
            !requiredValidation.data.valid
          ) {
            for (const error of requiredValidation.data.errors) {
              errors.push({
                row_number: i + 1,
                field_name: error.field,
                error_type: 'missing_required',
                error_message: error.error,
              });
              rowValid = false;
            }
          }

          // Validate email format if provided
          if (!isEmpty(row.email)) {
            const emailValidation = this.validateEmailAddress(row.email!);
            if (!emailValidation.success) {
              errors.push({
                row_number: i + 1,
                field_name: 'email',
                error_type: 'invalid_format',
                error_message: emailValidation.error || 'Invalid email format',
              });
              rowValid = false;
            }
          }

          // Validate phone format if provided
          if (!isEmpty(row.phone)) {
            const phoneValidation = this.validatePhoneNumber(row.phone!);
            if (!phoneValidation.success) {
              errors.push({
                row_number: i + 1,
                field_name: 'phone',
                error_type: 'invalid_format',
                error_message:
                  phoneValidation.error || 'Invalid phone number format',
              });
              rowValid = false;
            }
          }

          if (rowValid) {
            validCount++;
          } else {
            invalidCount++;
          }
        }

        // Check for duplicates within CSV if requested
        let duplicateCount = 0;
        if (options?.check_duplicates) {
          const duplicatesResult = await this.findDuplicatesInCSV(rows);
          if (duplicatesResult.success && duplicatesResult.data) {
            for (const group of duplicatesResult.data) {
              duplicateCount += group.rows.length;
              for (const duplicate of group.rows) {
                errors.push({
                  row_number: duplicate.index + 1,
                  field_name: 'email',
                  error_type: 'duplicate_in_csv',
                  error_message: `Duplicate email found in CSV (appears ${group.rows.length} times)`,
                });
              }
            }
          }
        }

        const result: ValidationResult = {
          session_id: '', // Will be set by caller
          valid_count: validCount,
          error_count: invalidCount,
          duplicate_count: duplicateCount,
          errors,
          validated_at: new Date().toISOString(),
        };

        return result;
      },
      {
        service: this.serviceName,
        operation: 'validateBatchContacts',
        context: 'validateBatchContacts',
      }
    );
  }

  /**
   * Generate error report in CSV format (T068)
   */
  async generateErrorReport(
    validationResult: ValidationResult,
    outputPath: string
  ): Promise<ServiceResult<string>> {
    return safeExecute(
      async () => {
        // Build CSV content
        const headers = [
          'Row Number',
          'Field Name',
          'Error Type',
          'Error Message',
        ];
        const rows = validationResult.errors.map((error) => [
          error.row_number.toString(),
          error.field_name,
          error.error_type,
          error.error_message,
        ]);

        // Escape CSV values
        const escapeCSVValue = (value: string): string => {
          if (value.includes(',') || value.includes('"') || value.includes('\n')) {
            return `"${value.replace(/"/g, '""')}"`;
          }
          return value;
        };

        const csvContent = [
          headers.map(escapeCSVValue).join(','),
          ...rows.map((row) => row.map(escapeCSVValue).join(',')),
        ].join('\n');

        // Write to file
        fs.writeFileSync(outputPath, csvContent, 'utf-8');

        return outputPath;
      },
      {
        service: this.serviceName,
        operation: 'generateErrorReport',
        context: 'generateErrorReport',
      }
    );
  }

  /**
   * Validate single contact data
   */
  async validateContact(
    data: ContactImportData
  ): Promise<ServiceResult<ValidationResult>> {
    return this.validateBatchContacts([data], { check_duplicates: false });
  }
}
