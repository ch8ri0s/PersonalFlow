// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityValidationService - Entity Data Validation
 *
 * Responsibilities:
 * - Type-specific validation
 * - Data sanitization (snake_case)
 * - Entity name extraction
 * - Data merging logic
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { EntityType, ValidationResult } from '../../../types/kg';

export class EntityValidationService extends BaseService {
  constructor(db: IDatabaseAccess) {
    super('EntityValidationService', db as any);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /**
   * Validate entity data based on type
   */
  async validateEntityData(
    type: EntityType,
    data: Record<string, any>
  ): Promise<ServiceResult<ValidationResult>> {
    return safeExecute(
      async () => {
        let result: ValidationResult;

        switch (type) {
          case 'Contact':
          case 'User':
            result = this.validateContact(data);
            break;
          case 'Company':
            result = this.validateCompany(data);
            break;
          case 'Email':
            result = this.validateEmail(data);
            break;
          case 'Phone':
            result = this.validatePhone(data);
            break;
          case 'Meeting':
            result = this.validateMeeting(data);
            break;
          case 'Setting':
            result = this.validateSetting(data);
            break;
          default:
            result = { valid: true, errors: [] };
        }

        return result;
      },
      {
        service: this.serviceName,
        operation: 'validateEntityData',
      }
    );
  }

  /**
   * Sanitize entity data (trim, snake_case, normalize)
   */
  sanitizeEntityData(data: Record<string, any>): Record<string, any> {
    // Guard against null/undefined data
    if (!data || typeof data !== 'object') {
      return {};
    }

    const sanitized: Record<string, any> = {};

    for (const [key, value] of Object.entries(data)) {
      if (value === undefined || value === null) continue;

      const snakeCaseKey = this.toSnakeCase(key);

      if (typeof value === 'string') {
        sanitized[snakeCaseKey] = value.trim();
      } else if (value instanceof Date) {
        // #801: a Date has no own enumerable keys, so recursing stored `{}`.
        // An invalid Date carries no value and is skipped like null.
        if (!Number.isNaN(value.getTime())) {
          sanitized[snakeCaseKey] = value.toISOString();
        }
      } else if (Array.isArray(value)) {
        sanitized[snakeCaseKey] = value;
      } else if (typeof value === 'object') {
        sanitized[snakeCaseKey] = this.sanitizeEntityData(value);
      } else {
        sanitized[snakeCaseKey] = value;
      }
    }

    return sanitized;
  }

  /**
   * Extract entity name based on type
   */
  extractEntityName(type: EntityType, data: Record<string, any>): string {
    const nameExtractors: Record<string, () => string> = {
      Contact: () => this.extractPersonName(data),
      User: () => this.extractPersonName(data),
      Company: () => data.name || 'Unnamed Company',
      Email: () => data.address || 'No Email',
      Phone: () => data.number || 'No Phone',
      Meeting: () => data.title || 'Untitled Meeting',
      Note: () => extractNoteName(data),
      Setting: () => data.key || 'Unknown Setting',
      Tag: () => data.name || 'Unnamed Tag',
      Task: () => data.name || 'Untitled task',
    };

    const extractor = nameExtractors[type];
    return extractor ? extractor() : 'Unknown Entity';
  }

  /**
   * Merge entity data (preserve existing, apply updates)
   */
  mergeEntityData(
    existing: Record<string, any>,
    updates: Record<string, any>
  ): Record<string, any> {
    const merged = { ...existing };

    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined) continue;

      if (value === null) {
        delete merged[key];
        continue;
      }

      if (Array.isArray(value)) {
        merged[key] = value;
        continue;
      }

      if (
        typeof value === 'object' &&
        typeof merged[key] === 'object' &&
        !Array.isArray(merged[key])
      ) {
        merged[key] = this.mergeEntityData(merged[key], value);
        continue;
      }

      merged[key] = value;
    }

    return merged;
  }

  // Validation methods
  private validateContact(data: Record<string, any>): ValidationResult {
    const errors: string[] = [];

    // Permissive validation - allow empty contacts
    // Name will be auto-generated as 'Unnamed Contact' or 'Unknown Person'

    if (data.email && !this.isValidEmail(data.email)) {
      errors.push(`Invalid email format: ${data.email}`);
    }

    return { valid: errors.length === 0, errors };
  }

  private validateCompany(data: Record<string, any>): ValidationResult {
    const errors: string[] = [];

    if (!data.name) {
      errors.push('Company name is required');
    }

    return { valid: errors.length === 0, errors };
  }

  private validateEmail(data: Record<string, any>): ValidationResult {
    const errors: string[] = [];

    if (!data.address) {
      errors.push('Email address is required');
    } else if (!this.isValidEmail(data.address)) {
      errors.push(`Invalid email format: ${data.address}`);
    }

    return { valid: errors.length === 0, errors };
  }

  private validatePhone(data: Record<string, any>): ValidationResult {
    const errors: string[] = [];

    if (!data.number) {
      errors.push('Phone number is required');
    }

    return { valid: errors.length === 0, errors };
  }

  private validateMeeting(data: Record<string, any>): ValidationResult {
    const errors: string[] = [];

    if (!data.title) {
      errors.push('Meeting title is required');
    }

    if (!data.start_time) {
      errors.push('Meeting start_time is required');
    } else if (!this.isValidISODate(data.start_time)) {
      errors.push(`Invalid start_time format: ${data.start_time}`);
    }

    if (data.end_time && data.start_time && data.end_time <= data.start_time) {
      errors.push('Meeting end_time must be after start_time');
    }

    return { valid: errors.length === 0, errors };
  }

  private validateSetting(data: Record<string, any>): ValidationResult {
    const errors: string[] = [];

    if (!data.key) {
      errors.push('Setting key is required');
    }

    if (data.value === undefined) {
      errors.push('Setting value is required');
    }

    return { valid: errors.length === 0, errors };
  }

  // Helper methods
  private extractPersonName(data: Record<string, any>): string {
    if (data.full_name) return data.full_name;

    const parts: string[] = [];
    if (data.first_name) parts.push(data.first_name);
    if (data.last_name) parts.push(data.last_name);

    if (parts.length > 0) return parts.join(' ');
    if (data.email) return data.email;

    return 'Unnamed Contact';
  }

  private isValidEmail(email: string): boolean {
    // Allow localhost and development domains
    if (email.endsWith('@localhost')) {
      return true;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  private isValidISODate(date: string): boolean {
    const isoDateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;
    if (!isoDateRegex.test(date)) return false;

    const parsed = new Date(date);
    return !isNaN(parsed.getTime());
  }

  private toSnakeCase(str: string): string {
    return str
      .replaceAll(/([A-Z])/g, '_$1')
      .toLowerCase()
      .replace(/^_/, '');
  }
}

function firstNonEmptyString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    }
  }
  return undefined;
}

function extractNoteName(data: Record<string, unknown>): string {
  const title = firstNonEmptyString(data.title, data.name);
  if (title) return title;

  const content = firstNonEmptyString(data.content);
  if (content) return content.slice(0, 80);

  return 'Untitled Note';
}
