// @ts-nocheck
/**
 * Knowledge Graph Validator
 * 
 * Provides schema validation and data integrity checks for the Knowledge Graph.
 * Handles database schema verification, entity validation, and consistency enforcement.
 */

import { logger } from '../../../utils/logger';
import type { DatabaseService as DatabaseServiceType, ServiceResult } from '../../../types/services';
import type {
  Entity,
  Observation,
  EntityRelation
} from '../../../types/knowledgeGraph';
import type {
  ValidationResult,
  SchemaValidationResult
} from '../types';

export class KnowledgeGraphValidator {
  private db: DatabaseServiceType;

  constructor(db: DatabaseServiceType) {
    this.db = db;
  }

  /**
   * Verify database schema is properly set up
   */
  async verifySchema(): Promise<ServiceResult<SchemaValidationResult>> {
    try {
      const validation = await this.performSchemaValidation();

      logger.info('Schema validation completed', {
        isValid: validation.isValid,
        errorCount: validation.errors.length,
        warningCount: validation.warnings.length
      });

      return { success: true, data: validation };

    } catch (error) {
      logger.error('Failed to verify schema', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Validate entity data structure and constraints
   */
  validateEntity(entity: Entity): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];

    // Required fields
    if (!entity.id || typeof entity.id !== 'string') {
      errors.push('Entity must have a valid ID');
    }

    if (!entity.type || typeof entity.type !== 'string') {
      errors.push('Entity must have a valid type');
    }

    if (!entity.name || typeof entity.name !== 'string') {
      errors.push('Entity must have a valid name');
    } else if (entity.name.length < 2) {
      warnings.push('Entity name is very short');
    } else if (entity.name.length > 200) {
      warnings.push('Entity name is very long');
    }

    // Properties validation
    if (entity.properties && typeof entity.properties !== 'object') {
      errors.push('Entity properties must be an object');
    } else if (entity.properties) {
      const propValidation = this.validateProperties(entity.properties);
      errors.push(...propValidation.errors);
      warnings.push(...propValidation.warnings);
      suggestions.push(...propValidation.suggestions);
    }

    // Metadata validation
    if (entity.metadata && typeof entity.metadata !== 'object') {
      errors.push('Entity metadata must be an object');
    } else if (entity.metadata) {
      const metaValidation = this.validateMetadata(entity.metadata);
      errors.push(...metaValidation.errors);
      warnings.push(...metaValidation.warnings);
    }

    // Type-specific validations
    const typeValidation = this.validateEntityType(entity);
    errors.push(...typeValidation.errors);
    warnings.push(...typeValidation.warnings);
    suggestions.push(...typeValidation.suggestions);

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions
    };
  }

  /**
   * Validate observation data structure and constraints
   */
  validateObservation(observation: Observation): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];

    // Required fields
    if (!observation.id || typeof observation.id !== 'string') {
      errors.push('Observation must have a valid ID');
    }

    if (!observation.entity_id || typeof observation.entity_id !== 'string') {
      errors.push('Observation must have a valid entity ID');
    }

    if (!observation.category || typeof observation.category !== 'string') {
      errors.push('Observation must have a valid category');
    }

    if (!observation.type || typeof observation.type !== 'string') {
      errors.push('Observation must have a valid type');
    }

    if (observation.value === undefined || observation.value === null) {
      errors.push('Observation must have a value');
    }

    // Confidence validation
    if (typeof observation.confidence !== 'number' || 
        observation.confidence < 0 || 
        observation.confidence > 1) {
      errors.push('Observation confidence must be a number between 0 and 1');
    } else {
      if (observation.confidence < 0.3) {
        warnings.push('Observation has very low confidence');
        suggestions.push('Consider reviewing or removing low confidence observations');
      }
    }

    // Source validation
    if (!observation.source || typeof observation.source !== 'string') {
      warnings.push('Observation should have a source specified');
    }

    // Category-specific validations
    const categoryValidation = this.validateObservationCategory(observation);
    errors.push(...categoryValidation.errors);
    warnings.push(...categoryValidation.warnings);
    suggestions.push(...categoryValidation.suggestions);

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions
    };
  }

  /**
   * Validate relationship data structure and constraints
   */
  validateRelationship(relation: EntityRelation): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];

    // Required fields
    if (!relation.id || typeof relation.id !== 'string') {
      errors.push('Relation must have a valid ID');
    }

    if (!relation.source_entity_id || typeof relation.source_entity_id !== 'string') {
      errors.push('Relation must have a valid source entity ID');
    }

    if (!relation.target_entity_id || typeof relation.target_entity_id !== 'string') {
      errors.push('Relation must have a valid target entity ID');
    }

    if (!relation.type || typeof relation.type !== 'string') {
      errors.push('Relation must have a valid type');
    }

    // Self-reference check
    if (relation.source_entity_id === relation.target_entity_id) {
      errors.push('Relation cannot be self-referencing');
    }

    // Strength validation
    if (typeof relation.strength !== 'number' || 
        relation.strength < 0 || 
        relation.strength > 1) {
      errors.push('Relation strength must be a number between 0 and 1');
    } else {
      if (relation.strength < 0.1) {
        warnings.push('Relation has very low strength');
        suggestions.push('Consider if this weak relationship is meaningful');
      }
    }

    // Properties validation
    if (relation.properties && typeof relation.properties !== 'object') {
      errors.push('Relation properties must be an object');
    }

    // Type-specific validations
    const typeValidation = this.validateRelationType(relation);
    errors.push(...typeValidation.errors);
    warnings.push(...typeValidation.warnings);
    suggestions.push(...typeValidation.suggestions);

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions
    };
  }

  /**
   * Check for data consistency issues across the knowledge graph
   */
  async checkDataConsistency(): Promise<ServiceResult<ValidationResult>> {
    try {
      const errors: string[] = [];
      const warnings: string[] = [];
      const suggestions: string[] = [];

      // Check for orphaned observations
      const orphanedObsCount = await this.countOrphanedObservations();
      if (orphanedObsCount > 0) {
        errors.push(`Found ${orphanedObsCount} orphaned observations`);
        suggestions.push('Clean up orphaned observations to maintain data integrity');
      }

      // Check for orphaned relations
      const orphanedRelCount = await this.countOrphanedRelations();
      if (orphanedRelCount > 0) {
        errors.push(`Found ${orphanedRelCount} orphaned relations`);
        suggestions.push('Clean up orphaned relations to maintain data integrity');
      }

      // Check for entities without observations
      const entitiesWithoutObs = await this.countEntitiesWithoutObservations();
      if (entitiesWithoutObs > 0) {
        warnings.push(`Found ${entitiesWithoutObs} entities without observations`);
        suggestions.push('Consider adding observations to entities or reviewing if they are needed');
      }

      // Check for duplicate entities
      const duplicateCount = await this.countPotentialDuplicateEntities();
      if (duplicateCount > 0) {
        warnings.push(`Found ${duplicateCount} potential duplicate entities`);
        suggestions.push('Review and merge duplicate entities');
      }

      // Check for circular relations
      const circularRelations = await this.findCircularRelations();
      if (circularRelations.length > 0) {
        errors.push(`Found ${circularRelations.length} circular relations`);
        suggestions.push('Review and resolve circular relationship patterns');
      }

      const result: ValidationResult = {
        isValid: errors.length === 0,
        errors,
        warnings,
        suggestions
      };

      logger.info('Data consistency check completed', {
        isValid: result.isValid,
        errorCount: errors.length,
        warningCount: warnings.length
      });

      return { success: true, data: result };

    } catch (error) {
      logger.error('Failed to check data consistency', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Private helper methods
   */

  private async performSchemaValidation(): Promise<SchemaValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];
    const missingTables: string[] = [];
    const missingColumns: string[] = [];
    const incompatibleTypes: string[] = [];
    const indexIssues: string[] = [];

    // Check required tables exist
    const requiredTables = ['entities', 'observations', 'entity_relations', 'contact_entities', 'company_entities'];
    
    for (const table of requiredTables) {
      const exists = await this.tableExists(table);
      if (!exists) {
        missingTables.push(table);
        errors.push(`Required table '${table}' is missing`);
      } else {
        // Check table structure
        const structureValidation = await this.validateTableStructure(table);
        missingColumns.push(...structureValidation.missingColumns);
        incompatibleTypes.push(...structureValidation.incompatibleTypes);
      }
    }

    // Check indexes
    const indexValidation = await this.validateIndexes();
    indexIssues.push(...indexValidation.issues);
    if (indexValidation.issues.length > 0) {
      warnings.push('Some recommended indexes are missing');
      suggestions.push('Consider adding missing indexes for better performance');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions,
      missingTables,
      missingColumns,
      incompatibleTypes,
      indexIssues
    };
  }

  private validateProperties(properties: Record<string, any>): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];

    // Check for null values
    for (const [key, value] of Object.entries(properties)) {
      if (value === null || value === undefined) {
        warnings.push(`Property '${key}' has null/undefined value`);
      }

      // Check for very long string values
      if (typeof value === 'string' && value.length > 1000) {
        warnings.push(`Property '${key}' has very long string value`);
        suggestions.push(`Consider shortening or restructuring property '${key}'`);
      }

      // Check for deeply nested objects
      if (typeof value === 'object' && this.getObjectDepth(value) > 5) {
        warnings.push(`Property '${key}' has deeply nested structure`);
        suggestions.push(`Consider flattening property '${key}' for better performance`);
      }
    }

    return { isValid: errors.length === 0, errors, warnings, suggestions };
  }

  private validateMetadata(metadata: Record<string, any>): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check for required metadata fields
    if (!metadata.created_at) {
      errors.push('Metadata missing created_at timestamp');
    } else if (!this.isValidTimestamp(metadata.created_at)) {
      errors.push('Metadata created_at is not a valid timestamp');
    }

    if (!metadata.updated_at) {
      warnings.push('Metadata missing updated_at timestamp');
    } else if (!this.isValidTimestamp(metadata.updated_at)) {
      errors.push('Metadata updated_at is not a valid timestamp');
    }

    // Check for confidence score in metadata
    if (metadata.confidence_score !== undefined) {
      if (typeof metadata.confidence_score !== 'number' || 
          metadata.confidence_score < 0 || 
          metadata.confidence_score > 1) {
        errors.push('Metadata confidence_score must be a number between 0 and 1');
      }
    }

    return { isValid: errors.length === 0, errors, warnings, suggestions: [] };
  }

  private validateEntityType(entity: Entity): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];

    const validTypes = ['person', 'company', 'organization', 'event', 'document', 'concept'];
    
    if (!validTypes.includes(entity.type)) {
      warnings.push(`Unusual entity type: ${entity.type}`);
      suggestions.push('Consider using standard entity types for better integration');
    }

    // Type-specific validations
    switch (entity.type) {
      case 'person':
        if (entity.properties) {
          if (!entity.properties.firstName && !entity.properties.lastName) {
            warnings.push('Person entity should have firstName or lastName');
          }
        }
        break;
      
      case 'company':
      case 'organization':
        if (entity.properties && !entity.properties.industry && !entity.properties.domain) {
          suggestions.push('Company entities benefit from industry or domain information');
        }
        break;
    }

    return { isValid: errors.length === 0, errors, warnings, suggestions };
  }

  private validateObservationCategory(observation: Observation): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];

    const validCategories = [
      'personal', 'professional', 'contact_info', 'social', 'behavioral', 
      'demographic', 'preference', 'activity', 'relationship', 'system'
    ];

    if (!validCategories.includes(observation.category)) {
      warnings.push(`Unusual observation category: ${observation.category}`);
      suggestions.push('Consider using standard observation categories');
    }

    // Category-specific validations
    switch (observation.category) {
      case 'contact_info':
        if (observation.type === 'email' && typeof observation.value === 'string') {
          if (!this.isValidEmail(observation.value)) {
            errors.push('Invalid email format in contact_info observation');
          }
        }
        break;

      case 'professional':
        if (observation.type === 'salary' && typeof observation.value === 'number') {
          if (observation.value < 0) {
            errors.push('Salary cannot be negative');
          }
        }
        break;
    }

    return { isValid: errors.length === 0, errors, warnings, suggestions };
  }

  private validateRelationType(relation: EntityRelation): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const suggestions: string[] = [];

    const validTypes = [
      'knows', 'works_with', 'reports_to', 'manages', 'parent_of', 'child_of',
      'collaborates_with', 'competes_with', 'supplies_to', 'customer_of',
      'located_in', 'part_of', 'similar_to', 'related_to'
    ];

    if (!validTypes.includes(relation.type)) {
      warnings.push(`Unusual relation type: ${relation.type}`);
      suggestions.push('Consider using standard relation types for better queries');
    }

    // Check for potentially problematic relation types
    const hierarchicalTypes = ['parent_of', 'child_of', 'reports_to', 'manages'];
    if (hierarchicalTypes.includes(relation.type) && relation.strength < 0.5) {
      warnings.push('Hierarchical relationships should typically have higher strength');
    }

    return { isValid: errors.length === 0, errors, warnings, suggestions };
  }

  private async tableExists(tableName: string): Promise<boolean> {
    try {
      const query = `
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name=?
      `;
      const row = await this.db.prepare(query).get(tableName);
      return !!row;
    } catch {
      return false;
    }
  }

  private async validateTableStructure(tableName: string): Promise<{ missingColumns: string[]; incompatibleTypes: string[] }> {
    const missingColumns: string[] = [];
    const incompatibleTypes: string[] = [];

    try {
      const query = `PRAGMA table_info(${tableName})`;
      const columns = await this.db.prepare(query).all();
      const columnNames = columns.map((col: any) => col.name);

      // Define required columns for each table
      const requiredColumns: Record<string, string[]> = {
        entities: ['id', 'type', 'name', 'properties', 'metadata'],
        observations: ['id', 'entity_id', 'category', 'type', 'value', 'confidence', 'source', 'metadata'],
        entity_relations: ['id', 'source_entity_id', 'target_entity_id', 'type', 'strength', 'properties', 'metadata'],
        contact_entities: ['id', 'contact_id', 'entity_id', 'is_primary', 'created_at'],
        company_entities: ['id', 'company_id', 'entity_id', 'is_primary', 'created_at']
      };

      if (requiredColumns[tableName]) {
        for (const requiredCol of requiredColumns[tableName]) {
          if (!columnNames.includes(requiredCol)) {
            missingColumns.push(`${tableName}.${requiredCol}`);
          }
        }
      }

    } catch (error) {
      logger.warn('Failed to validate table structure', { error, tableName });
    }

    return { missingColumns, incompatibleTypes };
  }

  private async validateIndexes(): Promise<{ issues: string[] }> {
    const issues: string[] = [];

    const recommendedIndexes = [
      { table: 'entities', columns: ['type'] },
      { table: 'observations', columns: ['entity_id'] },
      { table: 'observations', columns: ['category', 'type'] },
      { table: 'entity_relations', columns: ['source_entity_id'] },
      { table: 'entity_relations', columns: ['target_entity_id'] },
      { table: 'contact_entities', columns: ['contact_id'] },
      { table: 'contact_entities', columns: ['entity_id'] }
    ];

    for (const index of recommendedIndexes) {
      const exists = await this.indexExists(index.table, index.columns);
      if (!exists) {
        issues.push(`Missing index on ${index.table}(${index.columns.join(', ')})`);
      }
    }

    return { issues };
  }

  private async indexExists(tableName: string, columns: string[]): Promise<boolean> {
    try {
      const query = `PRAGMA index_list(${tableName})`;
      const indexes = await this.db.prepare(query).all();
      
      // This is a simplified check - in practice you'd need to check index columns
      return indexes.length > 0;
    } catch {
      return false;
    }
  }

  private async countOrphanedObservations(): Promise<number> {
    try {
      const query = `
        SELECT COUNT(*) as count
        FROM observations o
        WHERE NOT EXISTS (
          SELECT 1 FROM entities e WHERE e.id = o.entity_id
        )
      `;
      const row = await this.db.prepare(query).get();
      return row.count || 0;
    } catch {
      return 0;
    }
  }

  private async countOrphanedRelations(): Promise<number> {
    try {
      const query = `
        SELECT COUNT(*) as count
        FROM entity_relations r
        WHERE NOT EXISTS (
          SELECT 1 FROM entities e WHERE e.id = r.source_entity_id
        ) OR NOT EXISTS (
          SELECT 1 FROM entities e WHERE e.id = r.target_entity_id
        )
      `;
      const row = await this.db.prepare(query).get();
      return row.count || 0;
    } catch {
      return 0;
    }
  }

  private async countEntitiesWithoutObservations(): Promise<number> {
    try {
      const query = `
        SELECT COUNT(*) as count
        FROM entities e
        WHERE NOT EXISTS (
          SELECT 1 FROM observations o WHERE o.entity_id = e.id
        )
      `;
      const row = await this.db.prepare(query).get();
      return row.count || 0;
    } catch {
      return 0;
    }
  }

  private async countPotentialDuplicateEntities(): Promise<number> {
    try {
      const query = `
        SELECT COUNT(*) as count
        FROM (
          SELECT name, type, COUNT(*) as cnt
          FROM entities
          GROUP BY LOWER(name), type
          HAVING cnt > 1
        )
      `;
      const row = await this.db.prepare(query).get();
      return row.count || 0;
    } catch {
      return 0;
    }
  }

  private async findCircularRelations(): Promise<string[]> {
    try {
      // Simplified circular relation detection
      const query = `
        SELECT DISTINCT r1.id
        FROM entity_relations r1
        JOIN entity_relations r2 ON r1.source_entity_id = r2.target_entity_id 
                                 AND r1.target_entity_id = r2.source_entity_id
        WHERE r1.type IN ('parent_of', 'child_of', 'reports_to', 'manages')
          AND r2.type IN ('parent_of', 'child_of', 'reports_to', 'manages')
      `;
      const rows = await this.db.prepare(query).all();
      return rows.map(row => row.id);
    } catch {
      return [];
    }
  }

  private getObjectDepth(obj: any, depth = 0): number {
    if (typeof obj !== 'object' || obj === null) {
      return depth;
    }

    let maxDepth = depth;
    for (const value of Object.values(obj)) {
      const valueDepth = this.getObjectDepth(value, depth + 1);
      maxDepth = Math.max(maxDepth, valueDepth);
    }

    return maxDepth;
  }

  private isValidTimestamp(timestamp: any): boolean {
    if (typeof timestamp !== 'string') return false;
    const date = new Date(timestamp);
    return !isNaN(date.getTime());
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
}