// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts — Import & Sync Operations
 *
 * Extracted from AppleContactsSyncService.ts for module decomposition.
 * Handles contact import processing, batch operations, and bidirectional sync.
 */

import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  Entity,
  EntityService,
} from '../../../services/kg/EntityService.types';
import type { RelationshipService } from '../../../services/kg/RelationshipService.types';
import type { SearchService } from '../../../services/kg/SearchService.types';
import type { TransactionManager } from '../../../services/kg/TransactionManager';
import type { AppleContact } from '../types/AppleContactsSyncService.types';
import type {
  SyncState,
  SyncResult,
  SyncOptions,
  ImportConflict,
} from '../../../types/sync';
import type { ActivityRegistryService } from '../../../services/kg/orchestration/ActivityRegistryService';
import { MacContactsBridge } from '../native/MacContactsBridge';
import { logger } from '../../../utils/logger';
import * as contactMethodSync from './AppleContactsContactMethodSync';
import * as formatConversion from './AppleContactsFormatConversion';
import * as companyHandler from './AppleContactsCompanyHandler';
import { buildAppleContactBaseline } from './contact-baseline';

/** Dependencies required by import/sync operations */
export interface ImportSyncDeps {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
  transactionManager: TransactionManager;
  activityRegistryService?: ActivityRegistryService;
  executeQuery: <T>(sql: string, params?: unknown[]) => T[];
  isMacOS: () => boolean;
  generateId: () => string;
  macRecordToAppleContact: (record: any) => AppleContact;
  getSyncStateByAppleId: (appleId: string) => Promise<SyncState | null>;
  saveSyncState: (state: SyncState) => Promise<void>;
  getContactMethods: (
    contactId: string
  ) => Promise<ServiceResult<{ emails: Entity[]; phones: Entity[] }>>;
  getSyncStates: (filter?: {
    status?: string;
    direction?: string;
  }) => Promise<ServiceResult<SyncState[]>>;
}

/** Update existing contact when email match found (AC #2).
 * Returns true if update succeeded. Caller is responsible for sync state and counters. */
async function handleEmailMatch(
  deps: ImportSyncDeps,
  appleContact: AppleContact,
  matchedEntityId: string,
  result: SyncResult
): Promise<boolean> {
  const updateResult = await deps.entityService.updateEntity(matchedEntityId, {
    first_name: appleContact.givenName,
    last_name: appleContact.familyName,
    company: appleContact.organizationName,
    title: appleContact.jobTitle,
    apple_identifier: appleContact.identifier,
    last_apple_sync: new Date(),
  });

  if (!updateResult.success || !updateResult.data) {
    return false;
  }

  (result.updated as number)++;
  return true;
}

/** Classify a dedup match as email-overlap or name-only.
 * DuplicateSearchService returns similarity=1.0 + highlights=['email'] for email matches
 * (emails are separate KG entities — properties.email is not populated on Contact). */
function classifyMatch(match: {
  similarity?: number;
  score?: number;
  highlights?: string[];
}): boolean {
  return (
    (match.similarity === 1.0 || match.score === 1.0) &&
    !!match.highlights?.includes('email')
  );
}

/** Dedup check result — includes contactId when email match updated an existing contact */
interface DedupResult {
  outcome: 'updated' | 'conflict' | 'none';
  contactId?: string;
}

/**
 * Check for duplicate contact in KG before creating (Story 9-4).
 * Returns 'updated' with contactId if email match found and existing contact was updated,
 * 'conflict' if fuzzy name match flagged, or 'none' if no match.
 * Fail-open: errors fall through to 'none' (AC #7).
 */
async function checkForDuplicate(
  deps: ImportSyncDeps,
  appleContact: AppleContact,
  result: SyncResult
): Promise<DedupResult> {
  try {
    const email = appleContact.emailAddresses?.[0]?.value;

    const duplicateResult = await deps.searchService.findDuplicates({
      entity_type: 'Contact',
      properties: {
        first_name: appleContact.givenName,
        last_name: appleContact.familyName,
        ...(email ? { email } : {}),
      },
      similarity_threshold: 0.7,
      max_results: 1,
    });

    const matches = duplicateResult.success ? duplicateResult.data : null;
    if (!matches || matches.length === 0) return { outcome: 'none' };

    const match = matches[0];
    const matchedEntity = match.entity;
    const hasEmailOverlap = classifyMatch(match);

    if (hasEmailOverlap) {
      const updated = await handleEmailMatch(
        deps,
        appleContact,
        matchedEntity.id,
        result
      );
      if (updated) return { outcome: 'updated', contactId: matchedEntity.id };
    }

    // AC #3: Fuzzy name match (no email overlap) — flag as conflict, still create
    const conflicts = result.conflicts as ImportConflict[];
    conflicts.push({
      apple_identifier: appleContact.identifier,
      existing_contact_id: matchedEntity.id,
      similarity_score: match.similarity ?? match.score ?? 0,
      match_reason: hasEmailOverlap ? 'email' : 'name',
    });

    return { outcome: 'conflict' };
  } catch (error) {
    // AC #7: Fail-open — log and fall through to create
    logger.warn('Dedup check failed, proceeding with create (fail-open)', {
      identifier: appleContact.identifier,
      error: (error as Error).message,
    });
    return { outcome: 'none' };
  }
}

/** Resolve or create the contact entity, returning its ID (or null on error) */
async function resolveContactId(
  deps: ImportSyncDeps,
  appleContact: AppleContact,
  existingState: SyncState | null,
  result: SyncResult
): Promise<string | null> {
  if (existingState && existingState.contact_id) {
    // AC #5: Sync state exists — update directly, skip dedup
    const updateResult = await deps.entityService.updateEntity(
      existingState.contact_id,
      {
        first_name: appleContact.givenName,
        last_name: appleContact.familyName,
        company: appleContact.organizationName,
        title: appleContact.jobTitle,
        apple_identifier: appleContact.identifier,
        last_apple_sync: new Date(),
      }
    );

    if (!updateResult.success || !updateResult.data) {
      (result.errors as number)++;
      result.total_processed++;
      return null;
    }

    (result.updated as number)++;
    return updateResult.data.id;
  }

  // AC #1: No sync state — run dedup check before creating
  const dedupResult = await checkForDuplicate(deps, appleContact, result);

  if (dedupResult.outcome === 'updated') {
    // AC #2: Email match — contact was updated inside checkForDuplicate
    return dedupResult.contactId!;
  }

  // AC #4 / AC #3 conflict-but-create: proceed with new entity
  const createResult = await deps.entityService.createEntity('Contact', {
    first_name: appleContact.givenName,
    last_name: appleContact.familyName,
    company: appleContact.organizationName,
    title: appleContact.jobTitle,
    apple_identifier: appleContact.identifier,
    last_apple_sync: new Date(),
  });

  if (!createResult.success || !createResult.data) {
    (result.errors as number)++;
    result.total_processed++;
    return null;
  }

  (result.created as number)++;
  return createResult.data.id;
}

/** Process a single contact during import */
async function processImportContact(
  deps: ImportSyncDeps,
  appleContact: AppleContact,
  result: SyncResult
): Promise<void> {
  try {
    const existingState = await deps.getSyncStateByAppleId(
      appleContact.identifier
    );

    const contactId = await resolveContactId(
      deps,
      appleContact,
      existingState,
      result
    );
    if (!contactId) return;

    // Sync contact methods (emails, phones) — isolated error handling
    try {
      const cmDeps: contactMethodSync.ContactMethodSyncDeps = {
        entityService: deps.entityService,
        relationshipService: deps.relationshipService,
        executeQuery: deps.executeQuery,
      };
      const cmResult = await contactMethodSync.syncContactMethods(
        cmDeps,
        contactId,
        appleContact
      );
      if (
        cmResult.skippedInvalidEmails > 0 ||
        cmResult.skippedInvalidPhones > 0
      ) {
        if (!result.skipped_contact_methods) {
          result.skipped_contact_methods = {
            invalid_emails: 0,
            invalid_phones: 0,
          };
        }
        result.skipped_contact_methods.invalid_emails +=
          cmResult.skippedInvalidEmails;
        result.skipped_contact_methods.invalid_phones +=
          cmResult.skippedInvalidPhones;
      }
    } catch (methodsError) {
      logger.error('Failed to sync contact methods', {
        contactId,
        identifier: appleContact.identifier,
        error: methodsError as Error,
      });
    }

    // Handle company relationship — isolated error handling
    if (appleContact.organizationName) {
      try {
        const chDeps: companyHandler.CompanyHandlerDeps = {
          entityService: deps.entityService,
          relationshipService: deps.relationshipService,
          searchService: deps.searchService,
        };
        await companyHandler.findOrCreateCompany(
          chDeps,
          contactId,
          appleContact.organizationName,
          appleContact.jobTitle
        );
      } catch (companyError) {
        logger.error('Failed to create company relationship', {
          contactId,
          organization: appleContact.organizationName,
          error: companyError as Error,
        });
      }
    }

    // Save sync state with the change-detection baseline (per-contact content
    // hash in change_token + field_snapshot in metadata) so the detector can
    // diff this contact immediately — without it, every fresh import depends
    // on the detector's next full-sync self-heal pass (#591 root fix).
    const baseline = buildAppleContactBaseline(appleContact);
    const syncState: SyncState = {
      id: existingState?.id || deps.generateId(),
      contact_id: contactId,
      apple_identifier: appleContact.identifier,
      change_token: baseline.change_token,
      last_synced: new Date(),
      sync_status: 'synced',
      sync_direction: 'from_apple',
      metadata: { field_snapshot: baseline.field_snapshot },
    };
    await deps.saveSyncState(syncState);

    result.total_processed++;
  } catch (error) {
    logger.error('Failed to process contact during import', {
      identifier: appleContact.identifier,
      error: error as Error,
    });
    (result.errors as number)++;
    result.total_processed++;
  }
}

/** Process contacts in batches with activity tracking */
async function processBatches(
  deps: ImportSyncDeps,
  contacts: AppleContact[],
  batchSize: number,
  result: SyncResult,
  activityId?: string
): Promise<void> {
  try {
    for (let i = 0; i < contacts.length; i += batchSize) {
      const batch = contacts.slice(i, i + batchSize);
      for (const contact of batch) {
        await processImportContact(deps, contact, result);
      }
      if (activityId) {
        deps.activityRegistryService?.updateActivity(activityId, {
          items_processed: result.total_processed,
          items_total: contacts.length,
          progress_percent: Math.round(
            (result.total_processed / contacts.length) * 100
          ),
        });
      }
    }
    if (activityId) {
      deps.activityRegistryService?.completeActivity(activityId);
    }
  } catch (error) {
    if (activityId) {
      deps.activityRegistryService?.failActivity(
        activityId,
        (error as Error).message
      );
    }
    throw error;
  }
}

/** Start full sync from Apple Contacts */
export async function syncFromApple(
  deps: ImportSyncDeps,
  options: SyncOptions = {}
): Promise<ServiceResult<SyncResult>> {
  if (!deps.isMacOS()) {
    return {
      success: false,
      error: 'Apple Contacts sync is only available on macOS',
    };
  }

  const startTime = Date.now();
  const batchSize = options.batch_size || 50;

  try {
    logger.info('Starting Apple Contacts import', { options, batchSize });

    const bridge = MacContactsBridge.getInstance();
    const bridgeStatus = await bridge.getStatus();
    if (!bridgeStatus.authorized) {
      return {
        success: false,
        error:
          'Contacts access not authorized. Please grant permission in System Settings > Privacy > Contacts.',
      };
    }

    const macContacts = await bridge.list();
    logger.info(`Fetched ${macContacts.length} contacts from Apple Contacts`);

    const appleContacts = macContacts.map((record) =>
      deps.macRecordToAppleContact(record)
    );

    const result: SyncResult = {
      total_processed: 0,
      created: 0,
      updated: 0,
      conflicts: [],
      errors: 0,
      sync_states: [],
      processing_time_ms: 0,
    };

    const activity = deps.activityRegistryService?.registerActivity({
      workflow_type: 'mac_contact_sync',
      title: `Importing ${appleContacts.length} contacts from Mac Contacts`,
      items_total: appleContacts.length,
    });
    const activityId = activity?.id;

    await processBatches(deps, appleContacts, batchSize, result, activityId);

    result.processing_time_ms = Date.now() - startTime;

    logger.info('Apple Contacts import complete', {
      total: result.total_processed,
      created: result.created,
      updated: result.updated,
      conflicts: result.conflicts,
      errors: result.errors,
      skipped_contact_methods: result.skipped_contact_methods,
      durationMs: result.processing_time_ms,
    });

    return { success: true, data: result };
  } catch (error) {
    logger.error('Apple Contacts sync error:', error as Error);
    return { success: false, error: (error as Error).message };
  }
}

/** Sync a single contact to Apple Contacts */
export async function syncToApple(
  deps: ImportSyncDeps,
  contactId: string
): Promise<ServiceResult<SyncState>> {
  if (!deps.isMacOS()) {
    return {
      success: false,
      error: 'Apple Contacts sync is only available on macOS',
    };
  }

  try {
    const contactResult = await deps.entityService.getEntity(contactId);
    if (!contactResult.success || !contactResult.data) {
      return { success: false, error: 'Contact not found' };
    }

    const contact = contactResult.data;
    const methodsResult = await deps.getContactMethods(contactId);
    if (!methodsResult.success) {
      return { success: false, error: 'Failed to get contact methods' };
    }

    const appleContact = formatConversion.convertToAppleContact(
      contact,
      methodsResult.data!,
      () => deps.generateId()
    );

    logger.info('Syncing contact to Apple', { contactId, appleContact });

    // Baseline from the contact content we push to Apple, so the detector
    // does not re-detect our own state as an Apple-side change (#591).
    const baseline = buildAppleContactBaseline(appleContact);
    const syncState: SyncState = {
      id: deps.generateId(),
      contact_id: contactId,
      apple_identifier: appleContact.identifier,
      change_token: baseline.change_token,
      last_synced: new Date(),
      sync_status: 'synced',
      sync_direction: 'to_apple',
      metadata: { field_snapshot: baseline.field_snapshot },
    };

    await deps.saveSyncState(syncState);

    return { success: true, data: syncState };
  } catch (error) {
    logger.error('Sync to Apple error:', error as Error);
    return { success: false, error: (error as Error).message };
  }
}

/** Map Apple Contact to PersonalFLOW Contact entity */
export async function mapAppleContact(
  deps: ImportSyncDeps,
  appleContact: AppleContact
): Promise<ServiceResult<Entity>> {
  try {
    return await deps.transactionManager.executeWithRetry(async () => {
      const existingState = await deps.getSyncStateByAppleId(
        appleContact.identifier
      );

      let contact: Entity;

      if (existingState && existingState.contact_id) {
        const updateResult = await deps.entityService.updateEntity(
          existingState.contact_id,
          {
            first_name: appleContact.givenName,
            middle_name: appleContact.middleName,
            last_name: appleContact.familyName,
            company: appleContact.organizationName,
            title: appleContact.jobTitle,
            department: appleContact.departmentName,
            notes: appleContact.note,
            birthday: appleContact.birthday,
            apple_identifier: appleContact.identifier,
            last_apple_sync: new Date(),
            apple_modification_date: appleContact.modificationDate,
          }
        );

        if (!updateResult.success || !updateResult.data) {
          throw new Error('Failed to update contact');
        }

        contact = updateResult.data;
      } else {
        const createResult = await deps.entityService.createEntity('Contact', {
          first_name: appleContact.givenName,
          middle_name: appleContact.middleName,
          last_name: appleContact.familyName,
          company: appleContact.organizationName,
          title: appleContact.jobTitle,
          department: appleContact.departmentName,
          notes: appleContact.note,
          birthday: appleContact.birthday,
          apple_identifier: appleContact.identifier,
          last_apple_sync: new Date(),
          apple_creation_date: appleContact.creationDate,
          apple_modification_date: appleContact.modificationDate,
        });

        if (!createResult.success || !createResult.data) {
          throw new Error('Failed to create contact');
        }

        contact = createResult.data;
      }

      // Sync contact methods
      const cmDeps: contactMethodSync.ContactMethodSyncDeps = {
        entityService: deps.entityService,
        relationshipService: deps.relationshipService,
        executeQuery: deps.executeQuery,
      };
      await contactMethodSync.syncContactMethods(
        cmDeps,
        contact.id,
        appleContact
      );

      // Same baseline as processImportContact — see comment there (#591).
      const baseline = buildAppleContactBaseline(appleContact);
      const syncState: SyncState = {
        id: existingState?.id || deps.generateId(),
        contact_id: contact.id,
        apple_identifier: appleContact.identifier,
        change_token: baseline.change_token,
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'from_apple',
        metadata: { field_snapshot: baseline.field_snapshot },
      };

      await deps.saveSyncState(syncState);

      return { success: true, data: contact };
    });
  } catch (error) {
    logger.error('Map Apple contact error:', error as Error);
    return { success: false, error: (error as Error).message };
  }
}
