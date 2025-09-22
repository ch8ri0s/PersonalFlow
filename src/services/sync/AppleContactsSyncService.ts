import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { ServiceResult, DatabaseService } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { MacContactsBridge, MacContactRecord } from '../../electron/services/MacContactsBridge';
import ContactService from '../ContactService';
import { ContactDeduplicationService } from '../contact/ContactDeduplicationService';
import { Contact } from '../../types';
import { logger } from '../../utils/logger';
import { UnifiedContactFormData } from '../../renderer/src/types/UnifiedContactModal';

export interface SyncOptions {
  direction: 'import' | 'export' | 'two-way';
  fieldMapping?: Record<string, string>;
  conflictResolution?: 'local-wins' | 'remote-wins' | 'manual' | 'newest';
  groupId?: string;
  includeFields?: string[];
  excludeFields?: string[];
  batchSize?: number;
  throttleMs?: number;
}

export interface SyncResult {
  imported: number;
  exported: number;
  updated: number;
  conflicts: number;
  errors: string[];
  duration: number;
}

export interface SyncConflict {
  id: string;
  contactId: number;
  appleContactId: string;
  field: string;
  localValue: any;
  remoteValue: any;
  timestamp: Date;
  resolved: boolean;
}

export interface SyncState {
  lastSyncToken?: string;
  lastSyncTime?: Date;
  syncInProgress: boolean;
  totalContacts: number;
  syncedContacts: number;
}

/**
 * Service for two-way synchronization with Apple Contacts
 */
export class AppleContactsSyncService extends DatabaseTransactionMixin {
  private macContactsBridge: MacContactsBridge;
  private contactService: ContactService;
  private deduplicationService: ContactDeduplicationService;
  private syncState: SyncState;

  constructor(
    db: DatabaseService,
    contactService: ContactService,
    deduplicationService: ContactDeduplicationService
  ) {
    super(db);
    this.macContactsBridge = MacContactsBridge.getInstance();
    this.contactService = contactService;
    this.deduplicationService = deduplicationService;
    this.syncState = {
      syncInProgress: false,
      totalContacts: 0,
      syncedContacts: 0
    };
  }

  async initialize(): Promise<void> {
    await this.ensureSyncTables();
    await this.loadSyncState();
  }

  async shutdown(): Promise<void> {
    if (this.syncState.syncInProgress) {
      this.syncState.syncInProgress = false;
      await this.saveSyncState();
    }
  }

  /**
   * Ensure sync-related database tables exist
   */
  private async ensureSyncTables(): Promise<void> {
    const queries = [
      `CREATE TABLE IF NOT EXISTS apple_sync_state (
        id INTEGER PRIMARY KEY,
        last_sync_token TEXT,
        last_sync_time TEXT,
        sync_in_progress INTEGER DEFAULT 0,
        total_contacts INTEGER DEFAULT 0,
        synced_contacts INTEGER DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS apple_sync_mapping (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        apple_contact_id TEXT NOT NULL UNIQUE,
        local_contact_id INTEGER NOT NULL,
        last_synced_at TEXT DEFAULT CURRENT_TIMESTAMP,
        sync_hash TEXT,
        FOREIGN KEY (local_contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS apple_sync_conflicts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        apple_contact_id TEXT NOT NULL,
        local_contact_id INTEGER NOT NULL,
        field TEXT NOT NULL,
        local_value TEXT,
        remote_value TEXT,
        resolved INTEGER DEFAULT 0,
        resolution TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        resolved_at TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS idx_sync_mapping_local ON apple_sync_mapping(local_contact_id)`,
      `CREATE INDEX IF NOT EXISTS idx_sync_mapping_apple ON apple_sync_mapping(apple_contact_id)`,
      `CREATE INDEX IF NOT EXISTS idx_sync_conflicts_unresolved ON apple_sync_conflicts(resolved)`
    ];

    for (const query of queries) {
      await this.db.dbRun(query);
    }
  }

  private async loadSyncState(): Promise<void> {
    const state = await this.db.dbGet(
      'SELECT * FROM apple_sync_state ORDER BY id DESC LIMIT 1'
    );
    if (state) {
      this.syncState = {
        lastSyncToken: state.last_sync_token,
        lastSyncTime: state.last_sync_time ? new Date(state.last_sync_time) : undefined,
        syncInProgress: !!state.sync_in_progress,
        totalContacts: state.total_contacts || 0,
        syncedContacts: state.synced_contacts || 0
      };
    }
  }

  private async saveSyncState(): Promise<void> {
    await this.db.dbRun(
      `INSERT OR REPLACE INTO apple_sync_state
       (id, last_sync_token, last_sync_time, sync_in_progress, total_contacts, synced_contacts, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [
        this.syncState.lastSyncToken || null,
        this.syncState.lastSyncTime?.toISOString() || null,
        this.syncState.syncInProgress ? 1 : 0,
        this.syncState.totalContacts,
        this.syncState.syncedContacts
      ]
    );
  }

  /**
   * Import contacts from Apple Contacts to PersonalFlow
   */
  async importContacts(options: SyncOptions = { direction: 'import' }): Promise<ServiceResult<SyncResult>> {
    const startTime = Date.now();
    const result: SyncResult = {
      imported: 0,
      exported: 0,
      updated: 0,
      conflicts: 0,
      errors: [],
      duration: 0
    };

    try {
      // Check permission
      const status = await this.macContactsBridge.getStatus();
      if (!status.authorized) {
        return ServiceResultBuilder.error('Apple Contacts permission not granted');
      }

      // Mark sync in progress
      this.syncState.syncInProgress = true;
      await this.saveSyncState();

      const batchSize = options.batchSize || 50;
      const throttleMs = options.throttleMs || 500;
      let offset = 0;
      let hasMore = true;

      while (hasMore) {
        const importResult = await this.macContactsBridge.bulkImport({
          limit: batchSize,
          offset,
          groupId: options.groupId
        });

        if (importResult.contacts.length > 0) {
          for (const appleContact of importResult.contacts) {
            try {
              await this.processImportedContact(appleContact, options, result);
            } catch (error: any) {
              result.errors.push(`Failed to import ${appleContact.id}: ${error.message}`);
            }
          }

          this.syncState.syncedContacts += importResult.contacts.length;
          await this.saveSyncState();

          // Throttle to prevent overwhelming the system
          await new Promise(resolve => setTimeout(resolve, throttleMs));
        }

        offset += batchSize;
        hasMore = importResult.hasMore;
      }

      // Update sync completion
      this.syncState.syncInProgress = false;
      this.syncState.lastSyncTime = new Date();
      await this.saveSyncState();

      result.duration = Date.now() - startTime;
      return ServiceResultBuilder.success(result);

    } catch (error: any) {
      this.syncState.syncInProgress = false;
      await this.saveSyncState();

      result.duration = Date.now() - startTime;
      if (result.imported > 0 || result.updated > 0) {
        result.errors.push(error.message || 'Import partially failed');
        return ServiceResultBuilder.success(result);
      } else {
        return ServiceResultBuilder.error(`Import failed: ${error.message}`);
      }
    }
  }

  /**
   * Process a single imported Apple Contact
   */
  private async processImportedContact(
    appleContact: MacContactRecord,
    options: SyncOptions,
    result: SyncResult
  ): Promise<void> {
    try {
      // Convert to PersonalFlow format
      const contactData: UnifiedContactFormData = {
        firstName: appleContact.first_name || '',
        lastName: appleContact.last_name || '',
        company: appleContact.organization || '',
        jobTitle: appleContact.job_title || '',
        emails: appleContact.methods
          ?.filter(m => m.method_type === 'email')
          ?.map((m, idx) => ({ id: `email-${idx}`, value: m.value, isPrimary: m.is_primary || false })) || [],
        phones: appleContact.methods
          ?.filter(m => m.method_type === 'phone')
          ?.map((m, idx) => ({ id: `phone-${idx}`, value: m.value, isPrimary: m.is_primary || false })) || [],
        addresses: [],
        meetingIds: [],
        linkedinUrl: '',
        notes: ''
      };

      // Check for duplicates
      const deduplicationResult = await this.deduplicationService.checkForDuplicates(contactData);

      if (deduplicationResult.hasDuplicates && deduplicationResult.possibleDuplicates.length > 0) {
        // Handle conflict based on resolution strategy
        const localContactId = deduplicationResult.possibleDuplicates[0].id;

        if (options.conflictResolution === 'remote-wins') {
          // Update existing contact
          const existingContact = await this.contactService.getById(localContactId);
          if (existingContact.success && existingContact.data) {
            await this.updateLocalContact(existingContact.data, appleContact, options, result);
            result.updated++;
          }
        } else if (options.conflictResolution === 'manual') {
          // Record conflict for manual resolution
          await this.recordConflict(appleContact.id, parseInt(localContactId), contactData, result);
          result.conflicts++;
        }
        // For 'local-wins', do nothing (skip import)
      } else {
        // No duplicate, create new contact
        // Transform UnifiedContactFormData to Partial<Contact>
        const contactCreateData: Partial<Contact> = {
          first_name: contactData.firstName,
          last_name: contactData.lastName,
          company: contactData.company,
          job_title: contactData.jobTitle,
          notes: contactData.notes,
        };

        const createResult = await this.contactService.create(contactCreateData);
        if (createResult.success && createResult.data) {
          await this.updateSyncMapping(appleContact.id, parseInt(createResult.data.id));
          result.imported++;
        } else {
          result.errors.push(`Failed to create contact: ${createResult.error}`);
        }
      }
    } catch (error: any) {
      throw error;
    }
  }

  /**
   * Export contacts from PersonalFlow to Apple Contacts
   */
  async exportContacts(options: SyncOptions = { direction: 'export' }): Promise<ServiceResult<SyncResult>> {
    const startTime = Date.now();
    const result: SyncResult = {
      imported: 0,
      exported: 0,
      updated: 0,
      conflicts: 0,
      errors: [],
      duration: 0
    };

    try {
      // Check permission
      const status = await this.macContactsBridge.getStatus();
      if (!status.authorized) {
        return ServiceResultBuilder.error('Apple Contacts permission not granted');
      }

      // Get all local contacts
      const localContactsResult = await this.contactService.getAll();
      if (!localContactsResult.success || !localContactsResult.data) {
        return ServiceResultBuilder.error('Failed to retrieve local contacts');
      }

      const contactsToExport: MacContactRecord[] = [];

      for (const contact of localContactsResult.data) {
        // Check if contact already exists in Apple Contacts
        const mapping = await this.db.dbGet(
          'SELECT * FROM apple_sync_mapping WHERE local_contact_id = ?',
          [contact.id]
        );

        if (mapping) {
          // Update existing Apple Contact
          const appleRecord = this.convertToAppleFormat(contact);
          const updateResult = await this.macContactsBridge.update(mapping.apple_contact_id, appleRecord);
          if (updateResult) {
            result.updated++;
          } else {
            result.errors.push(`Failed to update Apple Contact for ${contact.id}`);
          }
        } else {
          // Prepare for bulk export
          contactsToExport.push(this.convertToAppleFormat(contact));
        }
      }

      // Bulk export new contacts
      if (contactsToExport.length > 0) {
        const exportResult = await this.macContactsBridge.bulkExport(contactsToExport);
        result.exported = exportResult.exported;
        if (exportResult.errors) {
          result.errors.push(...exportResult.errors);
        }
      }

      result.duration = Date.now() - startTime;
      return ServiceResultBuilder.success(result);

    } catch (error: any) {
      result.duration = Date.now() - startTime;
      if (result.exported > 0 || result.updated > 0) {
        result.errors.push(error.message || 'Export partially failed');
        return ServiceResultBuilder.success(result);
      } else {
        return ServiceResultBuilder.error(`Export failed: ${error.message}`);
      }
    }
  }

  /**
   * Two-way synchronization
   */
  async syncContacts(options: SyncOptions = { direction: 'two-way' }): Promise<ServiceResult<SyncResult>> {
    const startTime = Date.now();
    const result: SyncResult = {
      imported: 0,
      exported: 0,
      updated: 0,
      conflicts: 0,
      errors: [],
      duration: 0
    };

    try {
      // Get changes since last sync
      const changes = await this.macContactsBridge.getChanges(this.syncState.lastSyncToken);

      // Process incoming changes
      if (changes.contacts.length > 0) {
        for (const appleContact of changes.contacts) {
          const mapping = await this.db.dbGet(
            'SELECT * FROM apple_sync_mapping WHERE apple_contact_id = ?',
            [appleContact.id]
          );

          if (mapping) {
            // Update existing local contact
            const localContact = await this.contactService.getById(mapping.local_contact_id);
            if (localContact.success && localContact.data) {
              await this.updateLocalContact(localContact.data, appleContact, options, result);
              result.updated++;
            }
          } else {
            // Import new Apple Contact
            await this.processImportedContact(appleContact, options, result);
          }
        }
      }

      // Process deletions
      for (const deletedId of changes.deletes) {
        const mapping = await this.db.dbGet(
          'SELECT * FROM apple_sync_mapping WHERE apple_contact_id = ?',
          [deletedId]
        );

        if (mapping) {
          // Delete local contact
          await this.contactService.delete(mapping.local_contact_id);
          await this.db.dbRun(
            'DELETE FROM apple_sync_mapping WHERE apple_contact_id = ?',
            [deletedId]
          );
        }
      }

      // Export local changes
      const exportResult = await this.exportContacts(options);
      if (exportResult.success && exportResult.data) {
        result.exported = exportResult.data.exported;
        result.updated += exportResult.data.updated;
        result.errors.push(...exportResult.data.errors);
      }

      // Update sync token
      if (changes.nextToken) {
        this.syncState.lastSyncToken = changes.nextToken;
        this.syncState.lastSyncTime = new Date();
        await this.saveSyncState();
      }

      result.duration = Date.now() - startTime;
      return ServiceResultBuilder.success(result);

    } catch (error: any) {
      result.duration = Date.now() - startTime;
      return ServiceResultBuilder.error(`Sync failed: ${error.message}`);
    }
  }

  /**
   * Convert PersonalFlow contact to Apple Contact format
   */
  private convertToAppleFormat(contact: Contact): MacContactRecord {
    const methods: MacContactRecord['methods'] = [];

    // Add emails
    if (contact.email && contact.email !== null) {
      methods.push({
        method_type: 'email',
        value: contact.email,
        is_primary: true
      });
    }

    // Add phones
    if (contact.phone && contact.phone !== null) {
      methods.push({
        method_type: 'phone',
        value: contact.phone,
        is_primary: true
      });
    }

    return {
      id: `pf-${contact.id}`,
      first_name: contact.first_name || undefined,
      last_name: contact.last_name || undefined,
      organization: contact.company || undefined,
      job_title: contact.job_title || undefined,
      methods
    };
  }

  /**
   * Update local contact with Apple Contact data
   */
  private async updateLocalContact(
    localContact: Contact,
    appleContact: MacContactRecord,
    options: SyncOptions,
    result: SyncResult
  ): Promise<void> {
    try {
      const updates: Partial<Contact> = {};

      // Determine which fields to update based on conflict resolution
      if (options.conflictResolution === 'remote-wins' || options.conflictResolution === 'newest') {
        if (appleContact.first_name !== localContact.first_name) {
          updates.first_name = appleContact.first_name;
        }
        if (appleContact.last_name !== localContact.last_name) {
          updates.last_name = appleContact.last_name;
        }
        if (appleContact.organization !== localContact.company) {
          updates.company = appleContact.organization;
        }
        if (appleContact.job_title !== localContact.job_title) {
          updates.job_title = appleContact.job_title;
        }
      }

      if (Object.keys(updates).length > 0) {
        await this.contactService.update(String(localContact.id), updates);
        await this.updateSyncMapping(appleContact.id, parseInt(localContact.id));
      }
    } catch (error: any) {
      result.errors.push(`Failed to update contact ${localContact.id}: ${error.message}`);
    }
  }

  /**
   * Record a sync conflict for manual resolution
   */
  private async recordConflict(
    appleContactId: string,
    localContactId: number,
    contactData: UnifiedContactFormData,
    result: SyncResult
  ): Promise<void> {
    try {
      await this.db.dbRun(
        `INSERT INTO apple_sync_conflicts
         (apple_contact_id, local_contact_id, field, local_value, remote_value, resolved)
         VALUES (?, ?, ?, ?, ?, 0)`,
        [
          appleContactId,
          localContactId,
          'full_contact',
          JSON.stringify(await this.contactService.getById(String(localContactId))),
          JSON.stringify(contactData)
        ]
      );
    } catch (error: any) {
      result.errors.push(`Failed to record conflict: ${error.message}`);
    }
  }

  /**
   * Get unresolved sync conflicts
   */
  async getConflicts(): Promise<ServiceResult<SyncConflict[]>> {
    try {
      const conflicts = await this.db.dbAll(
        'SELECT * FROM apple_sync_conflicts WHERE resolved = 0'
      );

      return ServiceResultBuilder.success(conflicts as SyncConflict[]);
    } catch (error: any) {
      return ServiceResultBuilder.error(`Failed to retrieve conflicts: ${error.message}`);
    }
  }

  /**
   * Resolve a sync conflict
   */
  async resolveConflict(conflictId: string, resolution: 'local' | 'remote'): Promise<ServiceResult<void>> {
    try {
      await this.db.dbRun(
        `UPDATE apple_sync_conflicts
         SET resolved = 1, resolution = ?, resolved_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [resolution, conflictId]
      );

      return ServiceResultBuilder.success(undefined);
    } catch (error: any) {
      return ServiceResultBuilder.error(`Failed to resolve conflict: ${error.message}`);
    }
  }

  /**
   * Update sync mapping between Apple and local contacts
   */
  private async updateSyncMapping(appleId: string, localId: number): Promise<void> {
    await this.db.dbRun(
      `INSERT OR REPLACE INTO apple_sync_mapping
       (apple_contact_id, local_contact_id, last_synced_at)
       VALUES (?, ?, CURRENT_TIMESTAMP)`,
      [appleId, localId]
    );
  }

  /**
   * Get current sync status
   */
  async getSyncStatus(): Promise<ServiceResult<SyncState>> {
    return ServiceResultBuilder.success(this.syncState);
  }
}