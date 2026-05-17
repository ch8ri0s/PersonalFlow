// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Sync Agent
 * Handles intelligent sync operations following PersonalFlow's agent pattern
 * Similar to Fire Enrich pattern with confidence scoring and enrichment
 */

import { logger } from '../../../utils/logger';
import type { Entity } from '../../../services/kg/EntityService.types';
import { Email } from '../../../shared/validation/field';
import type { AppleContact } from '../services/AppleContactsSyncService';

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
      (appleContact.givenName ||
        appleContact.familyName ||
        appleContact.emailAddresses?.length)
    );
  }

  async enhance(appleContact: AppleContact): Promise<SyncEnrichmentResult> {
    const warnings: string[] = [];
    const suggestions: string[] = [];
    let confidence = 1.0;

    confidence = this.validateRequiredFields(
      appleContact,
      warnings,
      confidence
    );
    this.validateEmailFormats(appleContact, warnings);
    this.suggestEnrichments(appleContact, suggestions);

    return {
      confidence,
      enriched_data: {},
      warnings,
      suggestions,
      field_mappings: [],
    };
  }

  /**
   * Validate required contact fields
   */
  private validateRequiredFields(
    contact: AppleContact,
    warnings: string[],
    confidence: number
  ): number {
    let adjustedConfidence = confidence;

    if (!contact.givenName && !contact.familyName) {
      warnings.push('Contact has no name - using email or phone as identifier');
      adjustedConfidence *= 0.7;
    }

    if (!contact.emailAddresses?.length && !contact.phoneNumbers?.length) {
      warnings.push('Contact has no contact methods');
      adjustedConfidence *= 0.8;
    }

    return adjustedConfidence;
  }

  /**
   * Validate email formats
   *
   * Skips empty entries (the canonical `validateEmail` rejects empty
   * strings as `{ valid: false, error: 'Email is required' }`, which
   * would surface as a confusing "Invalid email format: " warning for
   * Apple Contacts that legitimately have an empty email slot).
   */
  private validateEmailFormats(
    contact: AppleContact,
    warnings: string[]
  ): void {
    if (!contact.emailAddresses) return;

    for (const email of contact.emailAddresses) {
      if (!email.value) continue;
      const result = Email.check(email.value, { required: true });
      if (!result.ok || result.value === null) {
        warnings.push(`Invalid email format: ${email.value}`);
      }
    }
  }

  /**
   * Suggest enrichment opportunities
   */
  private suggestEnrichments(
    contact: AppleContact,
    suggestions: string[]
  ): void {
    if (!contact.organizationName && contact.emailAddresses?.length) {
      suggestions.push('Company can be extracted from email domain');
    }
  }

  getConfidence(): number {
    return 0.95;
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
    try {
      // Try email matching first (highest confidence)
      const emailResult = await this.tryEmailMatching(appleContact);
      if (emailResult) return emailResult;

      // Try name matching second (medium confidence)
      const nameResult = await this.tryNameMatching(appleContact);
      if (nameResult) return nameResult;

      // Try phone matching third (lowest confidence)
      const phoneResult = await this.tryPhoneMatching(appleContact);
      if (phoneResult) return phoneResult;

      // No duplicates found
      return this.noDuplicatesFound();
    } catch (error) {
      logger.error('Duplicate detection error:', error as Error);
      return this.detectionFailed(error as Error);
    }
  }

  /**
   * Try matching by email address
   */
  private async tryEmailMatching(
    contact: AppleContact
  ): Promise<DuplicateDetectionResult | null> {
    if (!contact.emailAddresses?.length) return null;

    const primaryEmail = contact.emailAddresses[0].value;
    const emailResult = await this.searchService.findByEmail(primaryEmail);

    if (emailResult.success && emailResult.data?.length) {
      return {
        is_duplicate: true,
        confidence: 0.95,
        duplicate_entities: emailResult.data,
        reasoning: `Exact email match found: ${primaryEmail}`,
        merge_recommendation: 'auto_merge',
      };
    }

    return null;
  }

  /**
   * Try matching by name
   */
  private async tryNameMatching(
    contact: AppleContact
  ): Promise<DuplicateDetectionResult | null> {
    if (!contact.givenName || !contact.familyName) return null;

    const nameResult = await this.searchService.findDuplicateContacts({
      first_name: contact.givenName,
      last_name: contact.familyName,
    });

    if (!nameResult.success || !nameResult.data?.length) return null;

    const filtered = nameResult.data.filter(
      (c: Entity) => c.confidence && c.confidence > 0.7
    );

    if (filtered.length > 0) {
      return {
        is_duplicate: true,
        confidence: 0.75,
        duplicate_entities: filtered,
        reasoning: `Name match found: ${contact.givenName} ${contact.familyName}`,
        merge_recommendation: filtered.length === 1 ? 'manual_review' : 'skip',
      };
    }

    return null;
  }

  /**
   * Try matching by phone number
   */
  private async tryPhoneMatching(
    contact: AppleContact
  ): Promise<DuplicateDetectionResult | null> {
    if (!contact.phoneNumbers?.length) return null;

    const primaryPhone = contact.phoneNumbers[0].value;
    const phoneResult = await this.searchService.findByPhone(primaryPhone);

    if (phoneResult.success && phoneResult.data?.length) {
      return {
        is_duplicate: true,
        confidence: 0.65,
        duplicate_entities: phoneResult.data,
        reasoning: `Phone number match found: ${primaryPhone}`,
        merge_recommendation: 'manual_review',
      };
    }

    return null;
  }

  /**
   * Return no duplicates found result
   */
  private noDuplicatesFound(): DuplicateDetectionResult {
    return {
      is_duplicate: false,
      confidence: 0.9,
      duplicate_entities: [],
      reasoning: 'No duplicates detected',
    };
  }

  /**
   * Return detection failed result
   */
  private detectionFailed(error: Error): DuplicateDetectionResult {
    return {
      is_duplicate: false,
      confidence: 0.0,
      duplicate_entities: [],
      reasoning: `Detection failed: ${error.message}`,
    };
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

  canEnhance(_data: any): boolean {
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
        confidence: 1.0,
      });
    }

    if (appleContact.familyName) {
      field_mappings.push({
        source_field: 'familyName',
        target_field: 'last_name',
        value: appleContact.familyName,
        confidence: 1.0,
      });
    }

    if (appleContact.middleName) {
      field_mappings.push({
        source_field: 'middleName',
        target_field: 'middle_name',
        value: appleContact.middleName,
        confidence: 1.0,
      });
    }

    if (appleContact.organizationName) {
      field_mappings.push({
        source_field: 'organizationName',
        target_field: 'company',
        value: appleContact.organizationName,
        confidence: 0.95,
      });
    }

    if (appleContact.jobTitle) {
      field_mappings.push({
        source_field: 'jobTitle',
        target_field: 'title',
        value: appleContact.jobTitle,
        confidence: 0.95,
      });
    }

    if (appleContact.departmentName) {
      field_mappings.push({
        source_field: 'departmentName',
        target_field: 'department',
        value: appleContact.departmentName,
        confidence: 0.9,
      });
    }

    if (appleContact.note) {
      field_mappings.push({
        source_field: 'note',
        target_field: 'notes',
        value: appleContact.note,
        confidence: 1.0,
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
      field_mappings,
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

    const conflicts = this.detectConflicts(local, apple);

    if (conflicts.length === 0) {
      return this.noConflictsResult();
    }

    return this.applyStrategy(strategy, local, apple, conflicts);
  }

  /**
   * Detect conflicts between local and Apple data
   */
  private detectConflicts(local: Entity, apple: AppleContact): string[] {
    const conflicts: string[] = [];
    const props = local.properties || {};

    if (props.first_name !== apple.givenName) conflicts.push('first_name');
    if (props.last_name !== apple.familyName) conflicts.push('last_name');
    if (props.company !== apple.organizationName) conflicts.push('company');

    return conflicts;
  }

  /**
   * Return no conflicts result
   */
  private noConflictsResult(): ConflictResolutionResult {
    return {
      resolution: 'keep_local',
      confidence: 1.0,
      reasoning: 'No conflicts detected',
    };
  }

  /**
   * Apply resolution strategy
   */
  private applyStrategy(
    strategy: string,
    local: Entity,
    apple: AppleContact,
    conflicts: string[]
  ): ConflictResolutionResult {
    switch (strategy) {
      case 'prefer_local':
        return this.preferLocalResult(conflicts);

      case 'prefer_apple':
        return this.preferAppleResult(conflicts);

      case 'newest':
        return this.newestDataResult(local, apple);

      case 'manual':
      default:
        return this.manualReviewResult(local, apple, conflicts);
    }
  }

  /**
   * Prefer local data result
   */
  private preferLocalResult(conflicts: string[]): ConflictResolutionResult {
    return {
      resolution: 'keep_local',
      confidence: 0.9,
      reasoning: `Keeping local data (conflicts in: ${conflicts.join(', ')})`,
    };
  }

  /**
   * Prefer Apple data result
   */
  private preferAppleResult(conflicts: string[]): ConflictResolutionResult {
    return {
      resolution: 'keep_apple',
      confidence: 0.9,
      reasoning: `Keeping Apple data (conflicts in: ${conflicts.join(', ')})`,
    };
  }

  /**
   * Choose newest data result
   */
  private newestDataResult(
    local: Entity,
    apple: AppleContact
  ): ConflictResolutionResult {
    const localDate = local.updated_at
      ? new Date(local.updated_at)
      : new Date(0);
    const appleDate = apple.modificationDate || new Date(0);

    if (appleDate > localDate) {
      return {
        resolution: 'keep_apple',
        confidence: 0.85,
        reasoning: `Apple data is newer (modified ${appleDate.toISOString()})`,
      };
    }

    return {
      resolution: 'keep_local',
      confidence: 0.85,
      reasoning: `Local data is newer (modified ${localDate.toISOString()})`,
    };
  }

  /**
   * Manual review required result
   */
  private manualReviewResult(
    local: Entity,
    apple: AppleContact,
    conflicts: string[]
  ): ConflictResolutionResult {
    return {
      resolution: 'merge',
      merged_data: {
        ...local.properties,
        _apple_conflicts: conflicts,
        _apple_data: apple,
      },
      confidence: 0.5,
      reasoning: `Manual review required (conflicts in: ${conflicts.join(', ')})`,
    };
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
      mapping,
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
