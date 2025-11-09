/**
 * Apple Contacts Sync Agent
 * Handles intelligent sync operations following PersonalFlow's agent pattern
 * Similar to Fire Enrich pattern with confidence scoring and enrichment
 */

import { logger } from '../../../utils/logger';
import type { Entity } from '../EntityService.types';
import type { AppleContact } from '../integrations/AppleContactsSyncService';

export interface SyncEnrichmentResult {
  confidence: number;
  enriched_data: Partial<Entity>;
  warnings: string[];
  suggestions: string[];
  field_mappings: FieldMapping[];
}

export interface FieldMapping {
  source_field: string;
  target_field: string;
  value: any;
  confidence: number;
  transformation?: string;
}

export interface DuplicateDetectionResult {
  is_duplicate: boolean;
  confidence: number;
  duplicate_entities: Entity[];
  reasoning: string;
  merge_recommendation?: 'auto_merge' | 'manual_review' | 'skip';
}

export interface ConflictResolutionResult {
  resolution: 'keep_local' | 'keep_apple' | 'merge';
  merged_data?: any;
  confidence: number;
  reasoning: string;
}

/**
 * Base Agent Interface
 */
interface IAgent {
  canEnhance(data: any): boolean;
  enhance(data: any): Promise<any>;
  getConfidence(): number;
}

/**
 * Contact Validation Agent
 * Validates Apple Contact data before processing
 */
export class ContactValidationAgent implements IAgent {
  canEnhance(appleContact: AppleContact): boolean {
    return !!(
      appleContact.identifier &&
      (appleContact.givenName || appleContact.familyName || appleContact.emailAddresses?.length)
    );
  }

  async enhance(appleContact: AppleContact): Promise<SyncEnrichmentResult> {
    const warnings: string[] = [];
    const suggestions: string[] = [];
    let confidence = 1.0;

    // Validate required fields
    if (!appleContact.givenName && !appleContact.familyName) {
      warnings.push('Contact has no name - using email or phone as identifier');
      confidence *= 0.7;
    }

    if (!appleContact.emailAddresses?.length && !appleContact.phoneNumbers?.length) {
      warnings.push('Contact has no contact methods');
      confidence *= 0.8;
    }

    // Validate email formats
    if (appleContact.emailAddresses) {
      for (const email of appleContact.emailAddresses) {
        if (!this.isValidEmail(email.value)) {
          warnings.push(`Invalid email format: ${email.value}`);
          confidence *= 0.9;
        }
      }
    }

    // Suggest enrichment opportunities
    if (!appleContact.organizationName && appleContact.emailAddresses?.length) {
      suggestions.push('Company can be extracted from email domain');
    }

    return {
      confidence,
      enriched_data: {},
      warnings,
      suggestions,
      field_mappings: []
    };
  }

  getConfidence(): number {
    return 0.95;
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
}

/**
 * Duplicate Detection Agent
 * Detects potential duplicates using multiple strategies
 */
export class DuplicateDetectionAgent implements IAgent {
  private searchService: any;

  constructor(searchService: any) {
    this.searchService = searchService;
  }

  canEnhance(data: any): boolean {
    return !!(data.givenName || data.familyName || data.emailAddresses?.length);
  }

  async enhance(appleContact: AppleContact): Promise<DuplicateDetectionResult> {
    const duplicates: Entity[] = [];
    let confidence = 0.0;
    let reasoning = '';

    try {
      // Strategy 1: Email matching (highest confidence)
      if (appleContact.emailAddresses && appleContact.emailAddresses.length > 0) {
        const primaryEmail = appleContact.emailAddresses[0].value;
        const emailResult = await this.searchService.findByEmail(primaryEmail);

        if (emailResult.success && emailResult.data && emailResult.data.length > 0) {
          duplicates.push(...emailResult.data);
          confidence = 0.95;
          reasoning = `Exact email match found: ${primaryEmail}`;

          return {
            is_duplicate: true,
            confidence,
            duplicate_entities: duplicates,
            reasoning,
            merge_recommendation: 'auto_merge'
          };
        }
      }

      // Strategy 2: Name matching (medium confidence)
      if (appleContact.givenName && appleContact.familyName) {
        const nameResult = await this.searchService.findDuplicateContacts({
          first_name: appleContact.givenName,
          last_name: appleContact.familyName
        });

        if (nameResult.success && nameResult.data && nameResult.data.length > 0) {
          // Filter out false positives
          const filtered = nameResult.data.filter((contact: Entity) =>
            contact.confidence && contact.confidence > 0.7
          );

          if (filtered.length > 0) {
            duplicates.push(...filtered);
            confidence = 0.75;
            reasoning = `Name match found: ${appleContact.givenName} ${appleContact.familyName}`;

            return {
              is_duplicate: true,
              confidence,
              duplicate_entities: duplicates,
              reasoning,
              merge_recommendation: duplicates.length === 1 ? 'manual_review' : 'skip'
            };
          }
        }
      }

      // Strategy 3: Phone matching (medium-low confidence)
      if (appleContact.phoneNumbers && appleContact.phoneNumbers.length > 0) {
        const primaryPhone = appleContact.phoneNumbers[0].value;
        const phoneResult = await this.searchService.findByPhone(primaryPhone);

        if (phoneResult.success && phoneResult.data && phoneResult.data.length > 0) {
          duplicates.push(...phoneResult.data);
          confidence = 0.65;
          reasoning = `Phone number match found: ${primaryPhone}`;

          return {
            is_duplicate: true,
            confidence,
            duplicate_entities: duplicates,
            reasoning,
            merge_recommendation: 'manual_review'
          };
        }
      }

      // No duplicates found
      return {
        is_duplicate: false,
        confidence: 0.9,
        duplicate_entities: [],
        reasoning: 'No duplicates detected'
      };
    } catch (error) {
      logger.error('Duplicate detection error:', error as Error);
      return {
        is_duplicate: false,
        confidence: 0.0,
        duplicate_entities: [],
        reasoning: `Detection failed: ${(error as Error).message}`
      };
    }
  }

  getConfidence(): number {
    return 0.85;
  }
}

/**
 * Field Mapping Agent
 * Uses LLM for intelligent field mapping
 */
export class FieldMappingAgent implements IAgent {
  private intelligenceService?: any;

  constructor(intelligenceService?: any) {
    this.intelligenceService = intelligenceService;
  }

  canEnhance(data: any): boolean {
    return true; // Can always map fields
  }

  async enhance(appleContact: AppleContact): Promise<SyncEnrichmentResult> {
    const field_mappings: FieldMapping[] = [];
    let confidence = 1.0;

    // Basic field mappings
    if (appleContact.givenName) {
      field_mappings.push({
        source_field: 'givenName',
        target_field: 'first_name',
        value: appleContact.givenName,
        confidence: 1.0
      });
    }

    if (appleContact.familyName) {
      field_mappings.push({
        source_field: 'familyName',
        target_field: 'last_name',
        value: appleContact.familyName,
        confidence: 1.0
      });
    }

    if (appleContact.middleName) {
      field_mappings.push({
        source_field: 'middleName',
        target_field: 'middle_name',
        value: appleContact.middleName,
        confidence: 1.0
      });
    }

    if (appleContact.organizationName) {
      field_mappings.push({
        source_field: 'organizationName',
        target_field: 'company',
        value: appleContact.organizationName,
        confidence: 0.95
      });
    }

    if (appleContact.jobTitle) {
      field_mappings.push({
        source_field: 'jobTitle',
        target_field: 'title',
        value: appleContact.jobTitle,
        confidence: 0.95
      });
    }

    if (appleContact.departmentName) {
      field_mappings.push({
        source_field: 'departmentName',
        target_field: 'department',
        value: appleContact.departmentName,
        confidence: 0.9
      });
    }

    if (appleContact.note) {
      field_mappings.push({
        source_field: 'note',
        target_field: 'notes',
        value: appleContact.note,
        confidence: 1.0
      });
    }

    // Contact methods are handled separately in the service

    const enriched_data: Partial<Entity> = {};
    for (const mapping of field_mappings) {
      (enriched_data as any)[mapping.target_field] = mapping.value;
    }

    return {
      confidence,
      enriched_data,
      warnings: [],
      suggestions: [],
      field_mappings
    };
  }

  getConfidence(): number {
    return 0.9;
  }
}

/**
 * Conflict Resolution Agent
 * Resolves conflicts between Apple and PersonalFlow data
 */
export class ConflictResolutionAgent implements IAgent {
  canEnhance(data: { local: Entity; apple: AppleContact }): boolean {
    return !!(data.local && data.apple);
  }

  async enhance(data: {
    local: Entity;
    apple: AppleContact;
    strategy?: 'prefer_local' | 'prefer_apple' | 'newest' | 'manual';
  }): Promise<ConflictResolutionResult> {
    const { local, apple, strategy = 'newest' } = data;

    // Detect conflicts
    const conflicts: string[] = [];
    const props = local.properties || {};

    if (props.first_name !== apple.givenName) {
      conflicts.push('first_name');
    }

    if (props.last_name !== apple.familyName) {
      conflicts.push('last_name');
    }

    if (props.company !== apple.organizationName) {
      conflicts.push('company');
    }

    // No conflicts
    if (conflicts.length === 0) {
      return {
        resolution: 'keep_local',
        confidence: 1.0,
        reasoning: 'No conflicts detected'
      };
    }

    // Apply resolution strategy
    switch (strategy) {
      case 'prefer_local':
        return {
          resolution: 'keep_local',
          confidence: 0.9,
          reasoning: `Keeping local data (conflicts in: ${conflicts.join(', ')})`
        };

      case 'prefer_apple':
        return {
          resolution: 'keep_apple',
          confidence: 0.9,
          reasoning: `Keeping Apple data (conflicts in: ${conflicts.join(', ')})`
        };

      case 'newest': {
        const localDate = local.updated_at ? new Date(local.updated_at) : new Date(0);
        const appleDate = apple.modificationDate || new Date(0);

        if (appleDate > localDate) {
          return {
            resolution: 'keep_apple',
            confidence: 0.85,
            reasoning: `Apple data is newer (modified ${appleDate.toISOString()})`
          };
        } else {
          return {
            resolution: 'keep_local',
            confidence: 0.85,
            reasoning: `Local data is newer (modified ${localDate.toISOString()})`
          };
        }
      }

      case 'manual':
      default:
        return {
          resolution: 'merge',
          merged_data: {
            ...local.properties,
            _apple_conflicts: conflicts,
            _apple_data: apple
          },
          confidence: 0.5,
          reasoning: `Manual review required (conflicts in: ${conflicts.join(', ')})`
        };
    }
  }

  getConfidence(): number {
    return 0.8;
  }
}

/**
 * Apple Contacts Sync Agent Orchestrator
 * Coordinates all sync agents following Fire Enrich pattern
 */
export class AppleContactsSyncAgentOrchestrator {
  private validationAgent: ContactValidationAgent;
  private duplicateAgent: DuplicateDetectionAgent;
  private mappingAgent: FieldMappingAgent;
  private conflictAgent: ConflictResolutionAgent;

  constructor(searchService: any, intelligenceService?: any) {
    this.validationAgent = new ContactValidationAgent();
    this.duplicateAgent = new DuplicateDetectionAgent(searchService);
    this.mappingAgent = new FieldMappingAgent(intelligenceService);
    this.conflictAgent = new ConflictResolutionAgent();
  }

  /**
   * Process Apple Contact through all agents
   */
  async processAppleContact(
    appleContact: AppleContact,
    options: { check_duplicates?: boolean; auto_merge?: boolean } = {}
  ): Promise<{
    validation: SyncEnrichmentResult;
    duplicates?: DuplicateDetectionResult;
    mapping: SyncEnrichmentResult;
  }> {
    // 1. Validate
    const validation = await this.validationAgent.enhance(appleContact);

    // 2. Check for duplicates
    let duplicates: DuplicateDetectionResult | undefined;
    if (options.check_duplicates !== false) {
      duplicates = await this.duplicateAgent.enhance(appleContact);
    }

    // 3. Map fields
    const mapping = await this.mappingAgent.enhance(appleContact);

    return {
      validation,
      duplicates,
      mapping
    };
  }

  /**
   * Resolve conflict between local and Apple data
   */
  async resolveConflict(
    local: Entity,
    apple: AppleContact,
    strategy?: 'prefer_local' | 'prefer_apple' | 'newest' | 'manual'
  ): Promise<ConflictResolutionResult> {
    return this.conflictAgent.enhance({ local, apple, strategy });
  }
}
