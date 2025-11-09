import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { DatabaseService } from '../../types/services';

import { safeExecute } from '../../utils/modernErrorHandling';
import type { Entity, EntityType } from './EntityService.types';
import type { Relation, RelationType } from './RelationshipService';
import type { SearchResult } from './SearchService';
import type { TransformersService } from './TransformersService';
import type {
  HTMLParserService,
  ParsedHTML,
  LinkedInProfileData,
  CompanyData,
} from './HTMLParserService';
import type {
  StructuredOutputValidator,
  ValidationResult,
} from './StructuredOutputValidator';

export interface EmbeddingOptions {
  text: string;
  model?: string;
  dimensions?: number;
}

export interface EntityExtractionOptions {
  text: string;
  html?: string;
  url?: string;
  context?: string;
  entity_types?: EntityType[];
  confidence_threshold?: number;
  use_llm?: boolean;
  parse_html?: boolean;
}

export interface RelationshipInferenceOptions {
  entity_id: string;
  context?: string;
  max_suggestions?: number;
  confidence_threshold?: number;
}

export interface DeduplicationOptions {
  entity_type: EntityType;
  entities?: Entity[];
  similarity_threshold?: number;
  auto_merge?: boolean;
}

export interface ExtractedEntity {
  type: EntityType;
  name: string;
  properties: Record<string, any>;
  confidence: number;
  source_text: string;
  position?: { start: number; end: number };
}

export interface InferredRelation {
  from_entity_id: string;
  to_entity_id: string;
  relation_type: RelationType | string;
  properties?: Record<string, any>;
  confidence: number;
  evidence: string;
}

export interface DuplicationGroup {
  primary_entity: Entity;
  duplicates: Entity[];
  confidence: number;
  merge_strategy: 'properties' | 'latest' | 'manual';
  suggested_merge?: Entity;
}

export interface InsightGeneration {
  entity_id: string;
  insight_type: 'pattern' | 'behavior' | 'preference' | 'trend' | 'anomaly';
  description: string;
  confidence: number;
  evidence: any[];
  actionable?: boolean;
  recommendations?: string[];
}

export class IntelligenceService extends BaseService {
  private readonly EMBEDDING_DIMENSIONS = 384; // Default for all-MiniLM-L6-v2

  constructor(
    db: DatabaseService,
    private entityService: any, // Will be injected
    private relationshipService: any, // Will be injected
    private searchService: any, // Will be injected
    private transformersService?: TransformersService, // Optional transformers service
    private htmlParserService?: HTMLParserService, // Optional HTML parser service
    private validatorService?: StructuredOutputValidator // Optional validator service
  ) {
    super('IntelligenceService', db);
  }

  protected async initializeService(): Promise<void> {
    // Initialize any AI models or external services here
    // For now, we'll use local implementations
  }

  /**
   * Generate embeddings for text content
   */
  async generateEmbedding(
    options: EmbeddingOptions
  ): Promise<ServiceResult<Float32Array>> {
    return safeExecute(
      async () => {
        const {
          text,
          model = 'local',
          dimensions = this.EMBEDDING_DIMENSIONS,
        } = options;

        // Use TransformersService if available
        if (this.transformersService) {
          const result = await this.transformersService.generateEmbedding(text);
          if (result.data) {
            return result.data.embedding;
          }
        }

        // Fallback to simple embedding
        return await this.generateSimpleEmbedding(text, dimensions);
      },
      {
        service: this.serviceName,
        operation: 'generateEmbedding',
      }
    );
  }

  /**
   * Store embedding for an entity
   */
  async storeEmbedding(
    entity_id: string,
    embedding: Float32Array
  ): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        // Use TransformersService if available for complete storage
        if (this.transformersService) {
          // Get the entity first
          const entityResult = await this.entityService.getEntity(entity_id);
          if (entityResult.data) {
            await this.transformersService.generateEntityEmbedding(
              entityResult.data
            );
            return;
          }
        }

        // Fallback to direct database storage
        const buffer = Buffer.from(embedding.buffer);
        const stmt = (this.db as any).db.prepare(`
          UPDATE entities
          SET embedding = ?,
              embedding_model = 'simple',
              embedding_version = '1.0',
              embedding_generated_at = CURRENT_TIMESTAMP,
              embedding_dimensions = ?
          WHERE id = ?
        `);
        stmt.run(buffer, embedding.length, entity_id);
      },
      {
        service: this.serviceName,
        operation: 'storeEmbedding',
      }
    );
  }

  /**
   * Extract entities from unstructured text and HTML
   */
  async extractEntities(
    options: EntityExtractionOptions
  ): Promise<ServiceResult<ExtractedEntity[]>> {
    return safeExecute(
      async () => {
        let {
          text,
          html,
          url,
          entity_types,
          confidence_threshold = 0.7,
          use_llm = true,
          parse_html = true,
        } = options;

        const extractedEntities: ExtractedEntity[] = [];

        // If HTML is provided and parsing is enabled, extract clean text
        if (html && parse_html && this.htmlParserService) {
          const parsedResult = await this.htmlParserService.cleanForLLM(html);
          if (parsedResult.data) {
            text = text ? `${text}\n\n${parsedResult.data}` : parsedResult.data;
          }

          // Try to extract LinkedIn profile data if URL suggests it
          if (url?.includes('linkedin.com')) {
            const linkedInResult =
              await this.htmlParserService.parseLinkedInProfile(html);
            if (linkedInResult.data) {
              const contact = this.convertLinkedInToContact(
                linkedInResult.data,
                url
              );
              if (contact) {
                extractedEntities.push(contact);
              }
            }
          }

          // Try to extract company data if HTML suggests it's a company page
          if (this.seemsLikeCompanyPage(html)) {
            const companyResult =
              await this.htmlParserService.parseCompanyData(html);
            if (companyResult.data) {
              const company = this.convertToCompanyEntity(companyResult.data);
              if (company) {
                extractedEntities.push(company);
              }
            }
          }
        }

        // Use LLM for advanced extraction if available
        if (use_llm && this.transformersService && text.length > 50) {
          const llmResult =
            await this.transformersService.extractEntitiesWithLLM(
              text,
              entity_types || ['Contact', 'Company', 'Email', 'Phone']
            );

          if (llmResult.data && llmResult.data.length > 0) {
            // Validate LLM results if validator is available
            if (this.validatorService) {
              const validationResults =
                await this.validatorService.validateEntities(llmResult.data, {
                  confidence_threshold,
                });

              if (validationResults.data) {
                for (const result of validationResults.data) {
                  if (result.success && result.data) {
                    extractedEntities.push({
                      type: result.data.type,
                      name: result.data.name,
                      properties: result.data.properties,
                      confidence: result.data.confidence || 0.8,
                      source_text: text.substring(0, 200),
                    } as ExtractedEntity);
                  }
                }
              }
            } else {
              // Use LLM results without validation
              for (const entity of llmResult.data) {
                if (entity.type && entity.name) {
                  extractedEntities.push({
                    type: entity.type,
                    name: entity.name,
                    properties: entity.properties || {},
                    confidence: entity.confidence || 0.8,
                    source_text: text.substring(0, 200),
                  } as ExtractedEntity);
                }
              }
            }
          }
        }

        // Fall back to regex-based extraction for basic patterns

        // Extract email addresses
        if (!entity_types || entity_types.includes('Email')) {
          const emailRegex =
            /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
          let match;
          while ((match = emailRegex.exec(text)) !== null) {
            extractedEntities.push({
              type: 'Email',
              name: match[0],
              properties: { address: match[0] },
              confidence: 0.95,
              source_text: match[0],
              position: {
                start: match.index,
                end: match.index + match[0].length,
              },
            });
          }
        }

        // Extract phone numbers
        if (!entity_types || entity_types.includes('Phone')) {
          const phoneRegex =
            /(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
          let match;
          while ((match = phoneRegex.exec(text)) !== null) {
            extractedEntities.push({
              type: 'Phone',
              name: match[0],
              properties: { number: match[0].replace(/\D/g, '') },
              confidence: 0.85,
              source_text: match[0],
              position: {
                start: match.index,
                end: match.index + match[0].length,
              },
            });
          }
        }

        // Extract company names (simple pattern-based approach)
        if (!entity_types || entity_types.includes('Company')) {
          const companyPatterns = [
            /\b([A-Z][a-z]+ (?:Inc|LLC|Corp|Corporation|Co|Company|Ltd|Limited)\.?)/g,
            /\b([A-Z][A-Za-z]+ & [A-Z][A-Za-z]+)/g,
            /\b([A-Z][a-z]+ [A-Z][a-z]+ (?:Inc|LLC|Corp|Co)\.?)/g,
          ];

          for (const pattern of companyPatterns) {
            let match;
            while ((match = pattern.exec(text)) !== null) {
              extractedEntities.push({
                type: 'Company',
                name: match[1],
                properties: { name: match[1], company_name: match[1] },
                confidence: 0.75,
                source_text: match[0],
                position: {
                  start: match.index,
                  end: match.index + match[0].length,
                },
              });
            }
          }
        }

        // Extract person names (basic approach)
        if (!entity_types || entity_types.includes('Contact')) {
          const namePattern = /\b([A-Z][a-z]+ [A-Z][a-z]+)\b/g;
          let match;
          while ((match = namePattern.exec(text)) !== null) {
            const fullName = match[1];
            const nameParts = fullName.split(' ');

            // Skip if it looks like a company or common words
            const skipWords = ['The', 'And', 'Inc', 'LLC', 'Corp', 'Ltd', 'Co'];
            if (!skipWords.some((word) => fullName.includes(word))) {
              extractedEntities.push({
                type: 'Contact',
                name: fullName,
                properties: {
                  first_name: nameParts[0],
                  last_name: nameParts.slice(1).join(' '),
                  full_name: fullName,
                },
                confidence: 0.65,
                source_text: fullName,
                position: {
                  start: match.index,
                  end: match.index + match[0].length,
                },
              });
            }
          }
        }

        // Filter by confidence threshold
        return extractedEntities.filter(
          (entity) => entity.confidence >= confidence_threshold
        );
      },
      {
        service: this.serviceName,
        operation: 'extractEntities',
      }
    );
  }

  /**
   * Infer potential relationships between entities
   */
  async inferRelationships(
    options: RelationshipInferenceOptions
  ): Promise<ServiceResult<InferredRelation[]>> {
    return safeExecute(
      async () => {
        const {
          entity_id,
          max_suggestions = 10,
          confidence_threshold = 0.6,
        } = options;

        const inferences: InferredRelation[] = [];

        // Get the entity details
        const entityResult = await this.entityService.getEntity(entity_id);
        if (!entityResult.data) {
          return inferences;
        }

        const entity = entityResult.data;

        // Infer relationships based on entity type and properties
        if (entity.type === 'Contact') {
          // Look for email entities that might belong to this contact
          if (entity.properties.email) {
            const emailEntities = await this.searchService.findByEmail(
              entity.properties.email
            );
            if (emailEntities.data) {
              for (const emailEntity of emailEntities.data) {
                if (
                  emailEntity.type === 'Email' &&
                  emailEntity.id !== entity.id
                ) {
                  inferences.push({
                    from_entity_id: entity.id,
                    to_entity_id: emailEntity.id,
                    relation_type: 'has_email',
                    properties: { is_primary: true },
                    confidence: 0.9,
                    evidence: `Email ${entity.properties.email} matches entity`,
                  });
                }
              }
            }
          }

          // Look for company entities that might employ this contact
          if (entity.properties.company) {
            const companySearch = await this.searchService.search({
              query: entity.properties.company,
              entity_types: ['Company'],
              limit: 5,
            });

            if (companySearch.data) {
              for (const result of companySearch.data) {
                const company = result.entity;
                const similarity = this.calculateNameSimilarity(
                  entity.properties.company.toLowerCase(),
                  company.name.toLowerCase()
                );

                if (similarity >= 0.8) {
                  inferences.push({
                    from_entity_id: entity.id,
                    to_entity_id: company.id,
                    relation_type: 'works_at',
                    properties: {
                      role:
                        entity.properties.title || entity.properties.job_title,
                    },
                    confidence: similarity,
                    evidence: `Company name similarity: ${entity.properties.company} ≈ ${company.name}`,
                  });
                }
              }
            }
          }
        }

        // Filter by confidence threshold and limit results
        return inferences
          .filter((inf) => inf.confidence >= confidence_threshold)
          .sort((a, b) => b.confidence - a.confidence)
          .slice(0, max_suggestions);
      },
      {
        service: this.serviceName,
        operation: 'inferRelationships',
      }
    );
  }

  /**
   * Find and group duplicate entities
   */
  async findDuplicateGroups(
    options: DeduplicationOptions
  ): Promise<ServiceResult<DuplicationGroup[]>> {
    return safeExecute(
      async () => {
        const { entity_type, entities, similarity_threshold = 0.8 } = options;

        // Get entities to analyze
        const entitiesToAnalyze =
          entities ||
          (await this.entityService.getEntitiesByType(entity_type)).data ||
          [];

        // Use TransformersService for better duplicate detection if available
        if (this.transformersService && options.auto_merge) {
          return this.findDuplicatesWithTransformers(
            entitiesToAnalyze,
            similarity_threshold
          );
        }

        const groups: DuplicationGroup[] = [];
        const processed = new Set<string>();

        for (const entity of entitiesToAnalyze) {
          if (processed.has(entity.id)) continue;

          // Find similar entities using search service
          const searchResult = await this.searchService.findDuplicates(
            {
              entity_type: entity.type,
              properties: entity.properties,
              similarity_threshold,
              max_results: 10,
            },
            {
              service: this.serviceName,
              operation: 'findDuplicateGroups',
            }
          );

          const duplicates =
            searchResult.data
              ?.filter(
                (result: any) =>
                  result.entity.id !== entity.id &&
                  !processed.has(result.entity.id)
              )
              .map((result: any) => result.entity) || [];

          if (duplicates.length > 0) {
            // Mark all entities in this group as processed
            processed.add(entity.id);
            duplicates.forEach((dup: any) => processed.add(dup.id));

            // Determine merge strategy
            const mergeStrategy = this.determineMergeStrategy(
              entity,
              duplicates
            );

            groups.push({
              primary_entity: entity,
              duplicates,
              confidence: Math.min(
                ...(searchResult.data?.map((r: any) => r.similarity || 0) || [])
              ),
              merge_strategy: mergeStrategy,
              suggested_merge: this.createMergedEntity(
                entity,
                duplicates,
                mergeStrategy
              ),
            });
          }
        }

        return groups;
      },
      {
        service: this.serviceName,
        operation: 'findDuplicateGroups',
      }
    );
  }

  /**
   * Generate insights about entities and their relationships
   */
  async generateInsights(
    entity_id: string
  ): Promise<ServiceResult<InsightGeneration[]>> {
    return safeExecute(
      async () => {
        const insights: InsightGeneration[] = [];

        // Get entity and its network
        const entityResult = await this.entityService.getEntity(entity_id);
        if (!entityResult.data) return insights;

        const entity = entityResult.data;

        // Get entity network for analysis
        const networkResult = await this.searchService.getEntityNetwork(
          entity_id,
          2
        );
        if (!networkResult.data) return insights;

        const network = networkResult.data;

        // Analyze relationship patterns
        if (entity.type === 'Contact') {
          // Check for multiple email addresses (could indicate personal vs work)
          const emailRelations = network.relations.filter(
            (r: any) => r.relation_type === 'has_email'
          );
          if (emailRelations.length > 1) {
            insights.push({
              entity_id,
              insight_type: 'pattern',
              description:
                'Contact has multiple email addresses, possibly personal and work',
              confidence: 0.8,
              evidence: emailRelations,
              actionable: true,
              recommendations: [
                'Categorize emails as personal/work',
                'Set primary email preference',
              ],
            });
          }

          // Check for company relationships
          const companyRelations = network.relations.filter(
            (r: any) => r.relation_type === 'works_at'
          );
          if (companyRelations.length > 1) {
            insights.push({
              entity_id,
              insight_type: 'behavior',
              description: 'Contact has worked at multiple companies',
              confidence: 0.9,
              evidence: companyRelations,
              actionable: true,
              recommendations: [
                'Update current employment status',
                'Track career progression',
              ],
            });
          }

          // Analyze interaction frequency
          const meetings = network.connected_entities.filter(
            (e: any) => e.type === 'Meeting'
          );
          if (meetings.length > 5) {
            insights.push({
              entity_id,
              insight_type: 'behavior',
              description: 'High interaction frequency - important contact',
              confidence: 0.85,
              evidence: meetings,
              actionable: true,
              recommendations: [
                'Consider VIP status',
                'Set up regular check-ins',
              ],
            });
          }
        }

        // Check for data completeness
        const requiredFields = this.getRequiredFieldsForEntity(entity.type);
        const entityProperties = entity.properties || {};
        const missingFields = requiredFields.filter(
          (field) => !entityProperties[field]
        );

        if (missingFields.length > 0) {
          insights.push({
            entity_id,
            insight_type: 'pattern',
            description: `Missing ${missingFields.length} key data fields`,
            confidence: 1.0,
            evidence: missingFields,
            actionable: true,
            recommendations: [
              `Collect missing data: ${missingFields.join(', ')}`,
            ],
          });
        }

        return insights;
      },
      {
        service: this.serviceName,
        operation: 'generateInsights',
      }
    );
  }

  /**
   * Process and store insights as observations in the KG
   */
  async storeInsight(
    insight: InsightGeneration,
    userId?: string
  ): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const observationId = require('uuid').v4();

        const stmt = (this.db as any).db.prepare(`
        INSERT INTO observations (
          id, entity_id, type, category, content, properties,
          confidence, source, inference_model, evidence,
          created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

        stmt.run(
          observationId,
          insight.entity_id,
          insight.insight_type,
          'ai_generated',
          insight.description,
          JSON.stringify({
            actionable: insight.actionable,
            recommendations: insight.recommendations,
          }),
          insight.confidence,
          'intelligence_service',
          'local_analyzer_v1',
          JSON.stringify(insight.evidence),
          userId
        );
      },
      {
        service: this.serviceName,
        operation: 'storeInsight',
      }
    );
  }

  /**
   * Find duplicates using transformers embeddings
   */
  private async findDuplicatesWithTransformers(
    entities: Entity[],
    threshold: number
  ): Promise<DuplicationGroup[]> {
    if (!this.transformersService) return [];

    const groups: DuplicationGroup[] = [];
    const processed = new Set<string>();

    // Generate embeddings for all entities
    const entityTexts = entities.map((e) => this.entityToSearchText(e));
    const embeddingResults =
      await this.transformersService.generateBatchEmbeddings(entityTexts);

    if (!embeddingResults.data) return [];

    // Build embedding map
    const embeddingMap = new Map<string, Float32Array>();
    for (let i = 0; i < entities.length; i++) {
      embeddingMap.set(entities[i].id, embeddingResults.data[i].embedding);
    }

    // Find similar entities for each
    for (const entity of entities) {
      if (processed.has(entity.id)) continue;

      const entityEmbedding = embeddingMap.get(entity.id);
      if (!entityEmbedding) continue;

      const duplicatesResult = await this.transformersService.findSimilar(
        entityEmbedding,
        10,
        threshold
      );

      if (duplicatesResult.data && duplicatesResult.data.length > 0) {
        const duplicateEntities: Entity[] = [];

        for (const dup of duplicatesResult.data) {
          if (dup.entityId === entity.id) continue;

          const dupEntity = entities.find((e) => e.id === dup.entityId);
          if (dupEntity && !processed.has(dupEntity.id)) {
            duplicateEntities.push(dupEntity);
            processed.add(dupEntity.id);
          }
        }

        if (duplicateEntities.length > 0) {
          processed.add(entity.id);

          // Use LLM for advanced deduplication analysis
          let confidence = threshold;
          if (duplicateEntities.length === 1) {
            const analysis =
              await this.transformersService.analyzeForDuplication(
                this.entityToSearchText(entity),
                this.entityToSearchText(duplicateEntities[0])
              );
            if (analysis.data) {
              confidence = analysis.data.confidence;
            }
          }

          groups.push({
            primary_entity: entity,
            duplicates: duplicateEntities,
            confidence,
            merge_strategy: this.determineMergeStrategy(
              entity,
              duplicateEntities
            ),
            suggested_merge: this.createMergedEntity(
              entity,
              duplicateEntities,
              'properties'
            ),
          });
        }
      }
    }

    return groups;
  }

  /**
   * Convert entity to searchable text
   */
  private entityToSearchText(entity: Entity): string {
    const parts: string[] = [entity.name || '', entity.type];

    // Add key properties based on entity type
    const props = entity.properties || {};
    if (entity.type === 'Contact') {
      const { first_name, last_name, email, company, title } = props;
      if (first_name) parts.push(first_name);
      if (last_name) parts.push(last_name);
      if (email) parts.push(email);
      if (company) parts.push(company);
      if (title) parts.push(title);
    } else if (entity.type === 'Company') {
      const { company_name, industry, description, website } = props;
      if (company_name) parts.push(company_name);
      if (industry) parts.push(industry);
      if (description) parts.push(description);
      if (website) parts.push(website);
    }

    return parts.filter(Boolean).join(' ');
  }

  /**
   * Convert LinkedIn profile data to Contact entity
   */
  private convertLinkedInToContact(
    profile: LinkedInProfileData,
    profileUrl: string
  ): ExtractedEntity | null {
    if (!profile.name) return null;

    const nameParts = profile.name.split(' ');
    const properties: any = {
      full_name: profile.name,
      first_name: nameParts[0] || '',
      last_name: nameParts.slice(1).join(' ') || '',
    };

    if (profile.headline) properties.title = profile.headline;
    if (profile.location) properties.location = profile.location;
    if (profile.about) properties.bio = profile.about;
    if (profileUrl) properties.linkedin_url = profileUrl;
    if (profile.imageUrl) properties.image_url = profile.imageUrl;

    // Add experience as company if available
    if (profile.experience && profile.experience.length > 0) {
      const currentJob = profile.experience[0];
      if (currentJob.company) properties.company = currentJob.company;
      if (currentJob.title) properties.job_title = currentJob.title;
    }

    // Add skills as tags
    if (profile.skills) properties.tags = profile.skills;

    return {
      type: 'Contact',
      name: profile.name,
      properties,
      confidence: 0.9,
      source_text: `LinkedIn profile: ${profile.name}`,
    };
  }

  /**
   * Convert company data to Company entity
   */
  private convertToCompanyEntity(company: CompanyData): ExtractedEntity | null {
    if (!company.name) return null;

    const properties: any = {
      company_name: company.name,
    };

    if (company.description) properties.description = company.description;
    if (company.industry) properties.industry = company.industry;
    if (company.website) properties.website = company.website;
    if (company.location) properties.location = company.location;
    if (company.size) properties.size = company.size;
    if (company.founded) properties.founded = company.founded;
    if (company.logo) properties.logo_url = company.logo;
    if (company.specialties) properties.specialties = company.specialties;
    if (company.socialLinks) {
      if (company.socialLinks.linkedin)
        properties.linkedin_url = company.socialLinks.linkedin;
      if (company.socialLinks.twitter)
        properties.twitter_url = company.socialLinks.twitter;
    }

    return {
      type: 'Company',
      name: company.name,
      properties,
      confidence: 0.85,
      source_text: `Company data: ${company.name}`,
    };
  }

  /**
   * Check if HTML content seems like a company page
   */
  private seemsLikeCompanyPage(html: string): boolean {
    const companyIndicators = [
      'about us',
      'our company',
      'company overview',
      'founded in',
      'headquarters',
      'employees',
      'our mission',
      'leadership team',
      'careers',
      'contact us',
    ];

    const lowerHTML = html.toLowerCase();
    const matches = companyIndicators.filter((indicator) =>
      lowerHTML.includes(indicator)
    );
    return matches.length >= 3;
  }

  /**
   * Extract entities from HTML content
   */
  async extractEntitiesFromHTML(html: string): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        // Parse HTML
        if (!this.htmlParserService) {
          return [];
        }
        const parseResult = await this.htmlParserService.parseHTML(html);
        if (!parseResult.success || !parseResult.data) {
          return [];
        }

        const parsed = parseResult.data;
        const entities: any[] = [];

        // Check if it's a LinkedIn profile
        if (
          parsed.title?.includes('LinkedIn') ||
          html.includes('linkedin.com')
        ) {
          const profileResult = this.htmlParserService ?
            await this.htmlParserService.parseLinkedInProfile(html) : null;
          if (profileResult && profileResult.success && profileResult.data) {
            const contactEntity = this.convertLinkedInToContact(
              profileResult.data,
              profileResult.data.profileUrl || ''
            );
            if (contactEntity) {
              entities.push(contactEntity);
            }
          }
        }

        // Check if it's a company page
        if (this.seemsLikeCompanyPage(html) && this.htmlParserService) {
          const companyResult =
            await this.htmlParserService.parseCompanyData(html);
          if (companyResult.success && companyResult.data) {
            const companyEntity = this.convertToCompanyEntity(
              companyResult.data
            );
            if (companyEntity) {
              entities.push(companyEntity);
            }
          }
        }

        // Extract general entities using LLM
        const extractResult = await this.extractEntities({
          text: parsed.text,
          context: 'web_content'
        });
        if (extractResult.success && extractResult.data) {
          entities.push(...extractResult.data);
        }

        return entities;
      },
      {
        service: this.serviceName,
        operation: 'extractEntitiesFromHTML',
      }
    );
  }

  /**
   * Process LinkedIn profile HTML
   */
  async processLinkedInProfile(html: string): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        if (!this.htmlParserService) {
          throw new Error('HTMLParserService not initialized');
        }
        const profileResult =
          await this.htmlParserService.parseLinkedInProfile(html);
        if (!profileResult.success || !profileResult.data) {
          throw new Error('Failed to extract LinkedIn profile data');
        }

        const contactEntity = this.convertLinkedInToContact(
          profileResult.data,
          profileResult.data.profileUrl || ''
        );
        if (!contactEntity) {
          throw new Error('Failed to convert LinkedIn profile to contact');
        }
        const createdContact = await this.entityService.createEntity(
          'Contact',
          contactEntity.properties
        );

        // Create related entities
        if (profileResult.data.experience) {
          for (const exp of profileResult.data.experience) {
            // Create or find company entity
            const companyEntity = await this.entityService.createEntity(
              'Company',
              {
                company_name: exp.company,
              }
            );

            // Create relationship
            await this.relationshipService.createRelation(
              createdContact.data!.id,
              companyEntity.data!.id,
              'works_at',
              {
                title: exp.title,
                duration: exp.duration,
              }
            );
          }
        }

        return createdContact.data;
      },
      {
        service: this.serviceName,
        operation: 'processLinkedInProfile',
      }
    );
  }

  /**
   * Process company website HTML
   */
  async processCompanyWebsite(html: string): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        if (!this.htmlParserService) {
          throw new Error('HTMLParserService not initialized');
        }
        const companyResult =
          await this.htmlParserService.parseCompanyData(html);
        if (!companyResult.success || !companyResult.data) {
          throw new Error('Failed to extract company data');
        }

        const companyEntity = this.convertToCompanyEntity(companyResult.data);
        if (!companyEntity) {
          throw new Error('Failed to convert company data');
        }
        return await this.entityService.createEntity(
          'Company',
          companyEntity.properties
        );
      },
      {
        service: this.serviceName,
        operation: 'processCompanyWebsite',
      }
    );
  }

  // Helper methods

  private async generateSimpleEmbedding(
    text: string,
    dimensions: number
  ): Promise<Float32Array> {
    // Simple TF-IDF-like embedding (for demo purposes)
    // In production, use proper embedding models
    const words = text
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 0);
    const embedding = new Float32Array(dimensions);

    for (let i = 0; i < words.length && i < dimensions; i++) {
      // Simple hash-based feature
      let hash = 0;
      for (let j = 0; j < words[i].length; j++) {
        hash = ((hash << 5) - hash + words[i].charCodeAt(j)) & 0xffffffff;
      }
      embedding[i % dimensions] = (hash % 1000) / 1000;
    }

    // Normalize
    const magnitude = Math.sqrt(
      embedding.reduce((sum, val) => sum + val * val, 0)
    );
    if (magnitude > 0) {
      for (let i = 0; i < dimensions; i++) {
        embedding[i] /= magnitude;
      }
    }

    return embedding;
  }

  private calculateNameSimilarity(name1: string, name2: string): number {
    // Jaccard similarity of word sets
    const words1 = new Set(name1.split(/\W+/).filter((w) => w.length > 0));
    const words2 = new Set(name2.split(/\W+/).filter((w) => w.length > 0));

    const intersection = new Set([...words1].filter((w) => words2.has(w)));
    const union = new Set([...words1, ...words2]);

    return union.size > 0 ? intersection.size / union.size : 0;
  }

  private determineMergeStrategy(
    primary: Entity,
    duplicates: Entity[]
  ): 'properties' | 'latest' | 'manual' {
    // Simple heuristic: if entities have different creation times, use latest
    const allEntities = [primary, ...duplicates];
    const createdTimes = allEntities
      .map((e) => e.created_at)
      .filter((t) => t !== undefined)
      .map((t) => new Date(t!).getTime());

    if (createdTimes.length === allEntities.length) {
      const timeSpread = Math.max(...createdTimes) - Math.min(...createdTimes);
      if (timeSpread > 24 * 60 * 60 * 1000) {
        // More than 1 day
        return 'latest';
      }
    }

    // If properties are significantly different, suggest manual merge
    let totalProperties = 0;
    let conflictingProperties = 0;

    const allProperties = new Set<string>();
    allEntities.forEach((e) =>
      Object.keys(e.properties || {}).forEach((k) => allProperties.add(k))
    );

    for (const prop of allProperties) {
      totalProperties++;
      const values = allEntities
        .map((e) => (e.properties || {})[prop])
        .filter((v) => v !== undefined);
      const uniqueValues = new Set(values);
      if (uniqueValues.size > 1) {
        conflictingProperties++;
      }
    }

    const conflictRatio = conflictingProperties / totalProperties;
    return conflictRatio > 0.3 ? 'manual' : 'properties';
  }

  private createMergedEntity(
    primary: Entity,
    duplicates: Entity[],
    strategy: string
  ): Entity {
    const merged = { ...primary };

    if (strategy === 'latest') {
      // Use the most recently created entity as base
      const allEntities = [primary, ...duplicates];
      const latest = allEntities.reduce((latest, current) =>
        current.created_at &&
        latest.created_at &&
        current.created_at > latest.created_at
          ? current
          : latest
      );
      merged.properties = { ...(latest.properties || {}) };
    } else if (strategy === 'properties') {
      // Merge properties, preferring non-empty values
      for (const duplicate of duplicates) {
        for (const [key, value] of Object.entries(duplicate.properties || {})) {
          const mergedProps = merged.properties || {};
          if (
            value &&
            (!mergedProps[key] || mergedProps[key] === '')
          ) {
            if (!merged.properties) merged.properties = {};
            merged.properties[key] = value;
          }
        }
      }
    }

    return merged;
  }

  private getRequiredFieldsForEntity(entityType: EntityType): string[] {
    switch (entityType) {
      case 'Contact':
        return ['first_name', 'last_name', 'email'];
      case 'Company':
        return ['name', 'company_name'];
      case 'Email':
        return ['address'];
      case 'Phone':
        return ['number'];
      default:
        return ['name'];
    }
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
