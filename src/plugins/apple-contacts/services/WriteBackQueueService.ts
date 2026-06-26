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

/**
 * Write-Back Queue Service
 *
 * Provides business logic for managing the write-back queue.
 */
export class WriteBackQueueService {
  constructor(
    private writeBackRepo: WriteBackQueueRepository,
    private syncStateRepo: AppleSyncStateRepository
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
    // Look up the apple_identifier from sync state
    const syncState = await this.syncStateRepo.findByContactId(contactId);
    if (!syncState) {
      throw new Error(
        `No sync state found for contact ${contactId}. Contact must be synced from Apple Contacts first.`
      );
    }

    const entryId = randomUUID();

    await this.writeBackRepo.enqueue({
      id: entryId,
      contact_id: contactId,
      apple_identifier: syncState.apple_identifier,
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
