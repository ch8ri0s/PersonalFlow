/**
 * SuggestionApprovalService
 *
 * Service for handling approval/dismissal of AI suggestions.
 * Implements human-in-the-loop pattern for AI actions.
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult, DatabaseService } from '../../../types/services';
import type { Entity } from '../EntityService.types';
import {
  AISuggestionRepository,
  type AISuggestion,
  type CreateSuggestionInput,
  type SuggestionQueryOptions,
  type SuggestionType,
} from '../../../repositories/AISuggestionRepository';
import { safeExecute } from '../../../utils/modernErrorHandling';

/**
 * Dependencies for SuggestionApprovalService
 */
interface ServiceDependencies {
  entityService: {
    createEntity(
      type: string,
      properties: Record<string, unknown>
    ): Promise<ServiceResult<Entity>>;
  };
}

/**
 * Result of approving a suggestion
 */
export interface ApprovalResult {
  suggestion: AISuggestion;
  entity?: Entity;
}

/**
 * Bulk operation result
 */
export interface BulkOperationResult {
  processed: number;
  succeeded: number;
  failed: number;
  errors: Array<{ id: string; error: string }>;
}

/**
 * Suggestion counts by status
 */
export interface SuggestionCounts {
  pending: number;
  approved: number;
  dismissed: number;
  deferred: number;
  total: number;
}

export class SuggestionApprovalService extends BaseService {
  private readonly suggestionRepo: AISuggestionRepository;
  private readonly entityService: ServiceDependencies['entityService'];

  constructor(db: DatabaseService, dependencies: ServiceDependencies) {
    super('SuggestionApprovalService', db);
    this.suggestionRepo = new AISuggestionRepository(db);
    this.entityService = dependencies.entityService;
  }

  protected async initializeService(): Promise<void> {
    // Repository is ready after construction
  }

  /**
   * Create a new suggestion (stage AI extraction result)
   */
  async createSuggestion(
    input: CreateSuggestionInput
  ): Promise<ServiceResult<AISuggestion>> {
    return safeExecute(
      async () => {
        const row = await this.suggestionRepo.create(input);
        return this.suggestionRepo['toEntity'](row);
      },
      {
        service: this.serviceName,
        operation: 'createSuggestion',
      }
    );
  }

  /**
   * Create multiple suggestions (batch)
   */
  async createSuggestions(
    inputs: CreateSuggestionInput[]
  ): Promise<ServiceResult<AISuggestion[]>> {
    return safeExecute(
      async () => {
        const rows = await this.suggestionRepo.createMany(inputs);
        return rows.map((row) => this.suggestionRepo['toEntity'](row));
      },
      {
        service: this.serviceName,
        operation: 'createSuggestions',
      }
    );
  }

  /**
   * Get a suggestion by ID
   */
  async getSuggestion(id: string): Promise<ServiceResult<AISuggestion | null>> {
    return safeExecute(
      async () => {
        return this.suggestionRepo.findByIdAsEntity(id);
      },
      {
        service: this.serviceName,
        operation: 'getSuggestion',
      }
    );
  }

  /**
   * Get pending suggestions
   */
  async getPendingSuggestions(
    limit = 50
  ): Promise<ServiceResult<AISuggestion[]>> {
    return safeExecute(
      async () => {
        return this.suggestionRepo.findPending(limit);
      },
      {
        service: this.serviceName,
        operation: 'getPendingSuggestions',
      }
    );
  }

  /**
   * Query suggestions with filters
   */
  async querySuggestions(
    options: SuggestionQueryOptions
  ): Promise<ServiceResult<AISuggestion[]>> {
    return safeExecute(
      async () => {
        return this.suggestionRepo.findWithOptions(options);
      },
      {
        service: this.serviceName,
        operation: 'querySuggestions',
      }
    );
  }

  /**
   * Approve a suggestion and create the entity
   */
  async approveSuggestion(
    suggestionId: string,
    userId: string
  ): Promise<ServiceResult<ApprovalResult>> {
    return safeExecute(
      async () => {
        // Get the suggestion
        const suggestion =
          await this.suggestionRepo.findByIdAsEntity(suggestionId);
        if (!suggestion) {
          throw new Error(`Suggestion not found: ${suggestionId}`);
        }

        if (
          suggestion.status !== 'pending' &&
          suggestion.status !== 'deferred'
        ) {
          throw new Error(`Suggestion already processed: ${suggestion.status}`);
        }

        // Map suggestion type to entity type
        const entityType = this.mapSuggestionTypeToEntityType(
          suggestion.suggestionType
        );

        // Create the entity from the payload
        const entityResult = await this.entityService.createEntity(
          entityType,
          suggestion.payload
        );

        if (!entityResult.success || !entityResult.data) {
          throw new Error(
            `Failed to create entity: ${entityResult.error || 'Unknown error'}`
          );
        }

        // Update suggestion status to approved
        const approvedSuggestion = await this.suggestionRepo.approve(
          suggestionId,
          userId
        );

        if (!approvedSuggestion) {
          throw new Error('Failed to update suggestion status');
        }

        // Record entity creation in audit
        await this.suggestionRepo.createAuditEntry(
          suggestionId,
          'entity_created',
          userId,
          entityResult.data.id
        );

        return {
          suggestion: approvedSuggestion,
          entity: entityResult.data,
        };
      },
      {
        service: this.serviceName,
        operation: 'approveSuggestion',
      }
    );
  }

  /**
   * Dismiss a suggestion without creating an entity
   */
  async dismissSuggestion(
    suggestionId: string,
    userId: string
  ): Promise<ServiceResult<AISuggestion>> {
    return safeExecute(
      async () => {
        const suggestion = await this.suggestionRepo.dismiss(
          suggestionId,
          userId
        );
        if (!suggestion) {
          throw new Error(
            `Suggestion not found or already processed: ${suggestionId}`
          );
        }
        return suggestion;
      },
      {
        service: this.serviceName,
        operation: 'dismissSuggestion',
      }
    );
  }

  /**
   * Defer a suggestion for later review
   */
  async deferSuggestion(
    suggestionId: string,
    userId: string
  ): Promise<ServiceResult<AISuggestion>> {
    return safeExecute(
      async () => {
        const suggestion = await this.suggestionRepo.defer(
          suggestionId,
          userId
        );
        if (!suggestion) {
          throw new Error(
            `Suggestion not found or already processed: ${suggestionId}`
          );
        }
        return suggestion;
      },
      {
        service: this.serviceName,
        operation: 'deferSuggestion',
      }
    );
  }

  /**
   * Bulk approve suggestions
   */
  async bulkApprove(
    suggestionIds: string[],
    userId: string
  ): Promise<ServiceResult<BulkOperationResult>> {
    return safeExecute(
      async () => {
        const result: BulkOperationResult = {
          processed: suggestionIds.length,
          succeeded: 0,
          failed: 0,
          errors: [],
        };

        for (const id of suggestionIds) {
          try {
            const approvalResult = await this.approveSuggestion(id, userId);
            if (approvalResult.success) {
              result.succeeded++;
            } else {
              result.failed++;
              result.errors.push({
                id,
                error: approvalResult.error || 'Unknown error',
              });
            }
          } catch (error) {
            result.failed++;
            result.errors.push({
              id,
              error: error instanceof Error ? error.message : 'Unknown error',
            });
          }
        }

        return result;
      },
      {
        service: this.serviceName,
        operation: 'bulkApprove',
      }
    );
  }

  /**
   * Bulk dismiss suggestions
   */
  async bulkDismiss(
    suggestionIds: string[],
    userId: string
  ): Promise<ServiceResult<BulkOperationResult>> {
    return safeExecute(
      async () => {
        const count = await this.suggestionRepo.bulkDismiss(
          suggestionIds,
          userId
        );

        return {
          processed: suggestionIds.length,
          succeeded: count,
          failed: suggestionIds.length - count,
          errors: [],
        };
      },
      {
        service: this.serviceName,
        operation: 'bulkDismiss',
      }
    );
  }

  /**
   * Get suggestion counts by status
   */
  async getSuggestionCounts(): Promise<ServiceResult<SuggestionCounts>> {
    return safeExecute(
      async () => {
        const counts = await this.suggestionRepo.getCountByStatus();
        return {
          ...counts,
          total:
            counts.pending +
            counts.approved +
            counts.dismissed +
            counts.deferred,
        };
      },
      {
        service: this.serviceName,
        operation: 'getSuggestionCounts',
      }
    );
  }

  /**
   * Get audit history for a suggestion
   */
  async getAuditHistory(suggestionId: string): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        return this.suggestionRepo.getAuditHistory(suggestionId);
      },
      {
        service: this.serviceName,
        operation: 'getAuditHistory',
      }
    );
  }

  /**
   * Map suggestion type to entity type
   */
  private mapSuggestionTypeToEntityType(
    suggestionType: SuggestionType
  ): string {
    const typeMap: Record<SuggestionType, string> = {
      contact: 'Contact',
      company: 'Company',
      relationship: 'Relation',
      email: 'Email',
      phone: 'Phone',
    };

    return typeMap[suggestionType] || 'Contact';
  }
}
