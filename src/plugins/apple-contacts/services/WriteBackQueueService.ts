// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Write-Back Queue Service
 *
 * Manages the queue of changes to sync back to Apple Contacts.
 * Tracks field-level changes for bidirectional sync.
 *
 * @module WriteBackQueueService
 */

import { randomUUID } from 'node:crypto';
import { logger } from '../../../utils/logger';
import type {
  WriteBackQueueRepository,
  WriteBackQueueStats,
  WriteBackEntry,
} from '../repositories/WriteBackQueueRepository';
import type { AppleSyncStateRepository } from '../repositories/AppleSyncStateRepository';
import type { ContactSourceRecordRepository } from '../../../repositories/ContactSourceRecordRepository';
import { isAppleSourceRecordTombstoned } from '../sync/AppleLocalStore';

/**
 * Write-Back Queue Service
 *
 * Provides business logic for managing the write-back queue.
 */
export class WriteBackQueueService {
  constructor(
    private readonly writeBackRepo: WriteBackQueueRepository,
    private readonly syncStateRepo: AppleSyncStateRepository,
    /**
     * Story 53.6 (AC3): resolves the live per-container Apple ident for a
     * contact synced only through the engine (no `apple_sync_state` row).
     * Optional so existing 2-arg construction sites keep compiling —
     * `enqueue()` falls back to the legacy `apple_sync_state` lookup alone
     * when omitted.
     */
    private readonly sourceRecordRepo?: ContactSourceRecordRepository
  ) {}

  /**
   * Enqueue a field change for write-back to Apple Contacts
   */
  async enqueue(
    contactId: string,
    fieldName: string,
    oldValue: string | null,
    newValue: string | null
  ): Promise<string> {
    // Story 53.6 (AC3): after cutover, resolve the Apple ident from the
    // engine's live 52.1 source record first — a contact synced only
    // through the engine never gets an `apple_sync_state` row. Falls back
    // to the legacy sync-state lookup for contacts the engine hasn't
    // resynced yet.
    const appleIdentifier = await this.resolveAppleIdentifier(contactId);
    if (!appleIdentifier) {
      throw new Error(
        `No sync state found for contact ${contactId}. Contact must be synced from Apple Contacts first.`
      );
    }

    const entryId = randomUUID();

    await this.writeBackRepo.enqueue({
      id: entryId,
      contact_id: contactId,
      apple_identifier: appleIdentifier,
      field_name: fieldName,
      old_value: oldValue,
      new_value: newValue,
      queued_at: new Date().toISOString(),
      processed_at: null,
      status: 'pending',
      retry_count: 0,
      error_message: null,
    });

    logger.info('Change enqueued for write-back', {
      entryId,
      contactId,
      fieldName,
    });

    return entryId;
  }

  /** Resolve the Apple ident for a contact: engine source record first
   * (Story 53.6 AC3), legacy `apple_sync_state` as fallback. `undefined`
   * when neither exists — the contact has never been synced from Apple. */
  private async resolveAppleIdentifier(
    contactId: string
  ): Promise<string | undefined> {
    const sourceRecord = this.sourceRecordRepo
      ?.getByEntity(contactId)
      .find(
        (r) => r.connector === 'apple' && !isAppleSourceRecordTombstoned(r)
      );
    if (sourceRecord?.remoteId) return sourceRecord.remoteId;

    const syncState = await this.syncStateRepo.findByContactId(contactId);
    return syncState?.apple_identifier;
  }

  /**
   * Whether this contact has ever been synced from Apple Contacts (engine
   * source record or legacy sync state) -- used by the write-back trigger to
   * skip contacts write-back doesn't apply to, without duplicating
   * {@link resolveAppleIdentifier}'s lookup logic.
   */
  async hasAppleSyncRecord(contactId: string): Promise<boolean> {
    return (await this.resolveAppleIdentifier(contactId)) !== undefined;
  }

  /**
   * Dequeue a batch of pending entries for processing
   */
  async dequeue(batchSize: number = 10): Promise<WriteBackEntry[]> {
    return this.writeBackRepo.dequeue(batchSize);
  }

  /**
   * Mark an entry as successfully completed
   */
  async markCompleted(id: string): Promise<void> {
    return this.writeBackRepo.markCompleted(id);
  }

  /**
   * Mark an entry as failed with error message
   */
  async markFailed(id: string, errorMessage: string): Promise<void> {
    return this.writeBackRepo.markFailed(id, errorMessage);
  }

  /**
   * Get queue statistics
   */
  async getQueueStats(): Promise<WriteBackQueueStats> {
    return this.writeBackRepo.getQueueStats();
  }

  /**
   * Retry failed entries that haven't exceeded max retries
   */
  async retryFailed(maxRetries: number = 3): Promise<number> {
    return this.writeBackRepo.retryFailed(maxRetries);
  }

  /**
   * Get pending entries for a specific contact
   */
  async getPendingForContact(contactId: string): Promise<WriteBackEntry[]> {
    const entries = await this.writeBackRepo.findByContactId(contactId);
    return entries.filter((e) => e.status === 'pending');
  }
}
