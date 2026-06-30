// SPDX-License-Identifier: EUPL-1.2
/**
 * IMessageDiscoveryService — turns local iMessage handles into reviewable
 * "new contact" suggestions.
 *
 * Pipeline (one run):
 *   1. Read handles with messages newer than the stored cursor (IMessageBridge).
 *   2. For each handle, classify + normalise it (phone/email).
 *   3. Run the existing contact deduplication via ContactWorkflowService with
 *      `check_only: true` — no entity is created during discovery.
 *   4. Persist discovery state:
 *        - matches an existing contact → status 'imported' (already known)
 *        - previously 'ignored'        → stays 'ignored' (cursor still advances)
 *        - otherwise                   → status 'new' (surfaced for review)
 *
 * Accepting a suggestion ({@link acceptSuggestion}) creates the Contact through
 * the same workflow (so relations/normalisation are consistent) and links it.
 * Ignoring ({@link ignoreSuggestion}) suppresses it on future syncs.
 *
 * Privacy: only handles and timing metadata are read — never message bodies.
 */
import { randomUUID } from 'node:crypto';
import { logger } from '../../../utils/logger';
import type {
  ContactCreationWorkflowOptions,
  ContactCreationResult,
} from '../../../services/kg/workflows/ContactWorkflowService';
import type { ServiceResult } from '../../../types/services';
import type { IMessageBridge } from '../native/IMessageBridge';
import type { IMessageSyncStateRepository } from '../repositories/IMessageSyncStateRepository';
import type {
  IMessageHandleRecord,
  IMessageHandleStatus,
  IMessageSyncResult,
  IMessageSyncState,
} from '../types/IMessage.types';
import { classifyHandle, deriveName } from './handleClassifier';

/**
 * Narrow dependency on the contact workflow — just the one method discovery
 * uses. Passing a function (rather than the full facade) lets the plugin defer
 * resolving the lazily-initialised ContactWorkflowService until call time.
 */
export interface ContactCreator {
  createContact(
    options: ContactCreationWorkflowOptions
  ): Promise<ServiceResult<ContactCreationResult>>;
}

/** Record shape consumed from the bridge (alias for readability). */
type IMessageHandleRecordLike = IMessageHandleRecord;

/** The persisted decision for one handle, produced by decideOutcome(). */
interface DiscoveryOutcome {
  status: IMessageHandleStatus;
  contactId: string | null;
  displayName: string | null;
  metadata: Record<string, unknown> | null;
}

export class IMessageDiscoveryService {
  constructor(
    private readonly bridge: IMessageBridge,
    private readonly repo: IMessageSyncStateRepository,
    private readonly contactWorkflow: ContactCreator
  ) {}

  /**
   * Read new conversations and surface unknown participants as suggestions.
   * Returns counts; never throws for per-handle failures (those increment the
   * error counter and the run continues).
   */
  async syncDiscovery(): Promise<ServiceResult<IMessageSyncResult>> {
    const status = this.bridge.getStatus();
    if (!status.connected) {
      return { success: false, error: status.reason ?? 'iMessage is not available' };
    }

    const result: IMessageSyncResult = {
      processed: 0,
      discovered: 0,
      matchedExisting: 0,
      skippedIgnored: 0,
      errors: 0,
    };

    let handles;
    try {
      const since = this.repo.getMaxSeenRowId();
      handles = this.bridge.listHandlesSince(since);
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to read Messages database',
      };
    }

    for (const record of handles) {
      result.processed += 1;
      try {
        await this.processHandle(record, result);
      } catch (error) {
        result.errors += 1;
        logger.warn('iMessage discovery: failed to process handle', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    logger.info('iMessage discovery sync complete', { ...result });
    return { success: true, data: result };
  }

  /**
   * Process a single handle record: decide its discovery outcome, update the
   * run counters, and persist exactly one sync-state row. The decision logic
   * lives in {@link decideOutcome} so this method stays a thin orchestrator.
   */
  private async processHandle(
    record: IMessageHandleRecordLike,
    result: IMessageSyncResult
  ): Promise<void> {
    const classified = classifyHandle(record.handle);
    const existing = this.repo.findByHandle(record.handle);
    const outcome = await this.decideOutcome(classified, existing, result);

    this.repo.upsert({
      id: existing?.id ?? randomUUID(),
      handle: record.handle,
      normalized_identifier: classified.normalized,
      identifier_kind: classified.kind,
      display_name: outcome.displayName,
      contact_id: outcome.contactId,
      last_seen_rowid: record.lastRowId,
      message_count: record.messageCount,
      last_message_at:
        record.lastMessageAt != null
          ? new Date(record.lastMessageAt).toISOString()
          : null,
      status: outcome.status,
      metadata: outcome.metadata,
    });
  }

  /**
   * Decide a handle's discovery status and side-effects, incrementing the
   * appropriate run counter. Returns the status/contact/display/metadata to
   * persist. Order matters: ignored → matches-existing → already-imported →
   * new suggestion.
   */
  private async decideOutcome(
    classified: ReturnType<typeof classifyHandle>,
    existing: IMessageSyncState | null,
    result: IMessageSyncResult
  ): Promise<DiscoveryOutcome> {
    // Already dismissed — keep ignored, but the cursor still advances so it
    // does not reappear until genuinely newer messages arrive.
    if (existing?.status === 'ignored') {
      result.skippedIgnored += 1;
      return {
        status: 'ignored',
        contactId: existing.contact_id,
        displayName: existing.display_name,
        metadata: existing.metadata,
      };
    }

    const name = deriveName(classified);
    const displayName = `${name.first_name} ${name.last_name}`.trim();

    // Dedup check only — never creates an entity here.
    const check = await this.contactWorkflow.createContact({
      contact_data: this.buildContactData(classified, name),
      check_only: true,
    });
    const matchedContactId = this.matchedContactId(check);

    if (matchedContactId !== undefined) {
      result.matchedExisting += 1;
      return {
        status: 'imported',
        contactId: matchedContactId ?? existing?.contact_id ?? null,
        displayName,
        metadata: { matchedByDedup: true },
      };
    }

    // Previously imported handles stay imported (they map to a real contact).
    if (existing?.status === 'imported') {
      return {
        status: 'imported',
        contactId: existing.contact_id,
        displayName: existing.display_name,
        metadata: existing.metadata,
      };
    }

    // Unknown participant — surface as a new suggestion.
    result.discovered += 1;
    return {
      status: 'new',
      contactId: null,
      displayName,
      metadata: { rawHandle: classified.normalized },
    };
  }

  /**
   * Resolve the existing-contact id a dedup check matched, or `undefined` when
   * no duplicate was found. A `null` return means matched-but-id-unknown.
   */
  private matchedContactId(
    check: Awaited<ReturnType<ContactCreator['createContact']>>
  ): string | null | undefined {
    if (!check.success) return undefined;
    const duplicates = check.data?.duplicates_found ?? [];
    if (check.data?.requires_confirmation || duplicates.length > 0) {
      return duplicates[0]?.id ?? null;
    }
    return undefined;
  }

  /** List discovery suggestions awaiting review (status='new'). */
  getSuggestions(): IMessageSyncState[] {
    return this.repo.listByStatus('new');
  }

  /** Aggregate discovery counts for the UI. */
  getStats(): { total: number; new: number; imported: number; ignored: number } {
    return this.repo.getStats();
  }

  /**
   * Accept a suggestion: create the Contact through the workflow (dedup +
   * relations) and link the sync state to it.
   */
  async acceptSuggestion(id: string): Promise<ServiceResult<{ contactId: string }>> {
    const state = this.repo.findById(id);
    if (!state) return { success: false, error: 'Suggestion not found' };
    if (state.status === 'imported' && state.contact_id) {
      return { success: true, data: { contactId: state.contact_id } };
    }

    const classified = classifyHandle(state.handle);
    const name = deriveName(classified);
    const created = await this.contactWorkflow.createContact({
      contact_data: this.buildContactData(classified, name),
      auto_deduplicate: true,
      auto_merge: true,
      create_relations: true,
    });

    if (!created.success || !created.data?.contact) {
      return { success: false, error: created.error ?? 'Failed to create contact' };
    }

    const contactId = created.data.contact.id;
    this.repo.markImported(id, contactId);
    return { success: true, data: { contactId } };
  }

  /** Ignore a suggestion so it stays suppressed on future syncs. */
  ignoreSuggestion(id: string): ServiceResult<void> {
    const state = this.repo.findById(id);
    if (!state) return { success: false, error: 'Suggestion not found' };
    this.repo.markIgnored(id);
    return { success: true, data: undefined };
  }

  /** Build the workflow contact payload (phone vs email) for a classified handle. */
  private buildContactData(
    classified: ReturnType<typeof classifyHandle>,
    name: { first_name: string; last_name: string }
  ): ContactCreationWorkflowOptions['contact_data'] {
    const base = {
      first_name: name.first_name,
      last_name: name.last_name,
      source: 'imessage',
    };
    if (classified.kind === 'email') {
      return { ...base, emails: [{ address: classified.normalized, is_primary: true }] };
    }
    return {
      ...base,
      phones: [{ number: classified.normalized, type: 'mobile', is_primary: true }],
    };
  }
}
