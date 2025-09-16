import { logger } from '../../../utils/logger';
import DatabaseService from '../../database';
import { EmploymentValidator } from './EmploymentValidator';
import crypto from 'crypto';

/**
 * Company employment interface
 */
export interface CompanyEmployment {
  id: string;
  contact_id: string;
  company_id: string;
  role?: string;
  start_date?: string;
  end_date?: string;
  is_primary: boolean;
  confidence_score?: number;
  detection_method: 'email_domain' | 'manual' | 'ai_inference' | 'linkedin';
  created_at: string;
}

/**
 * Employment creation options
 */
export interface EmploymentCreationOptions {
  role?: string;
  start_date?: string;
  end_date?: string;
  is_primary?: boolean;
  detection_method?: CompanyEmployment['detection_method'];
  confidence_score?: number;
}

/**
 * EmploymentManager - Manages employment relationship CRUD operations
 *
 * Extracted from CompanyExtractionService.ts and CompanyService.ts
 * Handles creation, updates, and management of employment relationships
 */
export class EmploymentManager {
  private db: DatabaseService;
  private validator: EmploymentValidator;

  constructor(db: DatabaseService) {
    this.db = db;
    this.validator = new EmploymentValidator(db);
  }

  /**
   * Creates a new employment relationship between contact and company
   */
  async createEmployment(
    contactId: string,
    companyId: string,
    options: EmploymentCreationOptions = {}
  ): Promise<{ employment: CompanyEmployment; isNew: boolean }> {
    // Step 1: Validate foreign key constraints
    const constraintValidation = await this.validator.validateEmploymentConstraints(contactId, companyId);
    if (!constraintValidation.isValid) {
      throw new Error(constraintValidation.error);
    }

    // Step 2: Check for duplicate employment
    const duplicateCheck = await this.validator.checkForDuplicateEmployment(contactId, companyId);
    if (duplicateCheck.isDuplicate) {
      // Return existing employment
      const existing = await this.getEmploymentById(duplicateCheck.existingEmploymentId!);
      if (existing) {
        return { employment: existing, isNew: false };
      }
    }

    // Step 3: Validate employment data
    const employmentData = {
      contact_id: contactId,
      company_id: companyId,
      role: options.role,
      start_date: options.start_date,
      end_date: options.end_date,
      is_primary: options.is_primary,
      detection_method: options.detection_method
    };

    const dataValidation = this.validator.validateEmploymentData(employmentData);
    if (!dataValidation.isValid) {
      throw new Error(`Invalid employment data: ${dataValidation.errors.join(', ')}`);
    }

    // Step 4: Validate business rules
    const businessValidation = await this.validator.validateBusinessRules(contactId, {
      is_primary: options.is_primary,
      start_date: options.start_date,
      end_date: options.end_date
    });

    if (!businessValidation.isValid) {
      throw new Error(`Business rule validation failed: ${businessValidation.errors.join(', ')}`);
    }

    // Log warnings
    const allWarnings = [...dataValidation.warnings, ...businessValidation.warnings];
    if (allWarnings.length > 0) {
      logger.warn('Employment creation warnings', {
        contactId,
        companyId,
        warnings: allWarnings
      });
    }

    // Step 5: If setting as primary, unset other primary employments
    if (options.is_primary) {
      await this.unsetPrimaryEmployments(contactId);
    }

    // Step 6: Create the employment relationship
    const employment: CompanyEmployment = {
      id: crypto.randomUUID(),
      contact_id: contactId,
      company_id: companyId,
      role: options.role,
      start_date: options.start_date,
      end_date: options.end_date,
      is_primary: options.is_primary || false,
      confidence_score: options.confidence_score || 0.8,
      detection_method: options.detection_method || 'manual',
      created_at: new Date().toISOString()
    };

    // Insert into relations table
    await this.db.dbRun(
      `INSERT INTO relations
       (id, from_entity_id, to_entity_id, type, properties, confidence, created_at)
       VALUES (?, ?, ?, 'employment', ?, ?, ?)`,
      [
        employment.id,
        employment.contact_id,
        employment.company_id,
        JSON.stringify({
          role: employment.role,
          start_date: employment.start_date,
          end_date: employment.end_date,
          is_primary: employment.is_primary,
          detection_method: employment.detection_method
        }),
        employment.confidence_score,
        employment.created_at
      ]
    );

    logger.info('Employment relationship created', {
      employmentId: employment.id,
      contactId,
      companyId,
      isPrimary: employment.is_primary
    });

    return { employment, isNew: true };
  }

  /**
   * Retrieves employment relationship by ID
   */
  async getEmploymentById(employmentId: string): Promise<CompanyEmployment | null> {
    try {
      const relation = await this.db.dbGet(
        'SELECT * FROM relations WHERE id = ? AND type = \'employment\'',
        [employmentId]
      );

      if (!relation) {
        return null;
      }

      return this.relationToEmployment(relation);
    } catch (error) {
      logger.error('Error retrieving employment by ID', {
        employmentId,
        error: error instanceof Error ? error.message : String(error)
      });
      return null;
    }
  }

  /**
   * Updates an existing employment relationship
   */
  async updateEmployment(
    employmentId: string,
    updates: Partial<EmploymentCreationOptions>
  ): Promise<CompanyEmployment | null> {
    try {
      // Get existing employment
      const existing = await this.getEmploymentById(employmentId);
      if (!existing) {
        throw new Error('Employment relationship not found');
      }

      // Validate updates
      const updatedData = {
        contact_id: existing.contact_id,
        company_id: existing.company_id,
        role: updates.role ?? existing.role,
        start_date: updates.start_date ?? existing.start_date,
        end_date: updates.end_date ?? existing.end_date,
        is_primary: updates.is_primary ?? existing.is_primary,
        detection_method: updates.detection_method ?? existing.detection_method
      };

      const validation = this.validator.validateEmploymentData(updatedData);
      if (!validation.isValid) {
        throw new Error(`Invalid employment data: ${validation.errors.join(', ')}`);
      }

      // If setting as primary, unset other primary employments
      if (updates.is_primary && !existing.is_primary) {
        await this.unsetPrimaryEmployments(existing.contact_id, employmentId);
      }

      // Update the relation
      const properties = {
        role: updatedData.role,
        start_date: updatedData.start_date,
        end_date: updatedData.end_date,
        is_primary: updatedData.is_primary,
        detection_method: updatedData.detection_method
      };

      await this.db.dbRun(
        'UPDATE relations SET properties = ?, confidence = ? WHERE id = ?',
        [
          JSON.stringify(properties),
          updates.confidence_score ?? existing.confidence_score,
          employmentId
        ]
      );

      logger.info('Employment relationship updated', { employmentId });

      // Return updated employment
      return await this.getEmploymentById(employmentId);
    } catch (error) {
      logger.error('Error updating employment', {
        employmentId,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Deletes an employment relationship
   */
  async deleteEmployment(employmentId: string): Promise<boolean> {
    try {
      const result = await this.db.dbRun(
        'DELETE FROM relations WHERE id = ? AND type = \'employment\'',
        [employmentId]
      );

      const deleted = result.changes > 0;
      if (deleted) {
        logger.info('Employment relationship deleted', { employmentId });
      }

      return deleted;
    } catch (error) {
      logger.error('Error deleting employment', {
        employmentId,
        error: error instanceof Error ? error.message : String(error)
      });
      return false;
    }
  }

  /**
   * Gets all employment relationships for a contact
   */
  async getContactEmployments(contactId: string): Promise<CompanyEmployment[]> {
    try {
      const relations = await this.db.dbAll(
        'SELECT * FROM relations WHERE from_entity_id = ? AND type = \'employment\' ORDER BY created_at DESC',
        [contactId]
      );

      return relations.map(relation => this.relationToEmployment(relation));
    } catch (error) {
      logger.error('Error retrieving contact employments', {
        contactId,
        error: error instanceof Error ? error.message : String(error)
      });
      return [];
    }
  }

  /**
   * Gets all employment relationships for a company
   */
  async getCompanyEmployments(companyId: string): Promise<CompanyEmployment[]> {
    try {
      const relations = await this.db.dbAll(
        'SELECT * FROM relations WHERE to_entity_id = ? AND type = \'employment\' ORDER BY created_at DESC',
        [companyId]
      );

      return relations.map(relation => this.relationToEmployment(relation));
    } catch (error) {
      logger.error('Error retrieving company employments', {
        companyId,
        error: error instanceof Error ? error.message : String(error)
      });
      return [];
    }
  }

  /**
   * Safely parses JSON properties with error handling
   */
  private safeParseJSON(jsonString: string | null, defaultValue: any = {}): any {
    if (!jsonString) {
      return defaultValue;
    }

    try {
      return JSON.parse(jsonString);
    } catch (error) {
      logger.warn('JSON parsing error in employment properties', {
        jsonString,
        error: error instanceof Error ? error.message : String(error)
      });
      return defaultValue;
    }
  }

  /**
   * Converts relation record to CompanyEmployment
   */
  private relationToEmployment(relation: any): CompanyEmployment {
    const properties = this.safeParseJSON(relation.properties);
    return {
      id: relation.id,
      contact_id: relation.from_entity_id,
      company_id: relation.to_entity_id,
      role: properties.role,
      start_date: properties.start_date,
      end_date: properties.end_date,
      is_primary: Boolean(properties.is_primary),
      confidence_score: relation.confidence || 1.0,
      detection_method: properties.detection_method || 'manual',
      created_at: relation.created_at
    };
  }

  /**
   * Unsets primary employment for all other employments of a contact
   */
  private async unsetPrimaryEmployments(contactId: string, excludeEmploymentId?: string): Promise<void> {
    try {
      // Get all employment relations for this contact
      let query = 'SELECT id, properties FROM relations WHERE from_entity_id = ? AND type = \'employment\'';
      const params = [contactId];

      if (excludeEmploymentId) {
        query += ' AND id != ?';
        params.push(excludeEmploymentId);
      }

      const otherEmployments = await this.db.dbAll(query, params);

      // Update each to set is_primary to false
      for (const emp of otherEmployments) {
        const props = this.safeParseJSON(emp.properties);
        props.is_primary = false;

        try {
          await this.db.dbRun(
            'UPDATE relations SET properties = ? WHERE id = ?',
            [JSON.stringify(props), emp.id]
          );
        } catch (error) {
          logger.warn('Failed to update employment relation properties', {
            relationId: emp.id,
            error: error instanceof Error ? error.message : String(error)
          });
        }
      }
    } catch (error) {
      logger.error('Error unsetting primary employments', {
        contactId,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
}