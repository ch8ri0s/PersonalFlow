// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation helper methods for StructuredOutputValidator
 * Extracted to reduce file size and improve maintainability
 */

import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { safeExecute } from '../../../utils/modernErrorHandling';
import {
  RelationshipSchema,
  LinkedInProfileSchema,
  CompanyDataSchema,
  type ValidationResult,
} from './StructuredOutputSchemas';

/**
 * Validate relationship data
 */
export async function validateRelationship(
  data: any,
  serviceName: string
): Promise<ServiceResult<ValidationResult>> {
  return safeExecute(
    async () => {
      const result = RelationshipSchema.safeParse(data);

      return {
        success: result.success,
        data: result.success ? result.data : undefined,
        errors: result.success ? undefined : result.error.issues,
        formatted_errors: result.success
          ? undefined
          : result.error.issues.map(
              (issue) => `${issue.path.join('.')}: ${issue.message}`
            ),
      };
    },
    {
      service: serviceName,
      operation: 'validateRelationship',
    }
  );
}

/**
 * Validate LinkedIn profile data
 */
export async function validateLinkedInProfile(
  data: any,
  serviceName: string
): Promise<ServiceResult<ValidationResult>> {
  return safeExecute(
    async () => {
      const result = LinkedInProfileSchema.safeParse(data);

      return {
        success: result.success,
        data: result.success ? result.data : undefined,
        errors: result.success ? undefined : result.error.issues,
        formatted_errors: result.success
          ? undefined
          : result.error.issues.map(
              (issue) => `${issue.path.join('.')}: ${issue.message}`
            ),
      };
    },
    {
      service: serviceName,
      operation: 'validateLinkedInProfile',
    }
  );
}

/**
 * Validate company data
 */
export async function validateCompanyData(
  data: any,
  serviceName: string
): Promise<ServiceResult<ValidationResult>> {
  return safeExecute(
    async () => {
      const result = CompanyDataSchema.safeParse(data);

      return {
        success: result.success,
        data: result.success ? result.data : undefined,
        errors: result.success ? undefined : result.error.issues,
        formatted_errors: result.success
          ? undefined
          : result.error.issues.map(
              (issue) => `${issue.path.join('.')}: ${issue.message}`
            ),
      };
    },
    {
      service: serviceName,
      operation: 'validateCompanyData',
    }
  );
}
