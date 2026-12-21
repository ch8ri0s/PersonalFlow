// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation Service
 *
 * Handles data validation for CSV import (email, phone, required fields, duplicates)
 * Feature: 001-csv-bulk-import
 */

import * as fs from 'node:fs';
import type { CountryCode } from 'libphonenumber-js';

import { BaseService } from '../../BaseService';
import type { DatabaseService } from '../../../types/services';
import type { RepositoryManager } from '../../../repositories/RepositoryManager';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  ValidationResult,
  ValidationError,
  ContactImportData,
} from '../../../types/bulkImport';
import { Email, Phone } from '../../../shared/validation/field';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { escapeCsvValue } from '../../../utils/csvUtils';
import { normalizeEmailForMatch } from './duplicateMatchStrategies';
import { emailFormatProblem } from './bulkImport/BulkImportValidation';

/** Lightweight empty-input predicate (null/undefined/whitespace-only string). */
function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  return false;
}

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

      // One rule with the import engine (DW-1132 review).
      const message = emailFormatProblem(email);
      if (message) {
        return {
          success: false,
          error: message,
          data: { valid: false, error: message },
        };
      }

      return {
        success: true,
        data: {
          valid: true,
          normalized: Email.check(email, { required: true }).value ?? email,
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

      const r = Phone.check(phone, {
        required: true,
        defaultCountry: defaultCountry as CountryCode,
      });
      if (!r.ok || r.value === null) {
        const message = r.ok
          ? 'Invalid phone number format'
          : (r.issues[0]?.message ?? 'Invalid phone number format');
        return {
          success: false,
          error: message,
          data: {
            valid: false,
            display: phone,
            error: message,
          },
        };
      }

      return {
        success: true,
        data: {
          valid: true,
          normalized: r.value,
          display: Phone.format(r.value, 'international'),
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
      const r = Phone.check(phone, {
        required: true,
        defaultCountry: defaultCountry as CountryCode,
      });
      if (!r.ok || r.value === null) {
        return {
          success: false,
          error: 'Cannot normalize invalid phone number',
          data: phone,
        };
      }

      return {
        success: true,
        data: r.value,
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
   * Check if at least one required field is present
   */
  private checkRequiredFieldPresence(
    data: ContactImportData,
    errors: Array<{ field: string; error: string }>
  ): void {
    if (
      isEmpty(data.first_name) &&
      isEmpty(data.last_name) &&
      isEmpty(data.email)
    ) {
      errors.push({
        field: 'contact',
        error: 'At least one of first_name, last_name, or email is required',
      });
    }
  }

  /**
   * Validate email field if provided
   */
  private validateEmailField(
    data: ContactImportData,
    errors: Array<{ field: string; error: string }>
  ): void {
    if (isEmpty(data.email)) {
      return;
    }

    const emailValidation = this.validateEmailAddress(data.email!);
    if (!emailValidation.success) {
      errors.push({
        field: 'email',
        error: emailValidation.error || 'Invalid email',
      });
    }
  }

  /**
   * Validate phone field if provided
   */
  private validatePhoneField(
    data: ContactImportData,
    errors: Array<{ field: string; error: string }>
  ): void {
    if (isEmpty(data.phone)) {
      return;
    }

    const phoneValidation = this.validatePhoneNumber(data.phone!);
    if (!phoneValidation.success) {
      errors.push({
        field: 'phone',
        error: phoneValidation.error || 'Invalid phone number',
      });
    }
  }

  /**
   * Validate required fields in contact data (T065)
   */
  validateRequiredFields(data: ContactImportData): ServiceResult<{
    valid: boolean;
    errors: Array<{ field: string; error: string }>;
  }> {
    try {
      const errors: Array<{ field: string; error: string }> = [];

      this.checkRequiredFieldPresence(data, errors);
      this.validateEmailField(data, errors);
      this.validatePhoneField(data, errors);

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
  async findDuplicatesInCSV(rows: ContactImportData[]): Promise<
    ServiceResult<
      Array<{
        duplicateKey: string;
        rows: Array<{ index: number; data: ContactImportData }>;
      }>
    >
  > {
    return safeExecute(
      async () => {
        // Group rows by normalized email (preserves invalid emails for
        // match-time comparison — see normalizeEmailForMatch contract).
        const grouped = new Map<
          string,
          Array<{ index: number; data: ContactImportData }>
        >();

        rows.forEach((row, index) => {
          const email = row.email;
          if (!email || isEmpty(email)) return;
          const key = normalizeEmailForMatch(email);
          const existing = grouped.get(key) ?? [];
          existing.push({ index, data: row });
          grouped.set(key, existing);
        });

        const duplicateGroups: Array<{
          duplicateKey: string;
          rows: Array<{ index: number; data: ContactImportData }>;
        }> = [];

        for (const [email, items] of grouped.entries()) {
          if (items.length > 1) {
            duplicateGroups.push({
              duplicateKey: email,
              rows: items,
            });
          }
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
   * Validate required fields and add errors
   */
  private validateRowRequiredFields(
    row: ContactImportData,
    rowIndex: number,
    errors: ValidationError[]
  ): boolean {
    const requiredValidation = this.validateRequiredFields(row);
    if (
      requiredValidation.success &&
      requiredValidation.data &&
      !requiredValidation.data.valid
    ) {
      for (const error of requiredValidation.data.errors) {
        errors.push({
          row_number: rowIndex + 1,
          field_name: error.field,
          error_type: 'missing_required',
          error_message: error.error,
        });
      }
      return false;
    }
    return true;
  }
  /**
   * Validate email format and add errors
   */
  private validateRowEmail(
    row: ContactImportData,
    rowIndex: number,
    errors: ValidationError[]
  ): boolean {
    if (isEmpty(row.email)) return true;
    const emailValidation = this.validateEmailAddress(row.email!);
    if (!emailValidation.success) {
      errors.push({
        row_number: rowIndex + 1,
        field_name: 'email',
        error_type: 'invalid_format',
        error_message: emailValidation.error || 'Invalid email format',
      });
      return false;
    }
    return true;
  }
  /**
   * Validate phone format and add errors
   */
  private validateRowPhone(
    row: ContactImportData,
    rowIndex: number,
    errors: ValidationError[]
  ): boolean {
    if (isEmpty(row.phone)) return true;
    const phoneValidation = this.validatePhoneNumber(row.phone!);
    if (!phoneValidation.success) {
      errors.push({
        row_number: rowIndex + 1,
        field_name: 'phone',
        error_type: 'invalid_format',
        error_message: phoneValidation.error || 'Invalid phone number format',
      });
      return false;
    }
    return true;
  }
  /**
   * Validate a single row and collect errors
   */
  private validateSingleRow(
    row: ContactImportData,
    rowIndex: number,
    errors: ValidationError[]
  ): boolean {
    const requiredValid = this.validateRowRequiredFields(row, rowIndex, errors);
    const emailValid = this.validateRowEmail(row, rowIndex, errors);
    const phoneValid = this.validateRowPhone(row, rowIndex, errors);
    return requiredValid && emailValid && phoneValid;
  }

  /**
   * Validate all rows in the batch
   */
  private validateAllRows(
    rows: ContactImportData[],
    errors: ValidationError[]
  ): { validCount: number; invalidCount: number } {
    let validCount = 0;
    let invalidCount = 0;

    for (let i = 0; i < rows.length; i++) {
      const rowValid = this.validateSingleRow(rows[i], i, errors);
      if (rowValid) {
        validCount++;
      } else {
        invalidCount++;
      }
    }

    return { validCount, invalidCount };
  }

  /**
   * Process duplicate detection for CSV
   */
  private async processDuplicateDetection(
    rows: ContactImportData[],
    errors: ValidationError[]
  ): Promise<number> {
    let duplicateCount = 0;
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

    return duplicateCount;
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

        // Validate all rows
        const { validCount, invalidCount } = this.validateAllRows(rows, errors);

        // Check for duplicates within CSV if requested
        const duplicateCount = options?.check_duplicates
          ? await this.processDuplicateDetection(rows, errors)
          : 0;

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

        const csvContent = [
          headers.map(escapeCsvValue).join(','),
          ...rows.map((row) => row.map(escapeCsvValue).join(',')),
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
