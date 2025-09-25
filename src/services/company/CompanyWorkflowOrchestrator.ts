/**
 * CompanyWorkflowOrchestrator - Business Workflows Layer for Companies
 *
 * Coordinates complex business workflows involving companies,
 * including creation, deduplication, merging, and relationship management
 * using Knowledge Graph architecture.
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
export interface Company {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  size?: string;
  location?: string;
  website?: string;
  linkedin?: string;
  description?: string;
  logo_url?: string;
  confidence_score?: number;
  ceo?: string;
  revenue?: string;
  country?: string;
  stock_symbol?: string;
  employees?: number;
  founded?: number;
  contact_count?: number;
  created_at: string;
  updated_at: string;
}
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import {
  withServiceErrorHandling,
  createErrorContext,
} from '../../utils/serviceErrorHandler';
import { BaseService } from '../BaseService';
import {
  EntityService,
  Entity,
  CreateEntityOptions,
} from '../kg/EntityService';
import { RelationshipService } from '../kg/RelationshipService';
import {
  SearchService,
  DuplicateSearchOptions,
  SearchResult,
} from '../kg/SearchService';
import { TransactionManager } from '../kg/TransactionManager';

// Company-specific workflow interfaces
export interface CompanyWorkflowData {
  information?: {
    name: string;
    domain?: string;
    industry?: string;
    size?: string;
    location?: string;
    website?: string;
    description?: string;
    linkedin?: string;
    employees?: number;
    founded?: number;
    revenue?: string;
    ceo?: string;
  };
  deduplication?: {
    hasDuplicates: boolean;
    confidence?: number;
    possibleDuplicates?: SearchResult[];
    action?: 'merge' | 'create_new';
    skipDuplicateCheck?: boolean;
    companyId?: string;
  };
  tags?: {
    tagIds: string[];
    createMissing?: boolean;
    skipTagging?: boolean;
  };
}

export interface CompanyWorkflowResult {
  companyId: string;
  isNewCompany: boolean;
  relationshipIds: string[];
  tagIds: string[];
  duplicatesFound: SearchResult[];
  wasMerged: boolean;
}

export interface CompanyImportSource {
  type: 'csv' | 'json' | 'crunchbase' | 'linkedin';
  data: any;
  options?: {
    skipDuplicates?: boolean;
    mergeStrategy?: 'skip' | 'merge' | 'create_new';
    fieldMapping?: Record<string, string>;
    autoTag?: boolean;
  };
}

export interface CompanyImportResult {
  totalProcessed: number;
  imported: number;
  skipped: number;
  merged: number;
  failed: number;
  companies: Company[];
  errors: Array<{ row: number; error: string }>;
}

export interface CompanyMergeOptions {
  primaryCompanyId: string;
  duplicateCompanyId: string;
  resolveConflicts?: Record<string, 'primary' | 'duplicate' | 'merge'>;
  preserveRelationships?: boolean;
  preserveTags?: boolean;
}

/**
 * Orchestrates complex company workflows using Knowledge Graph architecture
 */
export class CompanyWorkflowOrchestrator extends BaseService {
  private transactionManager: TransactionManager;

  constructor(
    private entityService: EntityService,
    private relationshipService: RelationshipService,
    private searchService: SearchService,
    db: any // DatabaseService dependency for TransactionManager
  ) {
    super('CompanyWorkflowOrchestrator', db);
    this.transactionManager = new TransactionManager(db);
  }

  protected async initializeService(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Initialize all dependent services
      await Promise.all([
        this.entityService.initialize(),
        this.relationshipService.initialize(),
        this.searchService.initialize(),
      ]);

      this.initialized = true;
      logger.info('CompanyWorkflowOrchestrator initialized');
    } catch (error) {
      logger.error('CompanyWorkflowOrchestrator initialization failed', {
        error,
      });
      throw error;
    }
  }

  async initialize(): Promise<void> {
    await this.initializeService();
  }

  protected async ensureInitialized(): Promise<ServiceResult<void>> {
    if (!this.initialized) {
      await this.initializeService();
    }
    return ServiceResultBuilder.success(undefined);
  }

  // ============================================
  // Company Creation Workflow
  // ============================================

  /**
   * Execute the complete company creation workflow
   */
  async executeCreateWorkflow(
    workflowData: CompanyWorkflowData
  ): Promise<ServiceResult<CompanyWorkflowResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        logger.info('Starting company creation workflow', { workflowData });

        // Step 1: Validate input data
        const validation = this.validateWorkflowData(workflowData);
        if (!validation.success) {
          return ServiceResultBuilder.validationError(
            validation.errors || ['Validation failed']
          );
        }

        let duplicatesFound: SearchResult[] = [];

        // Step 2: Check for duplicates using KG SearchService
        if (!workflowData.deduplication?.skipDuplicateCheck) {
          const duplicateCheck = await this.checkForDuplicatesKG(
            workflowData.information!
          );
          if (!duplicateCheck.success) {
            return ServiceResultBuilder.error(
              duplicateCheck.error || 'Duplicate check failed'
            );
          }

          duplicatesFound = duplicateCheck.data?.duplicates || [];

          // If duplicates found and user chose to merge
          if (
            duplicateCheck.data?.hasDuplicates &&
            workflowData.deduplication?.action === 'merge' &&
            duplicatesFound.length > 0
          ) {
            return await this.executeMergeWorkflow(
              workflowData,
              duplicatesFound[0]
            );
          }
        }

        // Steps 3-4: Execute within transaction for atomicity
        const transactionResult =
          await this.transactionManager.executeWithRetry(
            async (tx) => {
              // Step 3: Create company entity in Knowledge Graph
              if (!workflowData.information) {
                throw new Error('Company information is required');
              }

              const companyData = this.buildCompanyEntityData(
                workflowData.information
              );
              const createResult = await this.entityService.createEntity({
                type: 'Company',
                data: companyData,
              } as CreateEntityOptions);

              if (!createResult.success || !createResult.data) {
                throw new Error('Failed to create company entity');
              }

              const companyEntity = createResult.data;
              const relationshipIds: string[] = [];
              const tagIds: string[] = [];

              // Step 4: Create tag relationships if specified
              if (
                workflowData.tags &&
                !workflowData.tags.skipTagging &&
                workflowData.tags.tagIds &&
                workflowData.tags.tagIds.length > 0
              ) {
                const tagRelationships = await this.createTagRelationships(
                  companyEntity.id,
                  workflowData.tags
                );
                relationshipIds.push(...tagRelationships.relationshipIds);
                tagIds.push(...tagRelationships.tagIds);
              }

              return {
                companyEntity,
                relationshipIds,
                tagIds,
              };
            },
            3, // maxRetries
            'CompanyCreationWorkflow'
          );

        if (!transactionResult.success || !transactionResult.data) {
          return ServiceResultBuilder.error(
            transactionResult.error || 'Transaction failed'
          );
        }

        const { companyEntity, relationshipIds, tagIds } =
          transactionResult.data;

        logger.info('Company creation workflow completed', {
          companyId: companyEntity.id,
          relationshipCount: relationshipIds.length,
          tagCount: tagIds.length,
          duplicatesFoundCount: duplicatesFound.length,
        });

        return ServiceResultBuilder.success({
          companyId: companyEntity.id,
          isNewCompany: true,
          relationshipIds,
          tagIds,
          duplicatesFound,
          wasMerged: false,
        });
      },
      createErrorContext(
        'executeCreateWorkflow',
        'CompanyWorkflowOrchestrator',
        { workflowData }
      ),
      'Company Creation Workflow'
    );
  }

  /**
   * Execute update workflow
   */
  async executeUpdateWorkflow(
    companyId: string,
    informationData: CompanyWorkflowData['information']
  ): Promise<ServiceResult<CompanyWorkflowResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Update company entity
        const updateData = {
          name: informationData?.name,
          domain: informationData?.domain,
          industry: informationData?.industry,
          size: informationData?.size,
          location: informationData?.location,
          website: informationData?.website,
          description: informationData?.description,
          linkedin: informationData?.linkedin,
          employees: informationData?.employees,
          founded: informationData?.founded,
          revenue: informationData?.revenue,
          ceo: informationData?.ceo,
        };

        const updateResult = await this.entityService.updateEntity({
          id: companyId,
          data: updateData,
        });

        if (!updateResult.success) {
          return ServiceResultBuilder.error('Failed to update company entity');
        }

        return ServiceResultBuilder.success({
          companyId,
          isNewCompany: false,
          relationshipIds: [],
          tagIds: [],
          duplicatesFound: [],
          wasMerged: false,
        });
      },
      createErrorContext(
        'executeUpdateWorkflow',
        'CompanyWorkflowOrchestrator',
        { companyId, informationData }
      ),
      'Company Update Workflow'
    );
  }

  private async executeMergeWorkflow(
    workflowData: CompanyWorkflowData,
    duplicateMatch: SearchResult
  ): Promise<ServiceResult<CompanyWorkflowResult>> {
    if (!workflowData.deduplication?.companyId) {
      return ServiceResultBuilder.error('No company ID specified for merge');
    }

    const primaryId = duplicateMatch.entity.id;
    const duplicateId = workflowData.deduplication.companyId;

    // Execute merge (simplified implementation)
    const mergeResult = await this.mergeCompanies({
      primaryCompanyId: primaryId,
      duplicateCompanyId: duplicateId,
      preserveRelationships: true,
      preserveTags: true,
    });

    if (!mergeResult.success) {
      return ServiceResultBuilder.error('Failed to merge companies');
    }

    return ServiceResultBuilder.success({
      companyId: primaryId,
      isNewCompany: false,
      relationshipIds: [],
      tagIds: [],
      duplicatesFound: [duplicateMatch],
      wasMerged: true,
    });
  }

  // ============================================
  // Import Workflows
  // ============================================

  /**
   * Import companies from various sources
   */
  async importCompanies(
    source: CompanyImportSource,
    data: any[]
  ): Promise<ServiceResult<CompanyImportResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const result: CompanyImportResult = {
          totalProcessed: 0,
          imported: 0,
          skipped: 0,
          merged: 0,
          failed: 0,
          companies: [],
          errors: [],
        };

        for (let i = 0; i < data.length; i++) {
          result.totalProcessed++;
          const row = data[i];

          try {
            // Parse company data based on source type
            const companyData = await this.parseImportData(row, source);

            // Check for duplicates using KG SearchService
            const duplicateCheck = await this.searchService.findDuplicates({
              entity_type: 'Company',
              properties: companyData,
              similarity_threshold: 0.8,
            });

            if (!duplicateCheck.success) {
              throw new Error(duplicateCheck.error || 'Duplicate check failed');
            }

            const duplicates = duplicateCheck.data || [];

            // Handle based on strategy
            if (duplicates.length > 0) {
              if (source.options?.mergeStrategy === 'skip') {
                result.skipped++;
                continue;
              } else if (source.options?.mergeStrategy === 'merge') {
                const primaryId = duplicates[0].entity.id;
                await this.mergeCompanies({
                  primaryCompanyId: primaryId,
                  duplicateCompanyId: companyData.id || '',
                  preserveRelationships: true,
                });
                result.merged++;
                continue;
              }
            }

            // Create new company entity
            const createResult = await this.entityService.createEntity({
              type: 'Company',
              data: companyData,
            });

            if (!createResult.success || !createResult.data) {
              throw new Error(
                createResult.error || 'Failed to create company entity'
              );
            }

            result.imported++;
            const company = this.entityToCompany(createResult.data);
            result.companies.push(company);
          } catch (error) {
            result.failed++;
            result.errors.push({
              row: i + 1,
              error: error instanceof Error ? error.message : String(error),
            });
          }
        }

        logger.info('Company import completed', result);
        return ServiceResultBuilder.success(result);
      },
      createErrorContext('importCompanies', 'CompanyWorkflowOrchestrator', {
        source,
        dataCount: data.length,
      }),
      'Company Import'
    );
  }

  // ============================================
  // Merge Workflows
  // ============================================

  /**
   * Merge duplicate companies
   */
  async mergeCompanies(
    options: CompanyMergeOptions
  ): Promise<ServiceResult<Company>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Execute merge within transaction for atomicity
        const transactionResult =
          await this.transactionManager.executeWithRetry(
            async (tx) => {
              const { primaryCompanyId, duplicateCompanyId } = options;

              // Get both companies
              const [primaryResult, duplicateResult] = await Promise.all([
                this.entityService.getEntity(primaryCompanyId),
                this.entityService.getEntity(duplicateCompanyId),
              ]);

              if (!primaryResult.success || !primaryResult.data) {
                throw new Error('Primary company not found');
              }

              if (!duplicateResult.success || !duplicateResult.data) {
                throw new Error('Duplicate company not found');
              }

              const primaryEntity = primaryResult.data;
              const duplicateEntity = duplicateResult.data;

              // Merge the data (prefer primary, fill gaps from duplicate)
              const mergedData = {
                ...duplicateEntity.properties,
                ...primaryEntity.properties,
                // Merge specific fields intelligently
                employees: Math.max(
                  primaryEntity.properties.employees || 0,
                  duplicateEntity.properties.employees || 0
                ),
                founded: Math.min(
                  primaryEntity.properties.founded || 9999,
                  duplicateEntity.properties.founded || 9999
                ),
                description: this.mergeDescriptions(
                  primaryEntity.properties.description,
                  duplicateEntity.properties.description
                ),
              };

              // Update primary entity with merged data
              const updateResult = await this.entityService.updateEntity({
                id: primaryCompanyId,
                data: mergedData,
              });
              if (!updateResult.success) {
                throw new Error('Failed to update primary company');
              }

              // Transfer relationships if requested
              if (options.preserveRelationships) {
                await this.transferRelationships(
                  duplicateCompanyId,
                  primaryCompanyId
                );
              }

              // Delete duplicate entity (soft delete)
              const deleteResult =
                await this.entityService.deleteEntity(duplicateCompanyId);
              if (!deleteResult.success) {
                throw new Error('Failed to delete duplicate company');
              }

              // Get updated company
              const updatedResult =
                await this.entityService.getEntity(primaryCompanyId);
              if (!updatedResult.success || !updatedResult.data) {
                throw new Error('Failed to retrieve merged company');
              }

              return this.entityToCompany(updatedResult.data);
            },
            3, // maxRetries
            'CompanyMergeWorkflow'
          );

        if (!transactionResult.success || !transactionResult.data) {
          return ServiceResultBuilder.error(
            transactionResult.error || 'Merge transaction failed'
          );
        }

        const mergedCompany = transactionResult.data;

        logger.info('Companies merged successfully', {
          primaryCompanyId: options.primaryCompanyId,
          duplicateCompanyId: options.duplicateCompanyId,
          mergedCompanyName: mergedCompany.name,
        });

        return ServiceResultBuilder.success(mergedCompany);
      },
      createErrorContext(
        'mergeCompanies',
        'CompanyWorkflowOrchestrator',
        options
      ),
      'Company Merge'
    );
  }

  // ============================================
  // Tagging Workflows
  // ============================================

  /**
   * Add tags to a company
   */
  async addTagsToCompany(
    companyId: string,
    tagNames: string[]
  ): Promise<ServiceResult<string[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const relationshipIds: string[] = [];

        for (const tagName of tagNames) {
          // Find or create tag entity
          const tagResult = await this.findOrCreateTag(tagName);
          if (!tagResult.success || !tagResult.data) {
            logger.warn('Failed to create/find tag', { tagName });
            continue;
          }

          const tagEntity = tagResult.data;

          // Create relationship between company and tag
          const relationResult = await this.relationshipService.createRelation({
            from: companyId,
            to: tagEntity.id,
            type: 'tagged_with',
            properties: {
              tag_name: tagName,
              applied_at: new Date().toISOString(),
            },
          });

          if (relationResult.success && relationResult.data) {
            relationshipIds.push(relationResult.data.id);
          }
        }

        return ServiceResultBuilder.success(relationshipIds);
      },
      createErrorContext('addTagsToCompany', 'CompanyWorkflowOrchestrator', {
        companyId,
        tagNames,
      }),
      'Company Tagging'
    );
  }

  /**
   * Remove tags from a company
   */
  async removeTagsFromCompany(
    companyId: string,
    tagIds: string[]
  ): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        for (const tagId of tagIds) {
          // Find and delete the relationship
          const relations = await this.relationshipService.queryRelations({
            from_entity_id: companyId,
            to_entity_id: tagId,
            relation_type: 'tagged_with',
          });

          if (relations.success && relations.data) {
            for (const relation of relations.data) {
              await this.relationshipService.deleteRelation(relation.id);
            }
          }
        }

        return ServiceResultBuilder.success(undefined);
      },
      createErrorContext(
        'removeTagsFromCompany',
        'CompanyWorkflowOrchestrator',
        {
          companyId,
          tagIds,
        }
      ),
      'Company Tag Removal'
    );
  }

  // ============================================
  // Helper Methods
  // ============================================

  private validateWorkflowData(data: CompanyWorkflowData): {
    success: boolean;
    errors?: string[];
  } {
    const errors: string[] = [];

    if (!data.information) {
      errors.push('Company information is required');
    } else {
      if (!data.information.name) {
        errors.push('Company name is required');
      }
    }

    return errors.length > 0 ? { success: false, errors } : { success: true };
  }

  private async checkForDuplicatesKG(
    information: CompanyWorkflowData['information']
  ): Promise<
    ServiceResult<{ hasDuplicates: boolean; duplicates: SearchResult[] }>
  > {
    const companyData = {
      name: information?.name || '',
      domain: information?.domain || undefined,
      website: information?.website || undefined,
    };

    const duplicateCheck = await this.searchService.findDuplicates({
      entity_type: 'Company',
      properties: companyData,
      similarity_threshold: 0.8,
      max_results: 10,
    });

    if (!duplicateCheck.success) {
      return ServiceResultBuilder.error(
        duplicateCheck.error || 'Duplicate search failed'
      );
    }

    const duplicates = duplicateCheck.data || [];

    return ServiceResultBuilder.success({
      hasDuplicates: duplicates.length > 0,
      duplicates,
    });
  }

  private buildCompanyEntityData(
    information: CompanyWorkflowData['information']
  ): Record<string, any> {
    if (!information) {
      throw new Error('Information is required to build company data');
    }

    return {
      name: information.name,
      domain: information.domain || undefined,
      industry: information.industry || undefined,
      size: information.size || undefined,
      location: information.location || undefined,
      website: information.website || undefined,
      description: information.description || undefined,
      linkedin: information.linkedin || undefined,
      employees: information.employees || undefined,
      founded: information.founded || undefined,
      revenue: information.revenue || undefined,
      ceo: information.ceo || undefined,
    };
  }

  private async createTagRelationships(
    companyId: string,
    tagData: CompanyWorkflowData['tags']
  ): Promise<{ relationshipIds: string[]; tagIds: string[] }> {
    const relationshipIds: string[] = [];
    const tagIds: string[] = [];

    if (!tagData) {
      return { relationshipIds, tagIds };
    }

    for (const tagId of tagData.tagIds) {
      // Verify tag exists
      const tagResult = await this.entityService.getEntity(tagId);
      if (!tagResult.success || !tagResult.data) {
        if (tagData.createMissing) {
          // Create missing tag (assume tagId is actually a tag name)
          const createTagResult = await this.findOrCreateTag(tagId);
          if (createTagResult.success && createTagResult.data) {
            const relationResult =
              await this.relationshipService.createRelation({
                from: companyId,
                to: createTagResult.data.id,
                type: 'tagged_with',
                properties: { applied_at: new Date().toISOString() },
              });
            if (relationResult.success && relationResult.data) {
              relationshipIds.push(relationResult.data.id);
              tagIds.push(createTagResult.data.id);
            }
          }
        }
        continue;
      }

      // Create relationship
      const relationResult = await this.relationshipService.createRelation({
        from: companyId,
        to: tagId,
        type: 'tagged_with',
        properties: { applied_at: new Date().toISOString() },
      });

      if (relationResult.success && relationResult.data) {
        relationshipIds.push(relationResult.data.id);
        tagIds.push(tagId);
      }
    }

    return { relationshipIds, tagIds };
  }

  private async findOrCreateTag(
    tagName: string
  ): Promise<ServiceResult<Entity>> {
    // Search for existing tag
    const searchResult = await this.searchService.search({
      query: tagName,
      entity_types: ['Tag'],
      limit: 1,
    });

    if (
      searchResult.success &&
      searchResult.data &&
      searchResult.data.length > 0
    ) {
      return ServiceResultBuilder.success(searchResult.data[0].entity);
    }

    // Create new tag entity
    return this.entityService.createEntity({
      type: 'Tag',
      data: {
        name: tagName,
        description: `Tag: ${tagName}`,
      },
    });
  }

  private async parseImportData(
    row: any,
    source: CompanyImportSource
  ): Promise<Partial<Company>> {
    const mapping = source.options?.fieldMapping || {};

    switch (source.type) {
      case 'csv':
      case 'json':
        return {
          name: row[mapping.name || 'name'] || row.company_name || '',
          domain: row[mapping.domain || 'domain'] || undefined,
          industry: row[mapping.industry || 'industry'] || undefined,
          size: row[mapping.size || 'size'] || undefined,
          location: row[mapping.location || 'location'] || undefined,
          website: row[mapping.website || 'website'] || undefined,
          description: row[mapping.description || 'description'] || undefined,
          employees:
            parseInt(row[mapping.employees || 'employees']) || undefined,
          founded: parseInt(row[mapping.founded || 'founded']) || undefined,
          revenue: row[mapping.revenue || 'revenue'] || undefined,
        };

      case 'crunchbase':
        return {
          name: row.name || '',
          domain: row.homepage_url
            ? new URL(row.homepage_url).hostname
            : undefined,
          industry: row.categories?.[0]?.name || undefined,
          size: row.employee_count_range || undefined,
          location: row.location?.city || undefined,
          website: row.homepage_url || undefined,
          description: row.short_description || undefined,
          employees: row.employee_count || undefined,
          founded: row.founded_on
            ? new Date(row.founded_on).getFullYear()
            : undefined,
          revenue: row.revenue_range || undefined,
        };

      case 'linkedin':
        return {
          name: row.companyName || '',
          domain: row.website ? new URL(row.website).hostname : undefined,
          industry: row.industry || undefined,
          size: row.companySize || undefined,
          location: row.headquarters || undefined,
          website: row.website || undefined,
          description: row.description || undefined,
          employees: parseInt(row.employeeCount) || undefined,
          founded: parseInt(row.foundedYear) || undefined,
        };

      default:
        throw new Error(`Unsupported import source: ${source.type}`);
    }
  }

  private async transferRelationships(
    fromCompanyId: string,
    toCompanyId: string
  ): Promise<void> {
    // This would involve updating all relationships where fromCompanyId is involved
    // to point to toCompanyId instead. For now, simplified implementation.
    logger.info('Transferring relationships', { fromCompanyId, toCompanyId });
  }

  private mergeDescriptions(
    primary?: string,
    duplicate?: string
  ): string | undefined {
    if (!primary && !duplicate) return undefined;
    if (!primary) return duplicate;
    if (!duplicate) return primary;

    // Return longer description
    return primary.length >= duplicate.length ? primary : duplicate;
  }

  /**
   * Convert KG Entity to legacy Company format for backward compatibility
   */
  private entityToCompany(entity: Entity): Company {
    return {
      id: entity.id,
      name: entity.properties.name || entity.name,
      domain: entity.properties.domain || undefined,
      industry: entity.properties.industry || undefined,
      sector: entity.properties.sector || undefined,
      size: entity.properties.size || undefined,
      location: entity.properties.location || undefined,
      website: entity.properties.website || undefined,
      linkedin: entity.properties.linkedin || undefined,
      description: entity.properties.description || undefined,
      logo_url: entity.properties.logo_url || undefined,
      confidence_score:
        entity.properties.confidence_score || entity.confidence || 1.0,
      ceo: entity.properties.ceo || undefined,
      revenue: entity.properties.revenue || undefined,
      country: entity.properties.country || undefined,
      stock_symbol: entity.properties.stock_symbol || undefined,
      employees: entity.properties.employees || undefined,
      founded: entity.properties.founded || undefined,
      contact_count: entity.properties.contact_count || 0,
      created_at: entity.created_at?.toISOString() || new Date().toISOString(),
      updated_at: entity.updated_at?.toISOString() || new Date().toISOString(),
    } as Company;
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('CompanyWorkflowOrchestrator shut down');
  }
}
