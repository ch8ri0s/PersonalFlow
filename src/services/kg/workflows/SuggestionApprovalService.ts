// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines -- Approval service requires comprehensive approval, blocklist, and company extraction logic */
/**
 * SuggestionApprovalService
 *
 * Service for handling approval/dismissal of AI suggestions.
 * Implements human-in-the-loop pattern for AI actions.
 */

import { randomUUID } from 'crypto';
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../EntityService.types';
import type { Relation } from '../RelationshipService.types';
import {
  AISuggestionRepository,
  type AISuggestion,
  type CreateSuggestionInput,
  type SuggestionQueryOptions,
  type SuggestionType,
} from '../../../repositories/AISuggestionRepository';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { logger } from '../../../utils/logger';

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
  relationshipService?: {
    createRelation(options: {
      from: string;
      to: string;
      type: string;
      properties?: Record<string, unknown>;
      confidence?: number;
      source?: string;
      userId?: string;
    }): Promise<ServiceResult<Relation>>;
  };
}

/**
 * Result of approving a suggestion
 */
export interface ApprovalResult {
  suggestion: AISuggestion;
  entity?: Entity;
  emailEntity?: Entity;
  emailRelation?: Relation;
  companyEntity?: Entity;
  relation?: Relation;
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
  private readonly relationshipService?: ServiceDependencies['relationshipService'];

  constructor(db: IDatabaseAccess, dependencies: ServiceDependencies) {
    super('SuggestionApprovalService', db as any);
    this.suggestionRepo = new AISuggestionRepository(db);
    this.entityService = dependencies.entityService;
    this.relationshipService = dependencies.relationshipService;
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

        // Wrap all mutations in a transaction to prevent partial data on failure
        await this.db?.beginTransaction();
        try {
          const result = await this.executeApproval(
            suggestion,
            suggestionId,
            userId
          );
          await this.db?.commitTransaction();
          return result;
        } catch (error) {
          await this.db?.rollbackTransaction();
          throw error;
        }
      },
      {
        service: this.serviceName,
        operation: 'approveSuggestion',
      }
    );
  }

  /**
   * Execute the approval workflow within a transaction boundary
   */
  private async executeApproval(
    suggestion: AISuggestion,
    suggestionId: string,
    userId: string
  ): Promise<ApprovalResult> {
    // Map suggestion type to entity type
    const entityType = this.mapSuggestionTypeToEntityType(
      suggestion.suggestionType
    );

    // Extract company info before creating the contact entity
    const companyInfo = this.extractCompanyInfo(suggestion.payload);

    // Remove company sub-object from contact payload before creating entity
    const entityPayload = { ...suggestion.payload };
    delete entityPayload.company;

    // Create the entity from the payload
    const entityResult = await this.entityService.createEntity(
      entityType,
      entityPayload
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

    const result: ApprovalResult = {
      suggestion: approvedSuggestion,
      entity: entityResult.data,
    };

    // Create Email entity + has_email relationship for contact suggestions
    if (suggestion.suggestionType === 'contact') {
      await this.createEmailRelationship(
        result,
        entityPayload,
        entityResult.data.id,
        userId,
        suggestionId
      );
    }

    // Create company and works_at relationship if applicable
    if (companyInfo && suggestion.suggestionType === 'contact') {
      await this.createCompanyRelationship(
        result,
        companyInfo,
        entityResult.data.id,
        userId,
        suggestionId
      );
    }

    return result;
  }

  /**
   * Dismiss a suggestion without creating an entity.
   * Adds the email to the blocklist to prevent re-suggesting.
   */
  async dismissSuggestion(
    suggestionId: string,
    userId: string
  ): Promise<ServiceResult<AISuggestion>> {
    return safeExecute(
      async () => {
        // Get suggestion details before dismissing to extract email
        const suggestionBefore =
          await this.suggestionRepo.findByIdAsEntity(suggestionId);

        const suggestion = await this.suggestionRepo.dismiss(
          suggestionId,
          userId
        );
        if (!suggestion) {
          throw new Error(
            `Suggestion not found or already processed: ${suggestionId}`
          );
        }

        // Add email to blocklist if available in the payload
        if (suggestionBefore) {
          const email = this.extractEmailFromPayload(
            suggestionBefore.payload,
            suggestionBefore.suggestionType
          );
          if (email) {
            await this.addToBlocklist(
              email,
              'user_dismissed',
              userId,
              suggestionId
            );
          }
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
        // Fetch emails before dismissing so we can blocklist them
        const emailsToBlock: string[] = [];
        for (const suggestionId of suggestionIds) {
          const suggestion =
            await this.suggestionRepo.findByIdAsEntity(suggestionId);
          if (suggestion) {
            const email = this.extractEmailFromPayload(
              suggestion.payload,
              suggestion.suggestionType
            );
            if (email) emailsToBlock.push(email);
          }
        }

        const count = await this.suggestionRepo.bulkDismiss(
          suggestionIds,
          userId
        );

        // Add all emails to blocklist after dismissal
        for (const email of emailsToBlock) {
          await this.addToBlocklist(email, 'user_dismissed', userId);
        }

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
   * Create Email entity + has_email relationship on contact approval
   */
  private async createEmailRelationship(
    result: ApprovalResult,
    payload: Record<string, unknown>,
    contactEntityId: string,
    userId: string,
    suggestionId: string
  ): Promise<void> {
    if (!this.relationshipService) return;

    const email = this.extractEmailFromPayload(payload, 'contact');
    if (!email) return;

    try {
      // Create the Email entity
      const emailResult = await this.entityService.createEntity('Email', {
        address: email,
        type: 'work',
        is_verified: false,
      });

      if (!emailResult.success || !emailResult.data) return;

      result.emailEntity = emailResult.data;

      // Create has_email relationship: Contact -> Email
      const relationResult = await this.relationshipService.createRelation({
        from: contactEntityId,
        to: emailResult.data.id,
        type: 'has_email',
        properties: { is_primary: true, type: 'work' },
        source: 'suggestion_approval',
        userId,
      });

      if (relationResult.success && relationResult.data) {
        result.emailRelation = relationResult.data;
      }
    } catch (error) {
      logger.warn('Failed to create email relationship during approval', {
        suggestionId,
        email,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Create company entity and works_at relationship on contact approval
   */
  private async createCompanyRelationship(
    result: ApprovalResult,
    companyInfo: NonNullable<ReturnType<typeof this.extractCompanyInfo>>,
    contactEntityId: string,
    userId: string,
    suggestionId: string
  ): Promise<void> {
    if (!this.relationshipService) return;

    try {
      let companyId = companyInfo.matched_company_id;

      // Create company entity if no existing match
      if (!companyId && companyInfo.company_name) {
        const companyResult = await this.entityService.createEntity('Company', {
          name: companyInfo.company_name,
          domain: companyInfo.domain,
        });

        if (companyResult.success && companyResult.data) {
          companyId = companyResult.data.id;
          result.companyEntity = companyResult.data;
        }
      }

      if (!companyId) return;

      // Create works_at relationship
      const relationResult = await this.relationshipService.createRelation({
        from: contactEntityId,
        to: companyId,
        type: 'works_at',
        properties: { is_current: true, source: 'suggestion_approval' },
        confidence: companyInfo.confidence,
        source: 'suggestion_approval',
        userId,
      });

      if (relationResult.success && relationResult.data) {
        result.relation = relationResult.data;
      }
    } catch (error) {
      logger.warn('Failed to create company relationship during approval', {
        suggestionId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Add an email to the dismissed email blocklist
   */
  async addToBlocklist(
    email: string,
    reason?: string,
    userId?: string,
    suggestionId?: string
  ): Promise<void> {
    if (!this.db) {
      logger.warn('Cannot add to blocklist: database not available');
      return;
    }

    const normalizedEmail = email.toLowerCase().trim();

    try {
      this.db.db
        .prepare(
          `INSERT OR IGNORE INTO dismissed_email_blocklist
         (id, email, reason, dismissed_by, suggestion_id)
         VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          randomUUID(),
          normalizedEmail,
          reason || 'user_dismissed',
          userId || 'system',
          suggestionId || null
        );
    } catch (error) {
      // Table may not exist yet if migration hasn't run
      logger.warn('Failed to add email to blocklist', {
        email: normalizedEmail,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Check if an email is in the dismissed blocklist
   */
  async isEmailBlocked(email: string): Promise<boolean> {
    if (!this.db) return false;

    const normalizedEmail = email.toLowerCase().trim();

    try {
      const row = this.db.db
        .prepare(
          'SELECT 1 FROM dismissed_email_blocklist WHERE email = ? LIMIT 1'
        )
        .get(normalizedEmail);
      return !!row;
    } catch (err) {
      logger.warn('Failed to check email blocklist', {
        email: normalizedEmail,
        error: err,
      });
      return false;
    }
  }

  /**
   * Get blocked emails with optional pagination
   */
  async getBlockedEmails(options?: {
    limit?: number;
    offset?: number;
  }): Promise<string[]> {
    if (!this.db) return [];

    try {
      const limit = options?.limit ?? 1000;
      const offset = options?.offset ?? 0;
      const rows = this.db.db
        .prepare(
          'SELECT email FROM dismissed_email_blocklist ORDER BY dismissed_at DESC LIMIT ? OFFSET ?'
        )
        .all(limit, offset) as Array<{ email: string }>;
      return rows.map((r) => r.email);
    } catch (err) {
      logger.warn('Failed to get blocked emails', { error: err });
      return [];
    }
  }

  /**
   * Remove an email from the blocklist (for recovery)
   */
  async removeFromBlocklist(email: string): Promise<boolean> {
    if (!this.db) return false;

    const normalizedEmail = email.toLowerCase().trim();

    try {
      const result = this.db.db
        .prepare('DELETE FROM dismissed_email_blocklist WHERE email = ?')
        .run(normalizedEmail);
      return result.changes > 0;
    } catch (err) {
      logger.warn('Failed to remove email from blocklist', {
        email: normalizedEmail,
        error: err,
      });
      return false;
    }
  }

  /**
   * Extract company info from suggestion payload
   */
  private extractCompanyInfo(payload: Record<string, unknown>): {
    company_name?: string;
    domain?: string;
    confidence: number;
    matched_company_id?: string;
  } | null {
    const company = payload.company as Record<string, unknown> | undefined;
    if (!company) return null;

    const company_name =
      (company.company_name as string) ||
      (company.companyName as string) ||
      (company.name as string);

    if (!company_name) return null;

    return {
      company_name,
      domain: (company.domain as string) || undefined,
      confidence: (company.confidence as number) ?? 0.5,
      matched_company_id:
        (company.matched_company_id as string) ||
        (company.matchedCompanyId as string) ||
        undefined,
    };
  }

  /**
   * Extract email address from suggestion payload
   */
  private extractEmailFromPayload(
    payload: Record<string, unknown>,
    suggestionType: SuggestionType
  ): string | null {
    if (suggestionType === 'email') {
      return (payload.address as string) || null;
    }
    if (suggestionType === 'contact') {
      return (
        (payload.email as string) ||
        (payload.primary_email as string) ||
        (payload.primaryEmail as string) ||
        null
      );
    }
    return null;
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
