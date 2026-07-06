// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Mac Contacts Change Detector
 * Detects changes in Apple Contacts using CNChangeHistoryFetchRequest via Swift bridge,
 * with hash-based fallback for field-level diffs.
 *
 * @module MacContactsChangeDetector
 */

import { createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { logger } from '../../../utils/logger';
import type {
  MacContactRecord,
  MacContactsChanges,
} from '../native/MacContactsBridge';
import type {
  ContactSnapshot,
  DetectedChange,
  FieldDiff,
  SyncState,
} from '../../../types/sync';
import type { AppleSyncStateRepository } from '../repositories/AppleSyncStateRepository';
import type { ChangeQueueRepository } from '../repositories/ChangeQueueRepository';

const BATCH_SIZE = 50;

/**
 * Settings key holding the store-wide CNChangeHistory token returned by the
 * Swift helper. The token is global to the Contacts store, so it lives in
 * settings — NOT in per-contact `apple_sync_state.change_token`, which the
 * hash fallback uses for per-contact content hashes.
 */
export const CHANGE_HISTORY_TOKEN_KEY = 'macContacts.changeHistoryToken';

/**
 * Minimal structural interface over SettingsService used to persist the
 * global change-history token (same pattern as AppleContactsAutoSyncScheduler).
 */
export interface ChangeTokenStore {
  getSetting(key: string): Promise<{ success: boolean; data?: unknown }>;
  setSetting(options: {
    key: string;
    value: unknown;
    category: string;
  }): Promise<{ success: boolean }>;
}

export class MacContactsChangeDetector {
  constructor(
    private readonly bridge: {
      getChanges: (sinceToken?: string) => Promise<MacContactsChanges>;
    },
    private readonly syncStateRepo: AppleSyncStateRepository,
    private readonly changeQueueRepo: ChangeQueueRepository,
    private readonly tokenStore?: ChangeTokenStore
  ) {}

  /**
   * Compute a deterministic SHA-256 hash over normalized, sorted contact fields.
   * Used as fallback when CNChangeHistoryFetchRequest is unavailable.
   */
  computeContactHash(contact: MacContactRecord): string {
    const emails: string[] = [];
    const phones: string[] = [];

    if (contact.methods) {
      for (const m of contact.methods) {
        if (m.method_type === 'email') {
          emails.push(m.value.trim().toLowerCase());
        } else if (m.method_type === 'phone') {
          phones.push(m.value.replace(/\D/g, ''));
        }
      }
    }

    const normalized = {
      given_name: (contact.first_name || '').trim().toLowerCase(),
      family_name: (contact.last_name || '').trim().toLowerCase(),
      organization_name: (contact.organization || '').trim().toLowerCase(),
      job_title: (contact.job_title || '').trim().toLowerCase(),
      emails: emails.sort(),
      phones: phones.sort(),
    };

    const json = JSON.stringify(normalized);
    return createHash('sha256').update(json).digest('hex');
  }

  /**
   * Build a ContactSnapshot from a MacContactRecord for storage.
   */
  buildContactSnapshot(contact: MacContactRecord): ContactSnapshot {
    const emails: string[] = [];
    const phones: string[] = [];

    if (contact.methods) {
      for (const m of contact.methods) {
        if (m.method_type === 'email') {
          emails.push(m.value);
        } else if (m.method_type === 'phone') {
          phones.push(m.value);
        }
      }
    }

    return {
      given_name: contact.first_name || '',
      family_name: contact.last_name || '',
      organization_name: contact.organization || '',
      job_title: contact.job_title || '',
      emails,
      phones,
    };
  }

  /**
   * Build per-field diffs between an old snapshot and a new contact record.
   */
  buildFieldDiff(
    oldSnapshot: ContactSnapshot,
    newContact: MacContactRecord
  ): FieldDiff[] {
    const newSnapshot = this.buildContactSnapshot(newContact);
    const diffs: FieldDiff[] = [];

    // Compare simple string fields
    const stringFields: Array<keyof ContactSnapshot> = [
      'given_name',
      'family_name',
      'organization_name',
      'job_title',
    ];

    for (const field of stringFields) {
      const oldVal = oldSnapshot[field] as string;
      const newVal = newSnapshot[field] as string;
      if (oldVal !== newVal) {
        diffs.push({
          field_name: field,
          old_value: oldVal,
          new_value: newVal,
          is_company_change: field === 'organization_name',
        });
      }
    }

    // Compare array fields
    const arrayFields: Array<keyof ContactSnapshot> = ['emails', 'phones'];
    for (const field of arrayFields) {
      const oldArr = (oldSnapshot[field] as string[]).slice().sort();
      const newArr = (newSnapshot[field] as string[]).slice().sort();
      if (JSON.stringify(oldArr) !== JSON.stringify(newArr)) {
        diffs.push({
          field_name: field,
          old_value: oldSnapshot[field] as string[],
          new_value: newSnapshot[field] as string[],
          is_company_change: false,
        });
      }
    }

    return diffs;
  }

  /**
   * Detect changes from Apple Contacts and persist to the change queue.
   * Uses the Swift bridge's getChanges() for incremental sync.
   */
  async detectChanges(): Promise<{
    total: number;
    changes: DetectedChange[];
  }> {
    const changes: DetectedChange[] = [];

    try {
      // Load the persisted store-wide change-history token for incremental sync.
      // (Per-contact apple_sync_state.change_token holds content hashes for the
      // fallback diff path and is NOT the CNChangeHistory token.)
      const latestToken = await this.loadChangeHistoryToken();

      const bridgeResult = await this.bridge.getChanges(latestToken);

      // Process changed contacts in batches
      const contacts = bridgeResult.contacts || [];
      const isFullSync = bridgeResult.fullSync === true;
      for (let i = 0; i < contacts.length; i += BATCH_SIZE) {
        const batch = contacts.slice(i, i + BATCH_SIZE);
        for (const contact of batch) {
          const change = await this.processChangedContact(contact, isFullSync);
          if (change) {
            changes.push(change);
          }
        }
      }

      // Process deleted contacts
      const deletes = bridgeResult.deletes || [];
      for (const appleId of deletes) {
        const change = await this.processDeletedContact(appleId);
        if (change) {
          changes.push(change);
        }
      }

      // Persist the helper's new token so the next run is incremental.
      // Done after processing: a crash mid-run re-detects with the old token
      // rather than silently dropping changes.
      if (bridgeResult.nextToken) {
        await this.saveChangeHistoryToken(bridgeResult.nextToken);
      }

      logger.info('Change detection complete', {
        total_checked: contacts.length + deletes.length,
        changes_detected: changes.length,
        full_sync: isFullSync,
        token_persisted: !!bridgeResult.nextToken,
      });
    } catch (error) {
      logger.error('Change detection failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }

    return { total: changes.length, changes };
  }

  /**
   * Load the persisted store-wide change-history token, if any.
   */
  private async loadChangeHistoryToken(): Promise<string | undefined> {
    if (!this.tokenStore) return undefined;
    try {
      const result = await this.tokenStore.getSetting(CHANGE_HISTORY_TOKEN_KEY);
      return result.success &&
        typeof result.data === 'string' &&
        result.data.length > 0
        ? result.data
        : undefined;
    } catch (error) {
      logger.warn('Failed to load change-history token (will full-sync)', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return undefined;
    }
  }

  /**
   * Persist the store-wide change-history token returned by the helper.
   * Non-fatal on failure — the next run simply falls back to a full sync.
   */
  private async saveChangeHistoryToken(token: string): Promise<void> {
    if (!this.tokenStore) return;
    try {
      await this.tokenStore.setSetting({
        key: CHANGE_HISTORY_TOKEN_KEY,
        value: token,
        category: 'integrations',
      });
    } catch (error) {
      logger.warn('Failed to persist change-history token', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Process a single changed contact from the bridge.
   *
   * @param isFullSync true when the bridge performed a full scan (bootstrap or
   *   expired-token resync) — full-scan contacts are not necessarily changed.
   */
  private async processChangedContact(
    contact: MacContactRecord,
    isFullSync: boolean
  ): Promise<DetectedChange | null> {
    const syncState = await this.syncStateRepo.findByAppleId(contact.id);
    if (!syncState || !syncState.contact_id) {
      logger.debug('No sync state for contact, skipping', {
        apple_id: contact.id,
      });
      return null;
    }

    const metadata = syncState.metadata as any;
    const oldSnapshot = metadata?.field_snapshot as ContactSnapshot | undefined;

    // No snapshot available - check hash fallback
    if (!oldSnapshot) {
      const newHash = this.computeContactHash(contact);
      if (syncState.change_token && syncState.change_token === newHash) {
        return null; // No change
      }

      if (!syncState.change_token && isFullSync) {
        // First sight of this contact on a full-sync pass: import writes
        // neither change_token nor field_snapshot, so without this branch a
        // bootstrap scan floods the queue with one empty-diff 'new_fields'
        // entry per imported contact. Seed the baseline silently instead.
        await this.seedBaseline(syncState, contact, newHash);
        return null;
      }

      // Changed but no snapshot to diff against
      const change = this.createDetectedChange(
        syncState.id,
        syncState.contact_id,
        contact,
        'new_fields',
        []
      );
      await this.changeQueueRepo.save(change);
      return change;
    }

    // Build field diffs
    const diffs = this.buildFieldDiff(oldSnapshot, contact);
    if (diffs.length === 0) {
      return null; // No actual field changes
    }

    // Determine change type
    const hasCompanyChange = diffs.some((d) => d.is_company_change);
    const changeType = hasCompanyChange ? 'company_change' : 'field_update';

    const change = this.createDetectedChange(
      syncState.id,
      syncState.contact_id,
      contact,
      changeType,
      diffs
    );

    await this.changeQueueRepo.save(change);
    return change;
  }

  /**
   * Process a deleted contact from the bridge.
   */
  private async processDeletedContact(
    appleId: string
  ): Promise<DetectedChange | null> {
    const syncState = await this.syncStateRepo.findByAppleId(appleId);
    if (!syncState || !syncState.contact_id) {
      return null;
    }

    const metadata = syncState.metadata as any;
    const snapshot = metadata?.field_snapshot as ContactSnapshot | undefined;
    const contactName = snapshot
      ? `${snapshot.given_name} ${snapshot.family_name}`.trim()
      : 'Unknown Contact';

    const change: DetectedChange = {
      id: randomUUID(),
      sync_state_id: syncState.id,
      contact_id: syncState.contact_id,
      contact_name: contactName,
      change_type: 'deleted',
      field_diffs: [],
      status: 'pending',
      detected_at: new Date().toISOString(),
    };

    await this.changeQueueRepo.save(change);
    return change;
  }

  /**
   * Seed the diff baseline (per-contact hash + field snapshot) for a sync
   * state that never had one. Rebuilds a clean SyncState object because
   * repository save() validates strictly (no contact_name / Date created_at).
   */
  private async seedBaseline(
    syncState: SyncState,
    contact: MacContactRecord,
    contactHash: string
  ): Promise<void> {
    try {
      await this.syncStateRepo.save({
        id: syncState.id,
        contact_id: syncState.contact_id,
        apple_identifier: syncState.apple_identifier,
        change_token: contactHash,
        last_synced: syncState.last_synced ?? new Date(),
        sync_status: syncState.sync_status,
        sync_direction: syncState.sync_direction,
        conflict_data: syncState.conflict_data ?? null,
        metadata: {
          ...(syncState.metadata ?? {}),
          field_snapshot: this.buildContactSnapshot(contact),
        },
      });
    } catch (error) {
      logger.warn('Failed to seed change-detection baseline', {
        apple_id: contact.id,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Create a DetectedChange object from contact data.
   */
  private createDetectedChange(
    syncStateId: string,
    contactId: string,
    contact: MacContactRecord,
    changeType: DetectedChange['change_type'],
    diffs: FieldDiff[]
  ): DetectedChange {
    const contactName =
      `${contact.first_name || ''} ${contact.last_name || ''}`.trim() ||
      'Unknown Contact';

    return {
      id: randomUUID(),
      sync_state_id: syncStateId,
      contact_id: contactId,
      contact_name: contactName,
      change_type: changeType,
      field_diffs: diffs,
      status: 'pending',
      detected_at: new Date().toISOString(),
    };
  }
}
