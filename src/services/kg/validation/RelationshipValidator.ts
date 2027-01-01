// SPDX-License-Identifier: EUPL-1.2
/**
 * RelationshipValidator - Comprehensive Relationship Validation
 *
 * Validates relationships before creation/update following 2025 best practices:
 * - Type compatibility (e.g., Contact -> has_email -> Email)
 * - Cardinality constraints (e.g., max 1 primary email per contact)
 * - Business rules (e.g., valid employment dates)
 * - Cycle detection (e.g., prevent circular reporting structures)
 *
 * Special focus on:
 * - Work relationships (works_at)
 * - Contact information (has_email, has_phone, has_meeting_id)
 * - Tag relationships (tagged_with)
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type {
  CardinalityRule,
  TypeCompatibilityRule,
  ValidationContext,
  ValidationResult,
  ValidationRule,
} from './RelationshipValidator.types';
import {
  personEndpointResult,
  registerPersonRelationRules,
} from './personRelationRules';

export type {
  CardinalityRule,
  TypeCompatibilityRule,
  ValidationContext,
  ValidationResult,
  ValidationRule,
} from './RelationshipValidator.types';

/**
 * Comprehensive relationship validator with support for:
 * - Type compatibility rules
 * - Cardinality constraints
 * - Custom validation rules per relation type
 * - Cycle detection in hierarchical relationships
 */
export class RelationshipValidator extends BaseService {
  private readonly typeCompatibilityRules: Map<string, TypeCompatibilityRule> =
    new Map();
  private readonly cardinalityRules: Map<string, CardinalityRule> = new Map();
  private readonly customValidators: Map<string, ValidationRule[]> = new Map();

  constructor(db: IDatabaseAccess) {
    super('RelationshipValidator', db as any);
  }

  protected async initializeService(): Promise<void> {
    // Initialize default validation rules
    this.registerDefaultRules();
  }

  /**
   * Validate a relationship before creation
   */
  async validateRelationship(
    context: ValidationContext
  ): Promise<ServiceResult<ValidationResult>> {
    return safeExecute(
      async () => {
        const errors: string[] = [];
        const warnings: string[] = [];

        // 1. Fetch entities to validate types
        const fromEntity = await this.fetchEntity(context.from_entity_id);
        const toEntity = await this.fetchEntity(context.to_entity_id);

        if (!fromEntity) {
          errors.push(`From entity ${context.from_entity_id} does not exist`);
          return { valid: false, errors, warnings };
        }

        if (!toEntity) {
          errors.push(`To entity ${context.to_entity_id} does not exist`);
          return { valid: false, errors, warnings };
        }

        // Add entities to context
        context.from_entity = fromEntity;
        context.to_entity = toEntity;

        // 2. Validate type compatibility
        const typeResult = await this.validateTypeCompatibility(context);
        errors.push(...typeResult.errors);
        if (typeResult.warnings) warnings.push(...typeResult.warnings);

        // 3. Validate cardinality constraints
        const cardinalityResult = await this.validateCardinality(context);
        errors.push(...cardinalityResult.errors);
        if (cardinalityResult.warnings)
          warnings.push(...cardinalityResult.warnings);

        // 4. Run custom validators for this relation type
        const customResult = await this.runCustomValidators(context);
        errors.push(...customResult.errors);
        if (customResult.warnings) warnings.push(...customResult.warnings);

        // 5. Validate properties schema
        const propsResult = await this.validateProperties(context);
        errors.push(...propsResult.errors);
        if (propsResult.warnings) warnings.push(...propsResult.warnings);

        return {
          valid: errors.length === 0,
          errors,
          warnings: warnings.length > 0 ? warnings : undefined,
          ...(customResult.duplicate && { duplicate: customResult.duplicate }),
        };
      },
      {
        service: this.serviceName,
        operation: 'validateRelationship',
      }
    );
  }

  /**
   * Validate type compatibility (e.g., Contact -> has_email -> Email)
   */
  private async validateTypeCompatibility(
    context: ValidationContext
  ): Promise<ValidationResult> {
    const errors: string[] = [];
    const rule = this.typeCompatibilityRules.get(context.relation_type);

    if (!rule) {
      // No specific rule, allow any types (permissive by default)
      return { valid: true, errors: [] };
    }

    const fromType = context.from_entity?.type;
    const toType = context.to_entity?.type;

    // Story 95.1: one plain message for a person type on a non-person end.
    const personResult = personEndpointResult(context);
    if (personResult) return personResult;

    if (!rule.from_types.includes(fromType)) {
      errors.push(
        `Relation ${context.relation_type} cannot start from ${fromType}. ` +
          `Allowed types: ${rule.from_types.join(', ')}`
      );
    }

    if (!rule.to_types.includes(toType)) {
      errors.push(
        `Relation ${context.relation_type} cannot point to ${toType}. ` +
          `Allowed types: ${rule.to_types.join(', ')}`
      );
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Validate cardinality constraints (e.g., max 1 primary email)
   */
  private async validateCardinality(
    context: ValidationContext
  ): Promise<ValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    const rule = this.cardinalityRules.get(context.relation_type);

    if (!rule) {
      return { valid: true, errors: [], warnings: [] };
    }

    // Fetch existing relations of this type from the same entity
    const existingRelations = await this.fetchExistingRelations(
      context.from_entity_id,
      context.relation_type
    );

    context.existing_relations = existingRelations;

    // Check max constraint
    if (rule.max !== undefined && existingRelations.length >= rule.max) {
      errors.push(
        `Cannot create ${context.relation_type}: Maximum of ${rule.max} allowed. ` +
          `Contact already has ${existingRelations.length}.`
      );
    }

    // Check unique constraint (no duplicate to_entity_id)
    if (rule.require_unique) {
      const duplicate = existingRelations.find(
        (r) => r.to_entity_id === context.to_entity_id
      );
      if (duplicate) {
        errors.push(
          `Duplicate ${context.relation_type} relationship already exists ` +
            `to entity ${context.to_entity_id}`
        );
      }
    }

    // Check primary constraint (exactly one is_primary=true)
    if (rule.require_primary && context.properties?.is_primary === true) {
      const existingPrimary = existingRelations.find(
        (r) => r.properties?.is_primary === true
      );
      if (existingPrimary) {
        warnings.push(
          `Another primary ${context.relation_type} already exists. ` +
            `Creating this will make multiple primary relationships. ` +
            `Consider updating the existing primary first.`
        );
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  /**
   * Run custom validators for specific relation types
   */
  private async runCustomValidators(
    context: ValidationContext
  ): Promise<ValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    const validators = this.customValidators.get(context.relation_type);

    if (!validators || validators.length === 0) {
      return { valid: true, errors: [], warnings: [] };
    }

    let duplicate: ValidationResult['duplicate'];
    for (const validator of validators) {
      const result = await validator.validate(context);
      duplicate ??= result.duplicate;

      if (validator.severity === 'error') {
        errors.push(...result.errors);
      } else {
        warnings.push(...result.errors);
      }

      if (result.warnings) {
        warnings.push(...result.warnings);
      }
    }

    return { valid: errors.length === 0, errors, warnings, duplicate };
  }

  /**
   * Validate properties schema for specific relation types
   */
  private async validateProperties(
    context: ValidationContext
  ): Promise<ValidationResult> {
    const props = context.properties || {};

    // Validate based on relation type
    switch (context.relation_type) {
      case 'works_at':
        return this.validateWorksAtProperties(props);
      case 'has_email':
        return this.validateHasEmailProperties(props);
      case 'has_phone':
        return this.validateHasPhoneProperties(props);
      case 'has_meeting_id':
        return this.validateHasMeetingIdProperties(props);
      case 'tagged_with':
        return this.validateTaggedWithProperties(props);
      default:
        return { valid: true, errors: [] };
    }
  }

  /**
   * Validate works_at relationship properties
   */
  private validateWorksAtProperties(
    props: Record<string, any>
  ): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    this.validateEmploymentDates(props, errors);
    this.validateEmploymentDateLogic(props, errors);
    this.validateCurrentStatusConsistency(props, warnings);
    this.validateEmploymentType(props, warnings);

    return { valid: errors.length === 0, errors, warnings };
  }

  private validateEmploymentDates(
    props: Record<string, any>,
    errors: string[]
  ): void {
    if (props.start_date && !this.isValidDate(props.start_date)) {
      errors.push(`Invalid start_date format: ${props.start_date}`);
    }

    if (props.end_date && !this.isValidDate(props.end_date)) {
      errors.push(`Invalid end_date format: ${props.end_date}`);
    }
  }

  private validateEmploymentDateLogic(
    props: Record<string, any>,
    errors: string[]
  ): void {
    if (props.start_date && props.end_date) {
      const start = new Date(props.start_date);
      const end = new Date(props.end_date);

      if (end < start) {
        errors.push('Employment end_date cannot be before start_date');
      }
    }
  }

  private validateCurrentStatusConsistency(
    props: Record<string, any>,
    warnings: string[]
  ): void {
    if (props.is_current === true && props.end_date) {
      warnings.push(
        'Relationship marked as current (is_current=true) but has an end_date. ' +
          'Consider setting is_current=false for past employment.'
      );
    }

    if (props.is_current === false && !props.end_date) {
      warnings.push(
        'Relationship marked as not current (is_current=false) but missing end_date. ' +
          'Consider adding an end_date for clarity.'
      );
    }
  }

  private validateEmploymentType(
    props: Record<string, any>,
    warnings: string[]
  ): void {
    if (props.employment_type) {
      const validTypes = [
        'full_time',
        'part_time',
        'contract',
        'freelance',
        'internship',
      ];
      if (!validTypes.includes(props.employment_type)) {
        warnings.push(
          `Unusual employment_type: ${props.employment_type}. ` +
            `Standard types: ${validTypes.join(', ')}`
        );
      }
    }
  }

  /**
   * Validate has_email relationship properties
   */
  private validateHasEmailProperties(
    props: Record<string, any>
  ): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Validate email_type
    if (props.email_type) {
      const validTypes = ['work', 'personal', 'other'];
      if (!validTypes.includes(props.email_type)) {
        warnings.push(
          `Unusual email_type: ${props.email_type}. ` +
            `Standard types: ${validTypes.join(', ')}`
        );
      }
    }

    // Validate verified_at date
    if (props.verified_at && !this.isValidDate(props.verified_at)) {
      errors.push(`Invalid verified_at date: ${props.verified_at}`);
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  /**
   * Validate has_phone relationship properties
   */
  private validateHasPhoneProperties(
    props: Record<string, any>
  ): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Validate phone_type
    if (props.phone_type) {
      const validTypes = ['mobile', 'work', 'home', 'fax', 'other'];
      if (!validTypes.includes(props.phone_type)) {
        warnings.push(
          `Unusual phone_type: ${props.phone_type}. ` +
            `Standard types: ${validTypes.join(', ')}`
        );
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  /**
   * Validate has_meeting_id relationship properties
   */
  private validateHasMeetingIdProperties(
    props: Record<string, any>
  ): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Validate platform
    if (props.platform) {
      const validPlatforms = ['zoom', 'teams', 'meet', 'webex', 'other'];
      if (!validPlatforms.includes(props.platform)) {
        warnings.push(
          `Unusual platform: ${props.platform}. ` +
            `Standard platforms: ${validPlatforms.join(', ')}`
        );
      }
    }

    // Validate shared_at date
    if (props.shared_at && !this.isValidDate(props.shared_at)) {
      errors.push(`Invalid shared_at date: ${props.shared_at}`);
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  /**
   * Validate tagged_with relationship properties
   */
  private validateTaggedWithProperties(
    props: Record<string, any>
  ): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Validate tagged_at date
    if (props.tagged_at && !this.isValidDate(props.tagged_at)) {
      errors.push(`Invalid tagged_at date: ${props.tagged_at}`);
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  /**
   * Register default validation rules for PersonalFlow
   */
  private registerDefaultRules(): void {
    // ==========================================
    // TYPE COMPATIBILITY RULES
    // ==========================================

    // works_at: Contact -> Company
    this.typeCompatibilityRules.set('works_at', {
      from_types: ['Contact', 'User'],
      to_types: ['Company'],
    });

    // has_email: Contact -> Email
    this.typeCompatibilityRules.set('has_email', {
      from_types: ['Contact', 'User', 'Company'],
      to_types: ['Email'],
    });

    // has_phone: Contact -> Phone
    this.typeCompatibilityRules.set('has_phone', {
      from_types: ['Contact', 'User', 'Company'],
      to_types: ['Phone'],
    });

    // has_meeting_id: Contact -> MeetingID
    this.typeCompatibilityRules.set('has_meeting_id', {
      from_types: ['Contact', 'User'],
      to_types: ['MeetingID'],
    });

    // task_for: Task -> Contact | Company (M9)
    this.typeCompatibilityRules.set('task_for', {
      from_types: ['Task'],
      to_types: ['Contact', 'Company'],
    });

    // tagged_with: Any entity -> Tag
    this.typeCompatibilityRules.set('tagged_with', {
      from_types: [
        'Contact',
        'Company',
        'Email',
        'Phone',
        'Meeting',
        'Note',
        'Tag',
      ],
      to_types: ['Tag'],
    });

    // ==========================================
    // CARDINALITY RULES
    // ==========================================

    // has_email: Allow multiple, but require unique, support primary
    this.cardinalityRules.set('has_email', {
      require_unique: true,
      require_primary: true,
    });

    // has_phone: Allow multiple, but require unique, support primary
    this.cardinalityRules.set('has_phone', {
      require_unique: true,
      require_primary: true,
    });

    // has_meeting_id: Allow multiple, but require unique
    this.cardinalityRules.set('has_meeting_id', {
      require_unique: true,
    });

    // ==========================================
    // CUSTOM VALIDATORS
    // ==========================================

    // works_at: Validate no overlapping current employments
    this.customValidators.set('works_at', [
      {
        name: 'no_overlapping_current_employment',
        severity: 'warning',
        validate: async (context: ValidationContext) => {
          const errors: string[] = [];

          if (context.properties?.is_current === true) {
            const existingCurrent = context.existing_relations?.find(
              (r) => r.properties?.is_current === true
            );

            if (existingCurrent) {
              errors.push(
                'Contact already has a current employment. ' +
                  'Consider ending the previous employment before adding a new one.'
              );
            }
          }

          return { valid: errors.length === 0, errors };
        },
      },
      {
        name: 'validate_job_title',
        severity: 'warning',
        validate: async (context: ValidationContext) => {
          const errors: string[] = [];
          const props = context.properties || {};

          // Fix (export-drift train): `title` is the canonical works_at
          // title key (CompanyRelationManager) — its presence must not
          // trigger the missing-title warning.
          if (!props.title && !props.job_title && !props.position) {
            errors.push(
              'Employment relationship missing job_title or position. ' +
                'Consider adding this information for clarity.'
            );
          }

          return { valid: true, errors }; // Warning only
        },
      },
    ]);

    // tagged_with: Prevent duplicate tags
    this.customValidators.set('tagged_with', [
      {
        name: 'no_duplicate_tags',
        severity: 'error',
        validate: async (context: ValidationContext) => {
          const errors: string[] = [];

          const duplicate = context.existing_relations?.find(
            (r) => r.to_entity_id === context.to_entity_id
          );

          if (duplicate) {
            errors.push(
              `Entity already tagged with ${context.to_entity?.name || 'this tag'}`
            );
          }

          return { valid: errors.length === 0, errors };
        },
      },
    ]);

    // Story 95.1: person types — Contact <-> Contact, one row per fact.
    registerPersonRelationRules(this.db as IDatabaseAccess, {
      typeCompatibilityRules: this.typeCompatibilityRules,
      customValidators: this.customValidators,
    });
  }

  /**
   * Register a custom validation rule
   */
  registerValidator(relationType: string, validator: ValidationRule): void {
    const existing = this.customValidators.get(relationType) || [];
    this.customValidators.set(relationType, [...existing, validator]);
  }

  /**
   * Register a type compatibility rule
   */
  registerTypeCompatibility(
    relationType: string,
    rule: TypeCompatibilityRule
  ): void {
    this.typeCompatibilityRules.set(relationType, rule);
  }

  /**
   * Register a cardinality rule
   */
  registerCardinalityRule(relationType: string, rule: CardinalityRule): void {
    this.cardinalityRules.set(relationType, rule);
  }

  // ==========================================
  // HELPER METHODS
  // ==========================================

  private async fetchEntity(entityId: string): Promise<any> {
    // Canonical IDatabaseAccess primitive — no raw better-sqlite3 handle.
    // `all(...)[0]` (union-safe) matches the single-row `.get()` for a PK filter.
    const rows = await this.db!.all(
      'SELECT * FROM entities WHERE id = ? AND is_current = 1 AND deleted_at IS NULL',
      [entityId]
    );
    const row = rows[0];

    if (!row) return null;

    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties: row.properties ? JSON.parse(row.properties) : {},
    };
  }

  private async fetchExistingRelations(
    fromEntityId: string,
    relationType: string
  ): Promise<any[]> {
    // Canonical IDatabaseAccess primitive — no raw better-sqlite3 handle.
    const rows = await this.db!.all(
      `
      SELECT * FROM relations
      WHERE from_entity_id = ?
        AND relation_type = ?
        AND is_current = 1
        AND deleted_at IS NULL
    `,
      [fromEntityId, relationType]
    );

    return rows.map((row) => ({
      id: row.id,
      from_entity_id: row.from_entity_id,
      to_entity_id: row.to_entity_id,
      relation_type: row.relation_type,
      properties: row.properties ? JSON.parse(row.properties) : {},
    }));
  }

  private isValidDate(dateString: string): boolean {
    // Accept ISO 8601 dates (YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS)
    const isoDateRegex = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?)?$/;
    if (!isoDateRegex.test(dateString)) return false;

    const parsed = new Date(dateString);
    return !isNaN(parsed.getTime());
  }
}
