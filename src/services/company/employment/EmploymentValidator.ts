import { logger } from '../../../utils/logger';
import DatabaseService from '../../database';
import { parseEmploymentProperties } from '../../../utils/jsonValidation';

/**
 * Employment constraint validation results
 */
export interface ConstraintValidationResult {
  isValid: boolean;
  error?: string;
}

/**
 * EmploymentValidator - Validates employment relationships and constraints
 *
 * Extracted from CompanyExtractionService.ts (lines 772-810)
 * Handles foreign key constraint validation and employment data integrity
 */
export class EmploymentValidator {
  private db: DatabaseService;

  constructor(db: DatabaseService) {
    this.db = db;
  }

  /**
   * Validates foreign key constraints before creating employment relationships
   */
  async validateEmploymentConstraints(
    contactId: string,
    companyId: string
  ): Promise<ConstraintValidationResult> {
    try {
      // Check if contact exists
      const contact = await this.db.dbGet(
        'SELECT id FROM entities WHERE id = ? AND type = \'contact\'',
        [contactId]
      );

      if (!contact) {
        return {
          isValid: false,
          error: 'FOREIGN KEY constraint failed: from_entity_id (contact does not exist)'
        };
      }

      // Check if company exists
      const company = await this.db.dbGet(
        'SELECT id FROM entities WHERE id = ? AND type = \'company\'',
        [companyId]
      );

      if (!company) {
        return {
          isValid: false,
          error: 'FOREIGN KEY constraint failed: to_entity_id (company does not exist)'
        };
      }

      return { isValid: true };
    } catch (error) {
      return {
        isValid: false,
        error: `Constraint validation failed: ${error}`
      };
    }
  }

  /**
   * Validates employment relationship data
   */
  validateEmploymentData(employmentData: {
    contact_id: string;
    company_id: string;
    role?: string;
    start_date?: string;
    end_date?: string;
    is_primary?: boolean;
    detection_method?: string;
  }): {
    isValid: boolean;
    errors: string[];
    warnings: string[];
  } {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Required fields validation
    if (!employmentData.contact_id) {
      errors.push('Contact ID is required');
    }

    if (!employmentData.company_id) {
      errors.push('Company ID is required');
    }

    // UUID format validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (employmentData.contact_id && !uuidRegex.test(employmentData.contact_id)) {
      errors.push('Contact ID must be a valid UUID');
    }

    if (employmentData.company_id && !uuidRegex.test(employmentData.company_id)) {
      errors.push('Company ID must be a valid UUID');
    }

    // Date validation
    if (employmentData.start_date) {
      const startDate = new Date(employmentData.start_date);
      if (isNaN(startDate.getTime())) {
        errors.push('Start date must be a valid date');
      }
    }

    if (employmentData.end_date) {
      const endDate = new Date(employmentData.end_date);
      if (isNaN(endDate.getTime())) {
        errors.push('End date must be a valid date');
      }

      // Check if end date is after start date
      if (employmentData.start_date) {
        const startDate = new Date(employmentData.start_date);
        if (!isNaN(startDate.getTime()) && !isNaN(endDate.getTime()) && endDate <= startDate) {
          errors.push('End date must be after start date');
        }
      }
    }

    // Role validation
    if (employmentData.role && employmentData.role.length > 255) {
      errors.push('Role must be less than 255 characters');
    }

    // Detection method validation
    const validDetectionMethods = ['email_domain', 'manual', 'ai_inference', 'linkedin'];
    if (employmentData.detection_method && !validDetectionMethods.includes(employmentData.detection_method)) {
      errors.push(`Detection method must be one of: ${validDetectionMethods.join(', ')}`);
    }

    // Warnings for missing optional but useful fields
    if (!employmentData.role) {
      warnings.push('Role is not specified - this may reduce data quality');
    }

    if (!employmentData.detection_method) {
      warnings.push('Detection method not specified - defaulting to manual');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Checks for duplicate employment relationships
   */
  async checkForDuplicateEmployment(
    contactId: string,
    companyId: string
  ): Promise<{
    isDuplicate: boolean;
    existingEmploymentId?: string;
  }> {
    try {
      const existingRelation = await this.db.dbGet(
        'SELECT id FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND type = \'employment\'',
        [contactId, companyId]
      );

      return {
        isDuplicate: !!existingRelation,
        existingEmploymentId: existingRelation?.id
      };
    } catch (error) {
      logger.error('Error checking for duplicate employment', {
        contactId,
        companyId,
        error: error instanceof Error ? error.message : String(error)
      });
      return { isDuplicate: false };
    }
  }

  /**
   * Validates business rules for employment relationships
   */
  async validateBusinessRules(
    contactId: string,
    employmentData: {
      is_primary?: boolean;
      start_date?: string;
      end_date?: string;
    }
  ): Promise<{
    isValid: boolean;
    errors: string[];
    warnings: string[];
  }> {
    const errors: string[] = [];
    const warnings: string[] = [];

    try {
      // If setting as primary, check if contact already has a primary employment
      if (employmentData.is_primary) {
        const existingPrimary = await this.db.dbGet(
          `SELECT r.id, e.name as company_name
           FROM relations r
           JOIN entities e ON r.to_entity_id = e.id
           WHERE r.from_entity_id = ?
           AND r.type = 'employment'
           AND JSON_EXTRACT(r.properties, '$.is_primary') = 1`,
          [contactId]
        );

        if (existingPrimary) {
          warnings.push(`Contact already has a primary employment at ${existingPrimary.company_name}. This will be updated.`);
        }
      }

      // Check for overlapping employment periods
      if (employmentData.start_date || employmentData.end_date) {
        const overlappingEmployments = await this.db.dbAll(
          `SELECT r.id, e.name as company_name, r.properties
           FROM relations r
           JOIN entities e ON r.to_entity_id = e.id
           WHERE r.from_entity_id = ? AND r.type = 'employment'`,
          [contactId]
        );

        for (const emp of overlappingEmployments) {
          try {
            const props = parseEmploymentProperties(emp.properties, {
              context: 'employment overlap validation'
            });
            const existingStart = (props.start_date && typeof props.start_date === 'string') ? new Date(props.start_date) : null;
            const existingEnd = (props.end_date && typeof props.end_date === 'string') ? new Date(props.end_date) : null;
            const newStart = employmentData.start_date ? new Date(employmentData.start_date) : null;
            const newEnd = employmentData.end_date ? new Date(employmentData.end_date) : null;

            // Check for date overlaps
            if (existingStart && newEnd && existingStart <= newEnd) {
              if (!existingEnd || (newStart && newStart <= existingEnd)) {
                warnings.push(`Employment period may overlap with existing employment at ${emp.company_name}`);
              }
            }
          } catch (error) {
            logger.warn('Error parsing employment properties for overlap check', {
              employmentId: emp.id,
              error: error instanceof Error ? error.message : String(error)
            });
          }
        }
      }
    } catch (error) {
      logger.error('Error validating employment business rules', {
        contactId,
        error: error instanceof Error ? error.message : String(error)
      });
      errors.push('Failed to validate business rules');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }
}