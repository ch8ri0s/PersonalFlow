// @ts-nocheck
import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { CompanyEntityMixin } from './CompanyEntityMixin';
import { Company } from './CompanyService';

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  score: number; // 0-1 completeness score
  missingFields: string[];
  suggestions: string[];
}

export interface DataQualityReport {
  companyId: string;
  completenessScore: number;
  dataQualityScore: number;
  lastValidated: string;
  issues: Array<{
    field: string;
    severity: 'error' | 'warning' | 'info';
    message: string;
    suggestion?: string;
  }>;
}

/**
 * CompanyValidationService - Validates company data integrity and quality
 */
export class CompanyValidationService extends DatabaseTransactionMixin {
  private companyEntityHelper = new CompanyEntityMixin();
  
  // Required fields for basic company profile
  private readonly REQUIRED_FIELDS = ['name'];
  
  // Recommended fields for complete profile
  private readonly RECOMMENDED_FIELDS = [
    'name', 'domain', 'industry', 'sector', 'website', 'description'
  ];

  // Field validation rules
  private readonly VALIDATION_RULES = {
    name: {
      minLength: 1,
      maxLength: 255,
      pattern: /^[a-zA-Z0-9\s&.,'-]+$/,
      required: true
    },
    domain: {
      pattern: /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
      maxLength: 100
    },
    website: {
      pattern: /^https?:\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/,
      maxLength: 255
    },
    industry: {
      maxLength: 100,
      enum: [
        'Technology', 'Healthcare', 'Finance', 'Manufacturing', 'Retail',
        'Professional Services', 'Energy', 'Transportation', 'Media',
        'Real Estate', 'Education', 'Government', 'Non-profit', 'Other'
      ]
    },
    sector: {
      maxLength: 100
    },
    size: {
      enum: ['startup', 'small', 'medium', 'large', 'enterprise']
    },
    location: {
      maxLength: 255
    },
    description: {
      maxLength: 1000,
      minLength: 10
    },
    ceo: {
      maxLength: 100,
      pattern: /^[a-zA-Z\s.,'-]+$/
    },
    revenue: {
      maxLength: 50
    },
    country: {
      maxLength: 50,
      pattern: /^[a-zA-Z\s]+$/
    },
    stock_symbol: {
      maxLength: 10,
      pattern: /^[A-Z]{1,5}$/
    },
    employees: {
      min: 0,
      max: 10000000
    },
    founded: {
      min: 1800,
      max: new Date().getFullYear()
    },
    confidence_score: {
      min: 0,
      max: 1
    }
  };

  constructor(db: DatabaseService) {
    super(db);
  }

  async initialize(): Promise<void> {
    logger.info('CompanyValidationService initialized');
  }

  async shutdown(): Promise<void> {
    logger.info('CompanyValidationService shut down');
  }

  /**
   * Validate company data according to rules
   */
  async validateCompany(companyData: Partial<Company>, isUpdate = false): Promise<ValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    const missingFields: string[] = [];
    const suggestions: string[] = [];

    // Check required fields (only for creation, not updates)
    if (!isUpdate) {
      for (const field of this.REQUIRED_FIELDS) {
        const value = companyData[field as keyof Company];
        if (!value || (typeof value === 'string' && value.trim() === '')) {
          errors.push(`${field} is required`);
          missingFields.push(field);
        }
      }
    }

    // Validate each provided field
    for (const [field, value] of Object.entries(companyData)) {
      if (value == null || value === '') continue;

      const rule = this.VALIDATION_RULES[field as keyof typeof this.VALIDATION_RULES];
      if (!rule) continue;

      const fieldErrors = this.validateField(field, value, rule);
      errors.push(...fieldErrors);
    }

    // Check for recommended fields
    for (const field of this.RECOMMENDED_FIELDS) {
      const value = companyData[field as keyof Company];
      if (!value || (typeof value === 'string' && value.trim() === '')) {
        missingFields.push(field);
        warnings.push(`${field} is recommended for complete profile`);
      }
    }

    // Business logic validations
    const businessValidations = this.validateBusinessLogic(companyData);
    errors.push(...businessValidations.errors);
    warnings.push(...businessValidations.warnings);
    suggestions.push(...businessValidations.suggestions);

    // Calculate completeness score
    const totalRecommendedFields = this.RECOMMENDED_FIELDS.length;
    const completedFields = this.RECOMMENDED_FIELDS.filter(field => {
      const value = companyData[field as keyof Company];
      return value && (typeof value !== 'string' || value.trim() !== '');
    }).length;
    
    const score = completedFields / totalRecommendedFields;

    const result: ValidationResult = {
      isValid: errors.length === 0,
      errors,
      warnings,
      score,
      missingFields,
      suggestions
    };

    return result;
  }

  /**
   * Generate comprehensive data quality report for a company
   */
  async generateDataQualityReport(companyId: string): Promise<DataQualityReport> {
    const company = await this.companyEntityHelper['getCompanyById'](this.db, companyId);

    if (!company) {
      throw new Error('Company not found');
    }

    const validation = await this.validateCompany(company, true);
    const issues = [];

    // Convert validation results to issues
    for (const error of validation.errors) {
      issues.push({
        field: 'unknown',
        severity: 'error' as const,
        message: error
      });
    }

    for (const warning of validation.warnings) {
      issues.push({
        field: 'unknown',
        severity: 'warning' as const,
        message: warning
      });
    }

    // Add specific data quality checks
    const qualityIssues = await this.performDataQualityChecks(company);
    issues.push(...qualityIssues);

    // Calculate data quality score (different from completeness)
    const dataQualityScore = this.calculateDataQualityScore(company, issues);

    const report: DataQualityReport = {
      companyId,
      completenessScore: validation.score,
      dataQualityScore,
      lastValidated: new Date().toISOString(),
      issues
    };

    logger.info('Generated data quality report', {
      companyId,
      completenessScore: validation.score,
      dataQualityScore,
      issueCount: issues.length
    });

    return report;
  }

  /**
   * Validate multiple companies and return batch results
   */
  async validateBatch(companyIds: string[]): Promise<Map<string, ValidationResult>> {
    const results = new Map<string, ValidationResult>();

    const entities = await this.db.dbAll(
      `SELECT * FROM entities WHERE type = 'company' AND id IN (${companyIds.map(() => '?').join(',')})`,
      companyIds
    );
    const companies = entities.map(e => this.companyEntityHelper['entityToCompany'](e)).filter(Boolean) as Company[];

    for (const company of companies) {
      const validation = await this.validateCompany(company, true);
      results.set(company.id, validation);
    }

    return results;
  }

  /**
   * Get validation statistics for all companies
   */
  async getValidationStatistics(): Promise<{
    totalCompanies: number;
    validCompanies: number;
    averageCompletenessScore: number;
    averageDataQualityScore: number;
    commonIssues: Array<{ issue: string; count: number }>;
  }> {
    const companies = await this.companyEntityHelper['getAllCompanies'](this.db);
    
    let validCount = 0;
    let totalCompleteness = 0;
    let totalDataQuality = 0;
    const issueMap = new Map<string, number>();

    for (const company of companies) {
      const validation = await this.validateCompany(company, true);
      const report = await this.generateDataQualityReport(company.id);

      if (validation.isValid) validCount++;
      totalCompleteness += validation.score;
      totalDataQuality += report.dataQualityScore;

      // Collect issues
      for (const error of validation.errors) {
        issueMap.set(error, (issueMap.get(error) || 0) + 1);
      }
      for (const warning of validation.warnings) {
        issueMap.set(warning, (issueMap.get(warning) || 0) + 1);
      }
    }

    const commonIssues = Array.from(issueMap.entries())
      .map(([issue, count]) => ({ issue, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return {
      totalCompanies: companies.length,
      validCompanies: validCount,
      averageCompletenessScore: companies.length > 0 ? totalCompleteness / companies.length : 0,
      averageDataQualityScore: companies.length > 0 ? totalDataQuality / companies.length : 0,
      commonIssues
    };
  }

  // ==================== Private Helper Methods ====================

  private validateField(field: string, value: any, rule: any): string[] {
    const errors: string[] = [];

    // Type-specific validations
    if (typeof value === 'string') {
      if (rule.minLength && value.length < rule.minLength) {
        errors.push(`${field} must be at least ${rule.minLength} characters`);
      }
      if (rule.maxLength && value.length > rule.maxLength) {
        errors.push(`${field} must not exceed ${rule.maxLength} characters`);
      }
      if (rule.pattern && !rule.pattern.test(value)) {
        errors.push(`${field} has invalid format`);
      }
      if (rule.enum && !rule.enum.includes(value)) {
        errors.push(`${field} must be one of: ${rule.enum.join(', ')}`);
      }
    }

    if (typeof value === 'number') {
      if (rule.min !== undefined && value < rule.min) {
        errors.push(`${field} must be at least ${rule.min}`);
      }
      if (rule.max !== undefined && value > rule.max) {
        errors.push(`${field} must not exceed ${rule.max}`);
      }
    }

    return errors;
  }

  private validateBusinessLogic(companyData: Partial<Company>): {
    errors: string[];
    warnings: string[];
    suggestions: string[];
  } {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];

    // Domain and website consistency
    if (companyData.domain && companyData.website) {
      if (!companyData.website.includes(companyData.domain)) {
        warnings.push('Domain and website do not match');
        suggestions.push('Ensure domain and website are consistent');
      }
    }

    // Founded year validation
    if (companyData.founded) {
      const currentYear = new Date().getFullYear();
      if (companyData.founded > currentYear) {
        errors.push('Founded year cannot be in the future');
      }
      if (companyData.founded < 1800) {
        warnings.push('Founded year seems unusually early');
      }
    }

    // Employee count vs size consistency
    if (companyData.employees && companyData.size) {
      const sizeMapping = {
        startup: [1, 10],
        small: [11, 50],
        medium: [51, 250],
        large: [251, 1000],
        enterprise: [1001, Infinity]
      };

      const range = sizeMapping[companyData.size as keyof typeof sizeMapping];
      if (range && (companyData.employees < range[0] || companyData.employees > range[1])) {
        warnings.push('Employee count does not match company size classification');
        suggestions.push('Review company size or employee count for accuracy');
      }
    }

    // Industry and sector consistency
    if (companyData.industry && companyData.sector) {
      const industryKeywords = {
        Technology: ['software', 'hardware', 'it', 'tech', 'digital'],
        Healthcare: ['medical', 'health', 'pharma', 'bio'],
        Finance: ['bank', 'financ', 'invest', 'insurance'],
        Manufacturing: ['manufacturing', 'industrial', 'production'],
        Retail: ['retail', 'commerce', 'store', 'shop']
      };

      const keywords = industryKeywords[companyData.industry as keyof typeof industryKeywords];
      if (keywords && companyData.sector) {
        const sectorLower = companyData.sector.toLowerCase();
        const hasMatch = keywords.some(keyword => sectorLower.includes(keyword));
        if (!hasMatch) {
          warnings.push('Industry and sector may not be well aligned');
        }
      }
    }

    // Confidence score validation
    if (companyData.confidence_score !== undefined) {
      if (companyData.confidence_score < 0.3) {
        warnings.push('Low confidence score indicates data may need verification');
        suggestions.push('Consider manual verification of company information');
      }
    }

    return { errors, warnings, suggestions };
  }

  private async performDataQualityChecks(company: Company): Promise<Array<{
    field: string;
    severity: 'error' | 'warning' | 'info';
    message: string;
    suggestion?: string;
  }>> {
    const issues = [];

    // Check for duplicate companies
    const duplicates = await this.findPotentialDuplicates(company);
    if (duplicates.length > 0) {
      issues.push({
        field: 'duplicate',
        severity: 'warning' as const,
        message: `Potential duplicate companies found (${duplicates.length})`,
        suggestion: 'Review and merge duplicate entries'
      });
    }

    // Check data freshness
    if (company.updated_at) {
      const lastUpdate = new Date(company.updated_at);
      const daysSinceUpdate = (Date.now() - lastUpdate.getTime()) / (1000 * 60 * 60 * 24);
      
      if (daysSinceUpdate > 365) {
        issues.push({
          field: 'updated_at',
          severity: 'info' as const,
          message: 'Company data is over 1 year old',
          suggestion: 'Consider refreshing company information'
        });
      }
    }

    // Check for unusual patterns
    if (company.name && company.name.length > 100) {
      issues.push({
        field: 'name',
        severity: 'warning' as const,
        message: 'Company name is unusually long',
        suggestion: 'Verify name is correctly formatted'
      });
    }

    // Check website accessibility (placeholder - would need actual HTTP check)
    if (company.website && !company.website.startsWith('http')) {
      issues.push({
        field: 'website',
        severity: 'error' as const,
        message: 'Website URL is missing protocol (http/https)',
        suggestion: 'Add https:// prefix to website URL'
      });
    }

    return issues;
  }

  private calculateDataQualityScore(company: Company, issues: any[]): number {
    let score = 1.0;

    // Reduce score based on issues
    for (const issue of issues) {
      switch (issue.severity) {
        case 'error':
          score -= 0.2;
          break;
        case 'warning':
          score -= 0.1;
          break;
        case 'info':
          score -= 0.05;
          break;
      }
    }

    // Boost score for additional quality indicators
    if (company.confidence_score && company.confidence_score > 0.8) {
      score += 0.1;
    }

    if (company.description && company.description.length > 50) {
      score += 0.05;
    }

    return Math.max(0, Math.min(1, score));
  }

  private async findPotentialDuplicates(company: Company): Promise<Company[]> {
    const duplicates: Company[] = [];

    if (company.name) {
      const nameEntities = await this.db.dbAll(
        'SELECT * FROM entities WHERE type = \'Company\' AND id != ? AND LOWER(name) LIKE ? LIMIT 5',
        [company.id || 'new', `%${company.name.toLowerCase()}%`]
      );
      const nameMatches = nameEntities.map(e => this.companyEntityHelper['entityToCompany'](e)).filter(Boolean) as Company[];
      duplicates.push(...nameMatches);
    }

    if (company.domain) {
      const domainEntities = await this.db.dbAll(
        'SELECT * FROM entities WHERE type = \'Company\' AND id != ? AND JSON_EXTRACT(properties, \'$.domain\') = ? LIMIT 5',
        [company.id || 'new', company.domain.toLowerCase()]
      );
      const domainMatches = domainEntities.map(e => this.companyEntityHelper['entityToCompany'](e)).filter(Boolean) as Company[];
      duplicates.push(...domainMatches);
    }

    // Remove actual duplicates from the array
    const uniqueDuplicates = duplicates.filter((dup, index, self) => 
      index === self.findIndex(d => d.id === dup.id)
    );

    return uniqueDuplicates;
  }
}