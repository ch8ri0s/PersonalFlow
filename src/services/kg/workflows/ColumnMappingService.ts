// SPDX-License-Identifier: EUPL-1.2
/**
 * Column Mapping Service
 *
 * Handles automatic column mapping and user overrides
 * Feature: 001-csv-bulk-import
 */

import * as fuzz from 'fuzzball';
import { BaseService } from '../../BaseService';
import type { DatabaseService } from '../../../types/services';
import type { RepositoryManager } from '../../../repositories/RepositoryManager';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  ColumnMapping,
  PersonalFlowField,
} from '../../../types/bulkImport';
import { normalizeColumnName } from '../../../utils/csvUtils';
import { safeExecute } from '../../../utils/modernErrorHandling';

export class ColumnMappingService extends BaseService {
  // Mapping rules: CSV column patterns -> PersonalFlow fields
  private readonly mappingRules: Record<string, PersonalFlowField[]> = {
    // First name patterns
    first_name: ['firstName'],
    firstname: ['firstName'],
    fname: ['firstName'],
    given_name: ['firstName'],
    givenname: ['firstName'],
    forename: ['firstName'],

    // Last name patterns
    last_name: ['lastName'],
    lastname: ['lastName'],
    lname: ['lastName'],
    surname: ['lastName'],
    family_name: ['lastName'],
    familyname: ['lastName'],

    // Email patterns
    email: ['email'],
    email_address: ['email'],
    emailaddress: ['email'],
    e_mail: ['email'],
    mail: ['email'],
    primary_email: ['email'],
    work_email: ['email'],
    personal_email: ['email'],

    // Phone patterns
    phone: ['phone'],
    phone_number: ['phone'],
    phonenumber: ['phone'],
    telephone: ['phone'],
    tel: ['phone'],
    mobile: ['phone'],
    cell: ['phone'],
    work_phone: ['phone'],
    home_phone: ['phone'],

    // Company patterns
    company: ['company'],
    company_name: ['company'],
    companyname: ['company'],
    organization: ['company'],
    organisation: ['company'],
    employer: ['company'],
    business: ['company'],

    // Job title patterns
    title: ['jobTitle'],
    job_title: ['jobTitle'],
    jobtitle: ['jobTitle'],
    position: ['jobTitle'],
    role: ['jobTitle'],
    designation: ['jobTitle'],

    // Notes patterns
    notes: ['notes'],
    note: ['notes'],
    comments: ['notes'],
    comment: ['notes'],
    description: ['notes'],
    memo: ['notes'],

    // Tags patterns
    tags: ['tags'],
    tag: ['tags'],
    categories: ['tags'],
    category: ['tags'],
    labels: ['tags'],
    label: ['tags'],
  };

  constructor(db: DatabaseService, repositoryManager: RepositoryManager) {
    super('ColumnMappingService', db, repositoryManager);
  }

  /**
   * Service-specific initialization
   */
  protected async initializeService(): Promise<void> {
    // No additional initialization needed
  }

  /**
   * Fuzzy match column names with fuzzball (T041)
   */
  fuzzyMatch(
    csvColumnName: string,
    targetFields: string[]
  ): ServiceResult<{
    field: string;
    confidence: number;
  }> {
    try {
      const normalized = normalizeColumnName(csvColumnName);

      let bestMatch: { field: string; confidence: number } | null = null;

      for (const targetField of targetFields) {
        const confidence = fuzz.ratio(normalized, targetField.toLowerCase());

        if (!bestMatch || confidence > bestMatch.confidence) {
          bestMatch = { field: targetField, confidence };
        }
      }

      if (!bestMatch || bestMatch.confidence < 50) {
        return {
          success: false,
          error: 'No match found above threshold',
          data: { field: '', confidence: 0 },
        };
      }

      return {
        success: true,
        data: bestMatch,
      };
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
        data: { field: '', confidence: 0 },
      };
    }
  }

  /**
   * Auto-detect column mappings (T043)
   */
  async autoDetectMappings(
    csvColumns: string[]
  ): Promise<ServiceResult<ColumnMapping[]>> {
    return safeExecute(
      async () => {
        const mappings: ColumnMapping[] = [];
        const usedFields = new Set<string>();

        for (let i = 0; i < csvColumns.length; i++) {
          const csvColumn = csvColumns[i];
          const normalized = normalizeColumnName(csvColumn);

          // Check exact match in mapping rules
          let mappedField: PersonalFlowField | undefined;
          let confidence = 0;

          if (this.mappingRules[normalized]) {
            // Exact match found
            const candidates = this.mappingRules[normalized];
            mappedField = candidates.find((f) => !usedFields.has(f));
            confidence = 100;
          } else {
            // Try fuzzy matching
            const allFields: PersonalFlowField[] = [
              'firstName',
              'lastName',
              'email',
              'phone',
              'company',
              'jobTitle',
              'notes',
              'tags',
            ];

            const fuzzyResult = this.fuzzyMatch(
              csvColumn,
              allFields.filter((f) => !usedFields.has(f))
            );

            if (fuzzyResult.success && fuzzyResult.data) {
              mappedField = fuzzyResult.data.field as PersonalFlowField;
              confidence = fuzzyResult.data.confidence;
            }
          }

          // Create mapping entry
          const mapping: ColumnMapping = {
            csv_column_name: csvColumn,
            csv_column_index: i,
            mapped_to_field: mappedField,
            confidence,
            manually_adjusted: false,
            skip_column: !mappedField || confidence < 60,
          };

          if (mappedField) {
            usedFields.add(mappedField);
          }

          mappings.push(mapping);
        }

        return mappings;
      },
      {
        service: this.serviceName,
        operation: 'autoDetectMappings',
        context: 'autoDetectMappings',
      }
    );
  }

  /**
   * Analyze mappings for duplicates and required fields
   */
  private analyzeMappings(mappings: ColumnMapping[]): {
    hasRequiredField: boolean;
    hasEmailMapped: boolean;
    duplicates: Set<string>;
  } {
    const mappedFields = new Set<string>();
    const duplicates = new Set<string>();
    let hasRequiredField = false;
    let hasEmailMapped = false;

    for (const mapping of mappings) {
      if (mapping.skip_column || !mapping.mapped_to_field) {
        continue;
      }

      const field = mapping.mapped_to_field;

      // Check for duplicates
      if (mappedFields.has(field)) {
        duplicates.add(field);
      } else {
        mappedFields.add(field);
      }

      // Check required fields
      if (['firstName', 'lastName', 'email'].includes(field)) {
        hasRequiredField = true;
      }
      if (field === 'email') {
        hasEmailMapped = true;
      }
    }

    return { hasRequiredField, hasEmailMapped, duplicates };
  }

  /**
   * Generate validation warnings
   */
  private generateValidationWarnings(
    hasRequiredField: boolean,
    hasEmailMapped: boolean,
    duplicates: Set<string>
  ): Array<{ type: string; message: string }> {
    const warnings: Array<{ type: string; message: string }> = [];

    if (!hasRequiredField) {
      warnings.push({
        type: 'NO_REQUIRED_FIELDS',
        message:
          'At least one of firstName, lastName, or email should be mapped',
      });
    }

    if (!hasEmailMapped) {
      warnings.push({
        type: 'NO_EMAIL_MAPPED',
        message:
          'No email column mapped - contacts without email are harder to deduplicate',
      });
    }

    if (duplicates.size > 0) {
      warnings.push({
        type: 'DUPLICATE_MAPPINGS',
        message: `Multiple columns mapped to same fields: ${Array.from(duplicates).join(', ')}`,
      });
    }

    return warnings;
  }

  /**
   * Validate column mappings (T044)
   */
  validateMappings(mappings: ColumnMapping[]): ServiceResult<{
    valid: boolean;
    warnings: Array<{ type: string; message: string }>;
  }> {
    try {
      const { hasRequiredField, hasEmailMapped, duplicates } =
        this.analyzeMappings(mappings);

      const warnings = this.generateValidationWarnings(
        hasRequiredField,
        hasEmailMapped,
        duplicates
      );

      return {
        success: true,
        data: {
          valid: warnings.length === 0 || hasRequiredField,
          warnings,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
        data: { valid: false, warnings: [] },
      };
    }
  }

  /**
   * Calculate confidence score for mapping (T045)
   */
  calculateConfidence(
    csvColumnName: string,
    mappedField: string
  ): ServiceResult<number> {
    try {
      const normalized = normalizeColumnName(csvColumnName);

      // Check for exact match
      if (this.mappingRules[normalized]) {
        const candidates = this.mappingRules[normalized];
        if (candidates.includes(mappedField as PersonalFlowField)) {
          return { success: true, data: 100 };
        }
      }

      // Use fuzzy matching
      const fuzzyResult = this.fuzzyMatch(csvColumnName, [mappedField]);
      if (fuzzyResult.success && fuzzyResult.data) {
        return { success: true, data: fuzzyResult.data.confidence };
      }

      return { success: true, data: 0 };
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
        data: 0,
      };
    }
  }
}
