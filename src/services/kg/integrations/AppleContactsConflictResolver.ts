/**
 * Apple Contacts Conflict Resolver
 *
 * Handles conflict detection and resolution for bidirectional sync.
 * Detects when both local and remote contacts have been modified,
 * and applies resolution strategies (manual, keep_local, keep_remote).
 */

import { logger } from '../../../utils/logger';
import type { Entity, EntityService } from '../EntityService';
import type { SyncState } from '../../../types/sync';
import type { AppleSyncStateRepository } from '../../../repositories/AppleSyncStateRepository';

export interface AppleContact {
  identifier: string;
  givenName?: string;
  familyName?: string;
  middleName?: string;
  organizationName?: string;
  jobTitle?: string;
  departmentName?: string;
  emailAddresses?: Array<{
    label: string;
    value: string;
  }>;
  phoneNumbers?: Array<{
    label: string;
    value: string;
  }>;
  postalAddresses?: Array<{
    label: string;
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  }>;
  urlAddresses?: Array<{
    label: string;
    value: string;
  }>;
  birthday?: Date;
  note?: string;
  imageData?: Buffer;
  creationDate?: Date;
  modificationDate?: Date;
}

export interface ConflictData {
  detected_at: string;
  local_value: {
    first_name?: string;
    last_name?: string;
    company?: string;
    title?: string;
    updated_at?: Date;
  } | null;
  remote_value: {
    first_name?: string;
    last_name?: string;
    company?: string;
    title?: string;
    updated_at?: Date;
  };
  fields_in_conflict: string[];
}

export class AppleContactsConflictResolver {
  constructor(
    private entityService: EntityService,
    private syncStateRepo: AppleSyncStateRepository
  ) {}

  /**
   * Detect conflict between Apple contact and local contact
   * Returns true if both have been modified since last sync
   */
  async detectConflict(
    appleContact: AppleContact,
    syncState: SyncState
  ): Promise<boolean> {
    try {
      if (!syncState.contact_id) {
        return false;
      }

      // Get local contact
      const localResult = await this.entityService.getEntity(syncState.contact_id);
      if (!localResult.success || !localResult.data) {
        return false;
      }

      const localContact = localResult.data;

      // Check if local contact was modified after last sync
      const lastSyncTime = new Date(syncState.last_synced).getTime();
      const localModTime = localContact.updated_at
        ? new Date(localContact.updated_at).getTime()
        : new Date(localContact.created_at).getTime();

      const localModified = localModTime > lastSyncTime;

      // Check if Apple contact was modified after last sync
      const appleModTime = appleContact.modificationDate
        ? new Date(appleContact.modificationDate).getTime()
        : 0;

      const appleModified = appleModTime > lastSyncTime;

      // Conflict exists if BOTH were modified
      const hasConflict = localModified && appleModified;

      if (hasConflict) {
        logger.info('Conflict detected', {
          contactId: syncState.contact_id,
          appleId: appleContact.identifier,
          lastSync: syncState.last_synced,
          localModTime: new Date(localModTime),
          appleModTime: new Date(appleModTime)
        });
      }

      return hasConflict;
    } catch (error) {
      logger.error('Error detecting conflict:', error as Error);
      return false;
    }
  }

  /**
   * Mark sync state as conflict with detailed conflict data
   */
  async markAsConflict(
    syncState: SyncState,
    appleContact: AppleContact
  ): Promise<void> {
    try {
      // Get local contact data
      const localResult = await this.entityService.getEntity(syncState.contact_id!);
      const localContact = localResult.data;

      // Build conflict data
      const conflictData: ConflictData = {
        detected_at: new Date().toISOString(),
        local_value: localContact
          ? {
              first_name: localContact.properties.first_name,
              last_name: localContact.properties.last_name,
              company: localContact.properties.company,
              title: localContact.properties.title,
              updated_at: localContact.updated_at
            }
          : null,
        remote_value: {
          first_name: appleContact.givenName,
          last_name: appleContact.familyName,
          company: appleContact.organizationName,
          title: appleContact.jobTitle,
          updated_at: appleContact.modificationDate
        },
        fields_in_conflict: this.getConflictingFields(localContact, appleContact)
      };

      // Update sync state
      await this.syncStateRepo.updateStatus(syncState.id, 'conflict', {
        conflict_data: conflictData
      });

      logger.info('Marked sync state as conflict', {
        syncStateId: syncState.id,
        contactId: syncState.contact_id,
        fieldsInConflict: conflictData.fields_in_conflict
      });
    } catch (error) {
      logger.error('Error marking as conflict:', error as Error);
      throw error;
    }
  }

  /**
   * Get list of fields that are different between local and Apple contact
   */
  getConflictingFields(
    localContact: Entity | undefined,
    appleContact: AppleContact
  ): string[] {
    if (!localContact) {
      return [];
    }

    const conflicts: string[] = [];
    const props = localContact.properties;

    if (props.first_name !== appleContact.givenName) {
      conflicts.push('first_name');
    }
    if (props.last_name !== appleContact.familyName) {
      conflicts.push('last_name');
    }
    if (props.company !== appleContact.organizationName) {
      conflicts.push('company');
    }
    if (props.title !== appleContact.jobTitle) {
      conflicts.push('title');
    }

    return conflicts;
  }

  /**
   * Resolve conflict based on strategy
   * Returns true if conflict was auto-resolved, false if manual resolution needed
   */
  async resolveConflict(
    syncState: SyncState,
    appleContact: AppleContact,
    strategy: 'manual' | 'keep_local' | 'keep_remote'
  ): Promise<boolean> {
    switch (strategy) {
      case 'manual':
        // Mark for manual resolution, return false
        await this.markAsConflict(syncState, appleContact);
        return false;

      case 'keep_local':
        // Keep local version, don't update
        logger.debug(`Keeping local version for contact ${appleContact.identifier}`);
        return true;

      case 'keep_remote':
        // Keep remote (Apple) version, allow update to proceed
        logger.debug(`Keeping remote version for contact ${appleContact.identifier}`);
        return true;

      default:
        // Unknown strategy, default to manual
        await this.markAsConflict(syncState, appleContact);
        return false;
    }
  }
}
