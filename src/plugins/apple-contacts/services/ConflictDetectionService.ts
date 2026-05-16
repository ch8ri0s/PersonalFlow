// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Conflict Detection Service
 *
 * Detects and resolves conflicts between PersonalFLOW and Apple Contacts.
 * Uses field-level comparison against last_synced baseline.
 *
 * @module ConflictDetectionService
 */

import { logger } from '../../../utils/logger';
import type { EntityService } from '../../../services/kg/EntityService.types';
import type { AppleSyncStateRepository } from '../repositories/AppleSyncStateRepository';
import type { MacContactRecord } from '../native/MacContactsBridge';
import { MacContactsBridge } from '../native/MacContactsBridge';

/**
 * A single field conflict between local and Apple values
 */
export interface FieldConflict {
  field_name: string;
  local_value: any;
  apple_value: any;
  local_modified_at: string;
  apple_modified_at: string;
}

/**
 * A non-conflicting field change
 */
export interface FieldChange {
  field_name: string;
  value: any;
  source: 'local' | 'apple';
}

/**
 * Result of classifying changes between two systems
 */
export interface ClassifiedChanges {
  conflicts: FieldConflict[];
  auto_apply_from_apple: FieldChange[];
  auto_apply_to_apple: FieldChange[];
}

/** KG snake_case field → MacContactRecord field mapping */
const FIELD_MAP: Record<string, string> = {
  first_name: 'first_name',
  last_name: 'last_name',
  company: 'organization',
  job_title: 'job_title',
};

type ResolutionStrategy = 'prefer_local' | 'prefer_apple' | 'newest' | 'manual';

interface ResolutionInput {
  resolution_strategy: ResolutionStrategy;
  manual_value?: any;
  field_name?: string;
}

interface ResolutionResult {
  success: boolean;
  applied_value: any;
  error?: string;
}

/** Loaded contact pair for comparison */
interface ContactPair {
  syncState: any;
  props: Record<string, any>;
  appleContact: Record<string, any>;
  localModifiedAt: string;
  appleModifiedAt: string;
}

/**
 * Conflict Detection Service
 */
export class ConflictDetectionService {
  private bridge: MacContactsBridge;

  constructor(
    private entityService: EntityService,
    private syncStateRepo: AppleSyncStateRepository,
    bridge?: MacContactsBridge
  ) {
    this.bridge = bridge || MacContactsBridge.getInstance();
  }

  /**
   * Detect conflicts for a specific contact
   */
  async detectConflicts(contactId: string): Promise<FieldConflict[]> {
    const classified = await this.classifyChanges(contactId);
    return classified.conflicts;
  }

  /**
   * Classify all changes between PersonalFLOW and Apple Contacts
   */
  async classifyChanges(contactId: string): Promise<ClassifiedChanges> {
    const pair = await this.loadContactPair(contactId);
    const baseline = pair.syncState.metadata || {};

    const conflicts: FieldConflict[] = [];
    const autoApplyFromApple: FieldChange[] = [];
    const autoApplyToApple: FieldChange[] = [];

    for (const [kgField, appleField] of Object.entries(FIELD_MAP)) {
      const localValue = pair.props[kgField] || '';
      const appleValue = pair.appleContact[appleField] || '';
      const baselineValue =
        (baseline as Record<string, any>)[`baseline_${kgField}`] || '';

      classifyFieldChange(
        {
          kgField,
          localValue,
          appleValue,
          baselineValue,
          localModifiedAt: pair.localModifiedAt,
          appleModifiedAt: pair.appleModifiedAt,
        },
        { conflicts, autoApplyFromApple, autoApplyToApple }
      );
    }

    return {
      conflicts,
      auto_apply_from_apple: autoApplyFromApple,
      auto_apply_to_apple: autoApplyToApple,
    };
  }

  /**
   * Resolve a conflict using the given strategy
   */
  async resolveConflict(
    syncStateId: string,
    resolution: ResolutionInput
  ): Promise<ResolutionResult> {
    try {
      const context = await this.loadResolutionContext(syncStateId, resolution);
      if (!context.success) {
        return { success: false, applied_value: null, error: context.error };
      }

      const appliedValue = pickValue({
        resolution,
        props: context.props,
        appleContact: context.appleContact,
        appleField: context.appleField,
        localModifiedAt: context.localModifiedAt,
        appleModifiedAt: context.appleModifiedAt,
      });

      await this.applyResolution(context, appliedValue, resolution);

      return { success: true, applied_value: appliedValue };
    } catch (error: any) {
      logger.error('Failed to resolve conflict', {
        syncStateId,
        error: error?.message || String(error),
      });
      return {
        success: false,
        applied_value: null,
        error: error?.message || 'Unknown error',
      };
    }
  }

  /**
   * Batch resolve multiple conflicts for the same contact
   */
  async resolveAllConflicts(
    syncStateId: string,
    strategy: 'prefer_local' | 'prefer_apple' | 'newest'
  ): Promise<{ success: boolean; resolved_count: number; error?: string }> {
    const syncState = await this.syncStateRepo.findById(syncStateId);
    if (!syncState?.contact_id) {
      return {
        success: false,
        resolved_count: 0,
        error: 'Sync state not found',
      };
    }

    try {
      const classified = await this.classifyChanges(syncState.contact_id);
      let resolvedCount = 0;

      for (const conflict of classified.conflicts) {
        const result = await this.resolveConflict(syncStateId, {
          resolution_strategy: strategy,
          field_name: conflict.field_name,
        });
        if (result.success) {
          resolvedCount++;
        }
      }

      return { success: true, resolved_count: resolvedCount };
    } catch (error: any) {
      return {
        success: false,
        resolved_count: 0,
        error: error?.message || 'Unknown error',
      };
    }
  }

  /** Load and validate a contact pair for comparison */
  private async loadContactPair(contactId: string): Promise<ContactPair> {
    const syncState = await this.syncStateRepo.findByContactId(contactId);
    if (!syncState) {
      throw new Error(`No sync state found for contact ${contactId}`);
    }

    const entityResult = await this.entityService.getEntity(contactId);
    if (!entityResult?.success || !entityResult.data) {
      throw new Error(`Contact entity not found: ${contactId}`);
    }

    const bridge = this.bridge;
    const appleContact = await bridge.getById(syncState.apple_identifier);
    if (!appleContact) {
      throw new Error(`Apple contact not found: ${syncState.apple_identifier}`);
    }

    const entity = entityResult.data;
    return {
      syncState,
      props: entity.properties || {},
      appleContact: appleContact as Record<string, any>,
      // NOTE: use updated_at (re-stamped on every UPDATE) not valid_from
      // (only ever set at creation, and not even mapped from rows today —
      // see EntityRepository.update + helpers/EntityMapperHelper). Using
      // valid_from caused 'newest' resolution to always lose to apple_value
      // because local time stayed frozen / undefined.
      localModifiedAt:
        entity.updated_at?.toString() || new Date().toISOString(),
      appleModifiedAt:
        (appleContact as any).modification_date ||
        (appleContact as any).modificationDate ||
        new Date().toISOString(),
    };
  }

  /** Resolve field name from resolution input or sync state conflict data */
  private resolveFieldMapping(
    resolution: ResolutionInput,
    syncState: any
  ): { fieldName: string; appleField: string } | { error: string } {
    const fieldName =
      resolution.field_name || syncState.conflict_data?.field_name;
    if (!fieldName) return { error: 'No field name specified' };
    const appleField = FIELD_MAP[fieldName];
    if (!appleField) return { error: `Unknown field: ${fieldName}` };
    return { fieldName, appleField };
  }

  /** Load and validate all data needed for conflict resolution */
  private async loadResolutionContext(
    syncStateId: string,
    resolution: ResolutionInput
  ): Promise<
    | {
        success: true;
        syncState: any;
        props: Record<string, any>;
        appleContact: Record<string, any>;
        fieldName: string;
        appleField: string;
        localModifiedAt: string;
        appleModifiedAt: string;
      }
    | { success: false; error: string }
  > {
    const syncState = await this.syncStateRepo.findById(syncStateId);
    if (!syncState) return { success: false, error: 'Sync state not found' };
    if (!syncState.contact_id)
      return { success: false, error: 'No contact ID in sync state' };

    const entityResult = await this.entityService.getEntity(
      syncState.contact_id
    );
    if (!entityResult?.success || !entityResult.data)
      return { success: false, error: 'Contact not found' };

    const appleContact = await this.bridge.getById(syncState.apple_identifier);
    if (!appleContact)
      return { success: false, error: 'Apple contact not found' };

    const fieldResult = this.resolveFieldMapping(resolution, syncState);
    if ('error' in fieldResult)
      return { success: false, error: fieldResult.error };

    return {
      success: true,
      syncState,
      props: entityResult.data.properties || {},
      appleContact: appleContact as Record<string, any>,
      fieldName: fieldResult.fieldName,
      appleField: fieldResult.appleField,
      // See loadContactPair — updated_at is the maintained last-modified
      // timestamp; valid_from is creation-only and not mapped from rows.
      localModifiedAt:
        entityResult.data.updated_at?.toString() || new Date().toISOString(),
      appleModifiedAt:
        (appleContact as any).modification_date ||
        (appleContact as any).modificationDate ||
        new Date().toISOString(),
    };
  }

  /** Apply the resolved value to both systems and update sync state */
  private async applyResolution(
    context: {
      syncState: any;
      props: Record<string, any>;
      appleContact: Record<string, any>;
      fieldName: string;
      appleField: string;
    },
    appliedValue: any,
    resolution: ResolutionInput
  ): Promise<void> {
    const bridge = this.bridge;

    await bridge.update(context.syncState.apple_identifier, {
      [context.appleField]: appliedValue,
    } as Partial<MacContactRecord>);

    await this.entityService.updateEntity(context.syncState.contact_id, {
      [context.fieldName]: appliedValue,
    });

    await this.syncStateRepo.save({
      ...context.syncState,
      sync_status: 'synced',
      conflict_data: {
        local_value: context.props[context.fieldName],
        apple_value: context.appleContact[context.appleField],
        field_name: context.fieldName,
        resolution_strategy: resolution.resolution_strategy,
      },
      last_synced: new Date(),
    });

    logger.info('Conflict resolved', {
      syncStateId: context.syncState.id,
      fieldName: context.fieldName,
      strategy: resolution.resolution_strategy,
    });
  }
}

/** Classify a single field into conflict, auto-apply-from-apple, or auto-apply-to-apple */
function classifyFieldChange(
  field: {
    kgField: string;
    localValue: string;
    appleValue: string;
    baselineValue: string;
    localModifiedAt: string;
    appleModifiedAt: string;
  },
  buckets: {
    conflicts: FieldConflict[];
    autoApplyFromApple: FieldChange[];
    autoApplyToApple: FieldChange[];
  }
): void {
  const localChanged = field.localValue !== field.baselineValue;
  const appleChanged = field.appleValue !== field.baselineValue;

  if (localChanged && appleChanged && field.localValue !== field.appleValue) {
    buckets.conflicts.push({
      field_name: field.kgField,
      local_value: field.localValue,
      apple_value: field.appleValue,
      local_modified_at: field.localModifiedAt,
      apple_modified_at: field.appleModifiedAt,
    });
  } else if (appleChanged && !localChanged) {
    buckets.autoApplyFromApple.push({
      field_name: field.kgField,
      value: field.appleValue,
      source: 'apple',
    });
  } else if (localChanged && !appleChanged) {
    buckets.autoApplyToApple.push({
      field_name: field.kgField,
      value: field.localValue,
      source: 'local',
    });
  }
}

/** Pick the value to apply based on resolution strategy */
function pickValue(opts: {
  resolution: ResolutionInput;
  props: Record<string, any>;
  appleContact: Record<string, any>;
  appleField: string;
  localModifiedAt?: string;
  appleModifiedAt?: string;
}): any {
  const fieldName = opts.resolution.field_name!;
  switch (opts.resolution.resolution_strategy) {
    case 'prefer_local':
      return opts.props[fieldName] || '';
    case 'newest': {
      const localTime = new Date(opts.localModifiedAt || 0).getTime();
      const appleTime = new Date(opts.appleModifiedAt || 0).getTime();
      return appleTime > localTime
        ? opts.appleContact[opts.appleField] || ''
        : opts.props[fieldName] || '';
    }
    case 'prefer_apple':
      return opts.appleContact[opts.appleField] || '';
    case 'manual':
      return opts.resolution.manual_value;
  }
}
