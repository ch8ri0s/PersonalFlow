import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { CompanyEntityMixin } from './CompanyEntityMixin';
import { ServiceResult } from '../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { Company, CompanyEmployment } from './CompanyService';
import crypto from 'crypto';
import { parseProperties, parseEmploymentProperties } from '../../utils/jsonValidation';

export interface EmploymentMetadata {
  role?: string;
  jobTitle?: string;
  startDate?: string;
  endDate?: string;
  isPrimary?: boolean;
  detectionMethod?: CompanyEmployment['detection_method'];
  customTitle?: string;
}

export interface EmploymentHistory {
  currentCompany?: Company;
  previousCompanies: Company[];
  allEmployments: CompanyEmployment[];
}

export interface CompanyEmployees {
  company: Company;
  employees: Array<{
    contactId: string;
    contactName: string;
    employment: CompanyEmployment;
  }>;
  totalCount: number;
}

/**
 * CompanyRelationshipService - Manages company-contact employment relationships
 *
 * Extracted from CompanyIntelligenceService and CompanyExtractionService to centralize
 * all relationship management logic. This service handles:
 * - Employment creation and updates
 * - Employment history tracking
 * - Relationship transfers during merges
 * - Employment queries and analytics
 */
export class CompanyRelationshipService extends DatabaseTransactionMixin {
  private companyEntityHelper = new CompanyEntityMixin();

  constructor(db: DatabaseService) {
    super(db);
  }

  async initialize(): Promise<void> {
    logger.info('CompanyRelationshipService initialized');
  }

  async shutdown(): Promise<void> {
    logger.info('CompanyRelationshipService shut down');
  }

  // ==================== Core Employment Management ====================

  /**
   * Create employment relationship between contact and company
   */
  async createEmployment(
    contactId: string,
    companyId: string,
    metadata: EmploymentMetadata = {}
  ): Promise<ServiceResult<CompanyEmployment>> {
    return await baseWithServiceErrorHandling(
      async (): Promise<CompanyEmployment> => {
        return await this.performEmploymentCreation(contactId, companyId, metadata);
      },
      createErrorContext('createEmployment', 'CompanyRelationshipService')
    );
  }

  /**
   * Internal method to handle employment creation logic
   */
  private async performEmploymentCreation(
    contactId: string,
    companyId: string,
    metadata: EmploymentMetadata
  ): Promise<CompanyEmployment> {
    // Validate inputs
    if (!contactId || !companyId) {
      throw new Error('Both contactId and companyId are required');
    }

    // Check if employment already exists
    const existing = await this.getEmployment(contactId, companyId);
    if (existing.success && existing.data) {
      logger.info('Employment relationship already exists', {
        contactId,
        companyId,
        existingId: existing.data.id
      });
      return existing.data;
    }

    // If setting as primary, unset other primary employments
    if (metadata.isPrimary) {
      await this.unsetPrimaryEmployments(contactId);
    }

    const employment = this.buildEmploymentRecord(contactId, companyId, metadata);
    await this.insertEmploymentRecord(employment, metadata);

    logger.info('Employment relationship created', {
      employmentId: employment.id,
      contactId,
      companyId,
      isPrimary: employment.is_primary,
      detectionMethod: employment.detection_method
    });

    return employment;
  }

  /**
   * Build employment record from metadata
   */
  private buildEmploymentRecord(
    contactId: string,
    companyId: string,
    metadata: EmploymentMetadata
  ): CompanyEmployment {
    return {
      id: crypto.randomUUID(),
      contact_id: contactId,
      company_id: companyId,
      role: metadata.role || metadata.jobTitle,
      start_date: metadata.startDate,
      end_date: metadata.endDate,
      is_primary: metadata.isPrimary || false,
      confidence_score: 0.8,
      detection_method: metadata.detectionMethod || 'manual',
      created_at: new Date().toISOString(),
    };
  }

  /**
   * Insert employment record into database
   */
  private async insertEmploymentRecord(
    employment: CompanyEmployment,
    metadata: EmploymentMetadata
  ): Promise<void> {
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
          detection_method: employment.detection_method,
          custom_title: metadata.customTitle,
        }),
        employment.confidence_score,
        employment.created_at,
      ]
    );
  }

  /**
   * Update existing employment relationship
   */
  async updateEmployment(
    relationId: string,
    updates: Partial<EmploymentMetadata>
  ): Promise<ServiceResult<CompanyEmployment>> {
    return await baseWithServiceErrorHandling(
      async (): Promise<CompanyEmployment> => {
        return await this.performEmploymentUpdate(relationId, updates);
      },
      createErrorContext('updateEmployment', 'CompanyRelationshipService')
    );
  }

  /**
   * Internal method to handle employment update logic
   */
  private async performEmploymentUpdate(
    relationId: string,
    updates: Partial<EmploymentMetadata>
  ): Promise<CompanyEmployment> {
    const existingRelation = await this.getExistingRelation(relationId);
    const properties = this.parseRelationProperties(existingRelation, relationId);

    // If setting as primary, unset other primary employments
    if (updates.isPrimary) {
      await this.unsetPrimaryEmployments(existingRelation.from_entity_id);
    }

    const updatedProperties = this.mergeEmploymentUpdates(properties, updates);
    await this.updateRelationRecord(relationId, updatedProperties);

    // Return updated employment
    const updatedRelation = await this.db.dbGet(
      "SELECT * FROM relations WHERE id = ? AND type = 'employment'",
      [relationId]
    );

    return this.relationToEmployment(updatedRelation);
  }

  /**
   * Get existing relation by ID
   */
  private async getExistingRelation(relationId: string): Promise<any> {
    const existingRelation = await this.db.dbGet(
      "SELECT * FROM relations WHERE id = ? AND type = 'employment'",
      [relationId]
    );

    if (!existingRelation) {
      throw new Error(`Employment relation not found: ${relationId}`);
    }

    return existingRelation;
  }

  /**
   * Parse relation properties safely
   */
  private parseRelationProperties(relation: any, relationId: string): any {
    return parseProperties(relation.properties, {
      context: `relation properties for ${relationId}`,
      logErrors: true
    });
  }

  /**
   * Merge employment updates with existing properties
   */
  private mergeEmploymentUpdates(properties: any, updates: Partial<EmploymentMetadata>): any {
    return {
      ...properties,
      role: updates.role || updates.jobTitle || properties.role,
      start_date: updates.startDate || properties.start_date,
      end_date: updates.endDate || properties.end_date,
      is_primary: updates.isPrimary !== undefined ? updates.isPrimary : properties.is_primary,
      detection_method: updates.detectionMethod || properties.detection_method,
      custom_title: updates.customTitle || properties.custom_title,
    };
  }

  /**
   * Update relation record in database
   */
  private async updateRelationRecord(relationId: string, updatedProperties: any): Promise<void> {
    await this.db.dbRun(
      `UPDATE relations
       SET properties = ?, updated_at = ?
       WHERE id = ? AND type = 'employment'`,
      [
        JSON.stringify(updatedProperties),
        new Date().toISOString(),
        relationId
      ]
    );
  }

  /**
   * Get employment relationship between contact and company
   */
  async getEmployment(
    contactId: string,
    companyId: string
  ): Promise<ServiceResult<CompanyEmployment | null>> {
    return await baseWithServiceErrorHandling(
      async (): Promise<CompanyEmployment | null> => {
        const relation = await this.db.dbGet(
          "SELECT * FROM relations WHERE from_entity_id = ? AND to_entity_id = ? AND type = 'employment'",
          [contactId, companyId]
        );

        if (!relation) {
          return null;
        }

        return this.relationToEmployment(relation);
      },
      createErrorContext('getEmployment', 'CompanyRelationshipService')
    );
  }

  /**
   * End employment relationship (set end date)
   */
  async endEmployment(
    contactId: string,
    companyId: string,
    endDate?: string
  ): Promise<ServiceResult<CompanyEmployment>> {
    return await baseWithServiceErrorHandling(
      async (): Promise<CompanyEmployment> => {
        const existingResult = await this.getEmployment(contactId, companyId);
        if (!existingResult.success || !existingResult.data) {
          throw new Error('Employment relationship not found');
        }

        const employment = existingResult.data;
        const updateResult = await this.updateEmployment(employment.id, {
          endDate: endDate || new Date().toISOString(),
          isPrimary: false, // Ended employment cannot be primary
        });

        if (!updateResult.success || !updateResult.data) {
          throw new Error('Failed to update employment');
        }

        logger.info('Employment ended', {
          contactId,
          companyId,
          employmentId: employment.id,
          endDate: endDate || new Date().toISOString()
        });

        return updateResult.data;
      },
      createErrorContext('endEmployment', 'CompanyRelationshipService')
    );
  }

  // ==================== Employment Queries ====================

  /**
   * Get all employments for a contact
   */
  async getContactEmployments(contactId: string): Promise<ServiceResult<CompanyEmployment[]>> {
    return await baseWithServiceErrorHandling(
      async (): Promise<CompanyEmployment[]> => {
        const relations = await this.db.dbAll(
          `SELECT * FROM relations
           WHERE from_entity_id = ? AND type = 'employment'
           ORDER BY created_at DESC`,
          [contactId]
        );

        return relations.map(relation => this.relationToEmployment(relation));
      },
      createErrorContext('getContactEmployments', 'CompanyRelationshipService')
    );
  }

  /**
   * Get all employees for a company
   */
  async getCompanyEmployees(companyId: string): Promise<ServiceResult<CompanyEmployees>> {
    return await baseWithServiceErrorHandling(
      async (): Promise<CompanyEmployees> => {
        // Get company details
        const company = await this.companyEntityHelper.getCompanyById(this.db, companyId);
        if (!company) {
          throw new Error(`Company not found: ${companyId}`);
        }

        // Get all employment relations for this company
        const relations = await this.db.dbAll(
          `SELECT r.*, e.name as contact_name
           FROM relations r
           JOIN entities e ON r.from_entity_id = e.id
           WHERE r.to_entity_id = ? AND r.type = 'employment' AND e.type = 'Contact'
           ORDER BY r.created_at DESC`,
          [companyId]
        );

        const employees = relations.map(relation => ({
          contactId: relation.from_entity_id,
          contactName: relation.contact_name,
          employment: this.relationToEmployment(relation)
        }));

        return {
          company,
          employees,
          totalCount: employees.length
        };
      },
      createErrorContext('getCompanyEmployees', 'CompanyRelationshipService')
    );
  }

  /**
   * Get current company for a contact
   */
  async getCurrentCompany(contactId: string): Promise<ServiceResult<Company | null>> {
    return await baseWithServiceErrorHandling(
      async (): Promise<Company | null> => {
        // Look for primary employment first
        const primaryRelation = await this.db.dbGet(
          `SELECT r.to_entity_id FROM relations r
           WHERE r.from_entity_id = ? AND r.type = 'employment'
           AND JSON_EXTRACT(r.properties, '$.is_primary') = 1`,
          [contactId]
        );

        if (primaryRelation) {
          return await this.companyEntityHelper.getCompanyById(this.db, primaryRelation.to_entity_id);
        }

        // Fallback to most recent employment without end date
        const currentRelation = await this.db.dbGet(
          `SELECT r.to_entity_id FROM relations r
           WHERE r.from_entity_id = ? AND r.type = 'employment'
           AND (JSON_EXTRACT(r.properties, '$.end_date') IS NULL
                OR JSON_EXTRACT(r.properties, '$.end_date') = '')
           ORDER BY r.created_at DESC
           LIMIT 1`,
          [contactId]
        );

        if (currentRelation) {
          return await this.companyEntityHelper.getCompanyById(this.db, currentRelation.to_entity_id);
        }

        return null;
      },
      createErrorContext('getCurrentCompany', 'CompanyRelationshipService')
    );
  }

  /**
   * Get previous companies for a contact (excluding current)
   */
  async getPreviousCompanies(contactId: string): Promise<ServiceResult<Company[]>> {
    return await baseWithServiceErrorHandling(
      async (): Promise<Company[]> => {
        const currentCompanyResult = await this.getCurrentCompany(contactId);
        const currentCompanyId = currentCompanyResult.success && currentCompanyResult.data
          ? currentCompanyResult.data.id
          : null;

        let query = `
          SELECT DISTINCT r.to_entity_id
          FROM relations r
          WHERE r.from_entity_id = ? AND r.type = 'employment'
        `;
        const params = [contactId];

        if (currentCompanyId) {
          query += ' AND r.to_entity_id != ?';
          params.push(currentCompanyId);
        }

        query += ' ORDER BY r.created_at DESC';

        const relations = await this.db.dbAll(query, params);

        const companies: Company[] = [];
        for (const relation of relations) {
          const company = await this.companyEntityHelper.getCompanyById(this.db, relation.to_entity_id);
          if (company) {
            companies.push(company);
          }
        }

        return companies;
      },
      createErrorContext('getPreviousCompanies', 'CompanyRelationshipService')
    );
  }

  /**
   * Get complete employment history for a contact
   */
  async getEmploymentHistory(contactId: string): Promise<ServiceResult<EmploymentHistory>> {
    return await baseWithServiceErrorHandling(
      async (): Promise<EmploymentHistory> => {
        const [currentCompanyResult, previousCompaniesResult, employmentResult] = await Promise.all([
          this.getCurrentCompany(contactId),
          this.getPreviousCompanies(contactId),
          this.getContactEmployments(contactId)
        ]);

        const allEmployments = employmentResult.success ? employmentResult.data || [] : [];

        return {
          currentCompany: currentCompanyResult.success ? currentCompanyResult.data || undefined : undefined,
          previousCompanies: previousCompaniesResult.success ? previousCompaniesResult.data || [] : [],
          allEmployments
        };
      },
      createErrorContext('getEmploymentHistory', 'CompanyRelationshipService')
    );
  }

  // ==================== Relationship Transfer (for merges) ====================

  /**
   * Transfer all employment relationships from one company to another
   * Used during company merges
   */
  async transferEmployments(
    fromCompanyId: string,
    toCompanyId: string
  ): Promise<ServiceResult<{ transferred: number; duplicatesRemoved: number }>> {
    return await baseWithServiceErrorHandling(
      async (): Promise<{ transferred: number; duplicatesRemoved: number }> => {
        // Transfer employment relationships in relations table
        const transferResult = await this.db.dbRun(
          'UPDATE relations SET to_entity_id = ? WHERE to_entity_id = ? AND type = \'employment\'',
          [toCompanyId, fromCompanyId]
        );

        // Handle duplicate employment relationships
        const duplicateEmployments = await this.db.dbAll(`
          SELECT from_entity_id, COUNT(*) as count
          FROM relations
          WHERE to_entity_id = ? AND type = 'employment'
          GROUP BY from_entity_id
          HAVING count > 1
        `, [toCompanyId]);

        let duplicatesRemoved = 0;

        // Keep only the most recent employment for each contact
        for (const dup of duplicateEmployments) {
          const employments = await this.db.dbAll(
            'SELECT id FROM relations WHERE to_entity_id = ? AND from_entity_id = ? AND type = \'employment\' ORDER BY created_at DESC',
            [toCompanyId, dup.from_entity_id]
          );

          // Delete all but the first (most recent)
          for (let i = 1; i < employments.length; i++) {
            await this.db.dbRun('DELETE FROM relations WHERE id = ?', [employments[i].id]);
            duplicatesRemoved++;
          }
        }

        logger.info('Employment relationships transferred', {
          fromCompanyId,
          toCompanyId,
          transferred: transferResult.changes || 0,
          duplicatesRemoved
        });

        return {
          transferred: transferResult.changes || 0,
          duplicatesRemoved
        };
      },
      createErrorContext('transferEmployments', 'CompanyRelationshipService')
    );
  }

  // ==================== Company Intelligence Context ====================

  /**
   * Get professional context recommendations for a contact
   */
  async getContactCompanyContext(contactId: string): Promise<ServiceResult<{
    currentCompany?: Company;
    previousCompanies: Company[];
    industryContext: {
      primaryIndustry?: string;
      relatedIndustries: string[];
      industryTrends: string[];
    };
    recommendations: Array<{
      type: 'connection' | 'opportunity' | 'insight';
      message: string;
      relevance: number;
    }>;
  }>> {
    return await baseWithServiceErrorHandling(
      async () => {
        const historyResult = await this.getEmploymentHistory(contactId);
        if (!historyResult.success || !historyResult.data) {
          throw new Error('Failed to get employment history');
        }

        const { currentCompany, previousCompanies } = historyResult.data;
        const allCompanies = [currentCompany, ...previousCompanies].filter(Boolean) as Company[];
        const industries = allCompanies.map(c => c.industry).filter(Boolean) as string[];

        const industryContext = {
          primaryIndustry: industries[0],
          relatedIndustries: [...new Set(industries.slice(1))],
          industryTrends: await this.getIndustryTrends(industries[0])
        };

        const recommendations = await this.generateContextRecommendations(
          contactId,
          currentCompany,
          allCompanies,
          industryContext
        );

        return {
          currentCompany,
          previousCompanies,
          industryContext,
          recommendations
        };
      },
      createErrorContext('getContactCompanyContext', 'CompanyRelationshipService')
    );
  }

  // ==================== Helper Methods ====================

  /**
   * Convert relation record to CompanyEmployment
   */
  private relationToEmployment(relation: any): CompanyEmployment {
    const properties = parseEmploymentProperties(relation.properties, {
      context: 'relation to employment conversion'
    });
    return {
      id: relation.id,
      contact_id: relation.from_entity_id,
      company_id: relation.to_entity_id,
      role: typeof properties.role === 'string' ? properties.role : undefined,
      start_date: typeof properties.start_date === 'string' ? properties.start_date : undefined,
      end_date: typeof properties.end_date === 'string' ? properties.end_date : undefined,
      is_primary: Boolean(properties.is_primary),
      confidence_score: relation.confidence || 1.0,
      detection_method: (properties.detection_method === 'linkedin' ||
                        properties.detection_method === 'manual' ||
                        properties.detection_method === 'ai_inference' ||
                        properties.detection_method === 'email_domain')
                       ? properties.detection_method : 'manual',
      created_at: relation.created_at,
    };
  }

  /**
   * Unset all primary employments for a contact
   */
  private async unsetPrimaryEmployments(contactId: string): Promise<void> {
    const otherEmployments = await this.db.dbAll(
      "SELECT id, properties FROM relations WHERE from_entity_id = ? AND type = 'employment'",
      [contactId]
    );

    for (const emp of otherEmployments) {
      const props = parseEmploymentProperties(emp.properties, {
        context: 'updating non-primary employment'
      });
      props.is_primary = false;
      await this.db.dbRun(
        'UPDATE relations SET properties = ? WHERE id = ?',
        [JSON.stringify(props), emp.id]
      );
    }
  }

  /**
   * Get industry trends (simplified)
   */
  private async getIndustryTrends(industry?: string): Promise<string[]> {
    if (!industry) return [];
    const trendMap: Record<string, string[]> = {
      'Technology': ['AI adoption', 'Digital transformation'],
      'Finance': ['Fintech disruption', 'Digital banking'],
      'Healthcare': ['Telemedicine', 'AI diagnostics'],
      'Retail': ['E-commerce growth', 'Sustainability']
    };
    return trendMap[industry] || ['Industry transformation'];
  }

  /**
   * Generate context-aware recommendations (simplified)
   */
  private async generateContextRecommendations(
    contactId: string,
    currentCompany: Company | undefined,
    companies: Company[],
    industryContext: any
  ): Promise<Array<{ type: 'connection' | 'opportunity' | 'insight'; message: string; relevance: number }>> {
    const recommendations: Array<{ type: 'connection' | 'opportunity' | 'insight'; message: string; relevance: number }> = [];

    if (currentCompany) {
      const colleaguesResult = await this.getCompanyEmployees(currentCompany.id);
      if (colleaguesResult.success && colleaguesResult.data) {
        const colleaguesCount = colleaguesResult.data.employees.length - 1;
        if (colleaguesCount > 0) {
          recommendations.push({
            type: 'connection',
            message: `${colleaguesCount} other contacts work at ${currentCompany.name}`,
            relevance: 0.9
          });
        }
      }
    }

    if (industryContext.primaryIndustry) {
      recommendations.push({
        type: 'insight',
        message: `Contact has experience in ${industryContext.primaryIndustry}`,
        relevance: 0.7
      });
    }

    if (companies.length > 2) {
      recommendations.push({
        type: 'opportunity',
        message: `Contact has worked at ${companies.length} companies`,
        relevance: 0.8
      });
    }

    return recommendations.sort((a, b) => b.relevance - a.relevance);
  }
}