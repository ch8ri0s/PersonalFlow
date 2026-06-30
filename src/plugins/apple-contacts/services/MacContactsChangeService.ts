// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Mac Contacts Change Service
 * Orchestrates change detection, review, and application for Apple Contacts sync.
 * Delegates detection to MacContactsChangeDetector, persistence to ChangeQueueRepository,
 * and entity updates to EntityService/RelationshipService.
 *
 * @module MacContactsChangeService
 */

import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { DetectedChange, ContactSnapshot } from '../../../types/sync';
import type { ChangeQueueRepository } from '../repositories/ChangeQueueRepository';
import type { AppleSyncStateRepository } from '../repositories/AppleSyncStateRepository';
import type { MacContactsChangeDetector } from './MacContactsChangeDetector';

export interface ChangeServiceDependencies {
  changeDetector: MacContactsChangeDetector;
  changeQueueRepo: ChangeQueueRepository;
  syncStateRepo: AppleSyncStateRepository;
  entityService: {
    getById: (id: string) => Promise<any>;
    updateEntity: (id: string, updates: Record<string, any>) => Promise<any>;
    createEntity: (type: string, data: Record<string, any>) => Promise<any>;
    findByName: (type: string, name: string) => Promise<any>;
    deleteEntity: (id: string, userId?: string) => Promise<any>;
  };
  relationshipService: {
    getRelations: (
      entityId: string,
      filter?: Record<string, any>
    ) => Promise<any[]>;
    updateRelation: (id: string, updates: Record<string, any>) => Promise<any>;
    /**
     * Atomically end a relation: sets `valid_to = asOfDate` and `is_current = 0`
     * in one SQL statement. Required because `updateRelation` silently drops
     * `is_current` and folds non-typed fields into the `properties` JSON.
     */
    endRelation: (
      id: string,
      asOfDate: string,
      userId?: string
    ) => Promise<any>;
    createRelation: (options: {
      from: string;
      to: string;
      type: string;
      properties?: Record<string, any>;
    }) => Promise<any>;
  };
  auditLogService?: {
    logEvent: (
      eventType: string,
      description: string,
      metadata?: Record<string, any>
    ) => Promise<any>;
  };
}

export class MacContactsChangeService {
  private deps: ChangeServiceDependencies;

  constructor(deps: ChangeServiceDependencies) {
    this.deps = deps;
  }

  /**
   * Trigger change detection and return results
   */
  async detectChanges(): Promise<
    ServiceResult<{ total: number; changes: DetectedChange[] }>
  > {
    try {
      const result = await this.deps.changeDetector.detectChanges();
      return { success: true, data: result };
    } catch (error) {
      logger.error('Change detection failed:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Change detection failed',
      };
    }
  }

  /**
   * Get all pending detected changes
   */
  async getDetectedChanges(): Promise<ServiceResult<DetectedChange[]>> {
    try {
      const changes = await this.deps.changeQueueRepo.findPending();
      return { success: true, data: changes };
    } catch (error) {
      logger.error('Failed to get detected changes:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get changes',
      };
    }
  }

  /**
   * Accept and apply a single change
   */
  async acceptChange(changeId: string): Promise<ServiceResult<void>> {
    try {
      const change = await this.deps.changeQueueRepo.findById(changeId);
      if (!change || change.status !== 'pending') {
        return {
          success: false,
          error: 'Change not found or already resolved',
        };
      }

      if (change.change_type === 'field_update') {
        await this.applyFieldChange(change);
      } else if (change.change_type === 'company_change') {
        await this.applyCompanyChange(change);
      } else if (change.change_type === 'new_fields') {
        await this.applyFieldChange(change);
      } else if (change.change_type === 'deleted') {
        // Canonical soft-delete via EntityService — sets is_current=0 + deleted_at.
        // Previously called updateEntity({ is_current: 0, valid_to }) which was a
        // silent no-op: those fields are not in EntityRepository.update()'s
        // allowlist and got folded into the entity's properties JSON instead.
        await this.deps.entityService.deleteEntity(change.contact_id);
      }

      await this.deps.changeQueueRepo.updateStatus(changeId, 'applied');

      // Update snapshot in sync state
      await this.updateSnapshotAfterChange(change);

      // Audit trail
      if (this.deps.auditLogService) {
        await this.deps.auditLogService.logEvent(
          'sync',
          `Applied ${change.change_type} from Mac Contacts for ${change.contact_name}`,
          {
            integration: 'apple_contacts',
            processed_locally: true,
            metadata_json: JSON.stringify({
              change_id: change.id,
              change_type: change.change_type,
              fields_changed: change.field_diffs.map((d) => d.field_name),
            }),
          }
        );
      }

      return { success: true, data: undefined };
    } catch (error) {
      logger.error('Failed to accept change:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        changeId,
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to accept change',
      };
    }
  }

  /**
   * Ignore a detected change
   */
  async ignoreChange(changeId: string): Promise<ServiceResult<void>> {
    try {
      await this.deps.changeQueueRepo.updateStatus(changeId, 'ignored');
      return { success: true, data: undefined };
    } catch (error) {
      logger.error('Failed to ignore change:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        changeId,
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to ignore change',
      };
    }
  }

  /**
   * Accept all pending changes for a contact
   */
  async acceptAllChanges(contactId: string): Promise<ServiceResult<void>> {
    try {
      const changes =
        await this.deps.changeQueueRepo.findByContactId(contactId);
      const pending = changes.filter((c) => c.status === 'pending');

      for (const change of pending) {
        await this.acceptChange(change.id);
      }

      return { success: true, data: undefined };
    } catch (error) {
      logger.error('Failed to accept all changes:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        contactId,
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to accept all changes',
      };
    }
  }

  /**
   * Get change queue statistics
   */
  async getChangeStats(): Promise<
    ServiceResult<{
      pending: number;
      accepted: number;
      ignored: number;
      applied: number;
    }>
  > {
    try {
      const stats = await this.deps.changeQueueRepo.getStats();
      return { success: true, data: stats };
    } catch (error) {
      logger.error('Failed to get change stats:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get stats',
      };
    }
  }

  /**
   * Apply simple field changes (name, job_title, email, phone)
   */
  private async applyFieldChange(change: DetectedChange): Promise<void> {
    const updates: Record<string, any> = {};

    for (const diff of change.field_diffs) {
      if (
        diff.field_name === 'given_name' ||
        diff.field_name === 'family_name' ||
        diff.field_name === 'job_title'
      ) {
        updates[diff.field_name] = diff.new_value;
      }
      // Email/phone changes are handled via entity relationships (future enhancement)
    }

    if (Object.keys(updates).length > 0) {
      // Build name if name fields changed — fetch current entity for unchanged parts
      if (updates.given_name || updates.family_name) {
        const currentEntity = await this.deps.entityService.getById(
          change.contact_id
        );
        const currentProps = currentEntity?.data?.properties || {};
        const givenName = updates.given_name ?? currentProps.first_name ?? '';
        const familyName = updates.family_name ?? currentProps.last_name ?? '';
        updates.name = `${givenName} ${familyName}`.trim();
      }

      await this.deps.entityService.updateEntity(change.contact_id, updates);
    }
  }

  /**
   * Apply company change: end old works_at, find-or-create company, create new works_at
   */
  private async applyCompanyChange(change: DetectedChange): Promise<void> {
    const orgDiff = change.field_diffs.find(
      (d) => d.field_name === 'organization_name'
    );
    if (!orgDiff) return;

    const newCompanyName = orgDiff.new_value as string;
    const jobTitleDiff = change.field_diffs.find(
      (d) => d.field_name === 'job_title'
    );
    const newJobTitle = jobTitleDiff
      ? (jobTitleDiff.new_value as string)
      : undefined;

    // 1. End old works_at relationships.
    // RelationshipQueryService honors `is_current: true` (RelationRepository
    // .queryRelations passes the flag through filterCurrentRows), so this
    // returns active works_at edges only — historical/already-ended rows
    // remain untouched.
    const oldRelations = await this.deps.relationshipService.getRelations(
      change.contact_id,
      { relation_type: 'works_at', is_current: true }
    );
    const today = new Date().toISOString().split('T')[0];

    for (const rel of oldRelations) {
      // endRelation is the canonical "close as of date" primitive: writes
      // valid_to + is_current=0 atomically. Previously called updateRelation
      // which silently dropped is_current and folded end_date into properties JSON.
      await this.deps.relationshipService.endRelation(rel.id, today);
    }

    // 2. Find or create new company
    if (newCompanyName) {
      let company = await this.deps.entityService.findByName(
        'Company',
        newCompanyName
      );
      if (!company) {
        company = await this.deps.entityService.createEntity('Company', {
          name: newCompanyName,
        });
      }

      // 3. Create new works_at relationship
      const relationData: Record<string, any> = {
        is_current: true,
        start_date: today,
      };
      if (newJobTitle) {
        relationData.job_title = newJobTitle;
      }

      await this.deps.relationshipService.createRelation({
        from: change.contact_id,
        to: company.id,
        type: 'works_at',
        properties: relationData,
      });
    }

    // Also apply any non-company field changes
    const nonCompanyDiffs = change.field_diffs.filter(
      (d) => !d.is_company_change
    );
    if (nonCompanyDiffs.length > 0) {
      const fieldChange: DetectedChange = {
        ...change,
        field_diffs: nonCompanyDiffs,
      };
      await this.applyFieldChange(fieldChange);
    }
  }

  /**
   * Update the field snapshot in sync state metadata after applying changes
   */
  private async updateSnapshotAfterChange(
    change: DetectedChange
  ): Promise<void> {
    try {
      const syncState = await this.deps.syncStateRepo.findById(
        change.sync_state_id
      );
      if (!syncState) return;

      const metadata = (syncState.metadata as any) || {};
      const oldSnapshot = (metadata.field_snapshot || {}) as ContactSnapshot;

      // Apply diffs to snapshot
      const newSnapshot = { ...oldSnapshot };
      for (const diff of change.field_diffs) {
        if (diff.field_name in newSnapshot) {
          (newSnapshot as any)[diff.field_name] = diff.new_value;
        }
      }

      await this.deps.syncStateRepo.updateStatus(syncState.id, 'synced', {
        ...metadata,
        field_snapshot: newSnapshot,
      });
    } catch (error) {
      logger.warn('Failed to update snapshot after change:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        changeId: change.id,
      });
    }
  }
}
