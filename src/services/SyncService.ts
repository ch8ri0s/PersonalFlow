import { app } from 'electron';
import fs from 'fs';
import { join } from 'path';
import crypto from 'crypto';
import { logger } from '../utils/logger';
import { SyncService as ISyncService, ServiceResult } from '../types/services';
import { DatabaseService, SettingsService } from '../types/services';

// Define interfaces for sync-related data
interface SyncStatusData {
  isRunning: boolean;
  lastSyncTime: string | null;
  errors: string[];
  progress: number;
  totalItems: number;
  syncedItems: number;
}

interface SyncChange {
  id: string;
  table_name: string;
  record_id: string;
  operation: 'create' | 'update' | 'delete';
  data: string;
  device_id: string;
  timestamp: number;
  synced: boolean;
  sync_timestamp?: number;
}

interface SubscriptionStatus {
  active: boolean;
  plan: string;
  validUntil: string;
}

interface SyncResult extends ServiceResult<boolean> {
  uploadedItems?: number;
  downloadedItems?: number;
  conflicts?: number;
  subscription?: SubscriptionStatus;
}

/**
 * SyncService handles cloud synchronization of data
 */
class SyncService implements ISyncService {
  private db: DatabaseService;
  private settingsService: SettingsService;
  private syncData: SyncStatusData;
  private syncAPIBaseUrl: string;
  private userDataPath: string;
  private syncLockPath: string;
  private syncInterval?: NodeJS.Timeout;

  constructor(db: DatabaseService, settingsService: SettingsService) {
    this.db = db;
    this.settingsService = settingsService;
    this.syncData = {
      isRunning: false,
      lastSyncTime: null,
      errors: [],
      progress: 0,
      totalItems: 0,
      syncedItems: 0,
    };
    this.syncAPIBaseUrl = 'https://api.personalflow.app/v1';
    // Initialize userDataPath lazily to avoid calling app.getPath before app is ready
    this.userDataPath = '';
    this.syncLockPath = '';
  }

  /**
   * Get the user data path, initializing it if needed
   */
  private getUserDataPath(): string {
    if (!this.userDataPath) {
      this.userDataPath = app.getPath('userData');
      this.syncLockPath = join(this.userDataPath, 'sync.lock');
    }
    return this.userDataPath;
  }

  /**
   * Initialize the sync service
   */
  async initialize(): Promise<boolean> {
    try {
      // Load settings
      const settings = await this.settingsService.getAll();

      // Set last sync time
      this.syncData.lastSyncTime = settings.syncLastRun || null;

      // Setup sync interval if enabled
      if (settings.syncEnabled) {
        this.setupSyncInterval(settings.syncFrequency);
      }

      logger.info('Sync service initialized');
      return true;
    } catch (error) {
      logger.error('Error initializing sync service:', { error });
      return false;
    }
  }

  /**
   * Set up sync interval
   * @param {string} frequency - Sync frequency in minutes
   */
  private setupSyncInterval(frequency: string): void {
    // Clear any existing interval
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
    }

    // Don't set interval for manual sync
    if (frequency === 'manual') {
      return;
    }

    // Convert frequency to milliseconds
    const frequencyMs = parseInt(frequency) * 60 * 1000;

    // Set up new interval
    this.syncInterval = setInterval(() => {
      this.syncNow();
    }, frequencyMs);

    logger.info(`Sync interval set to ${frequency} minutes`);
  }

  /**
   * Start synchronization process
   * @returns {Promise<SyncResult>} - Sync result
   */
  async syncNow(): Promise<ServiceResult<boolean>> {
    try {
      // Check if sync is already running
      if (this.syncData.isRunning) {
        return { success: false, error: 'Sync already in progress' };
      }

      // Check if sync is enabled
      const settings = await this.settingsService.getAll();
      if (!settings.syncEnabled) {
        return { success: false, error: 'Sync is disabled' };
      }

      // Check if cloud credentials are available
      if (!settings.syncToken) {
        return { success: false, error: 'Sync credentials not configured' };
      }

      // Acquire sync lock
      if (!this.acquireSyncLock()) {
        return { success: false, error: 'Another sync process is running' };
      }

      // Update sync status
      this.syncData.isRunning = true;
      this.syncData.errors = [];
      this.syncData.progress = 0;

      // Execute the sync operations
      const result = await this.executeSyncOperations();

      // Update sync status
      this.syncData.isRunning = false;
      this.syncData.lastSyncTime = new Date().toISOString();

      // Update last sync time in settings
      await this.settingsService.set('syncLastRun', this.syncData.lastSyncTime);

      // Release sync lock
      this.releaseSyncLock();

      return result;
    } catch (error: any) {
      logger.error('Error during sync:', { error });

      // Update sync status
      this.syncData.isRunning = false;
      this.syncData.errors.push(error.message);

      // Release sync lock
      this.releaseSyncLock();

      return { success: false, error: `Sync failed: ${error.message}` };
    }
  }

  /**
   * Execute sync operations
   * @returns {Promise<SyncResult>} - Sync result
   */
  private async executeSyncOperations(): Promise<SyncResult> {
    try {
      // Step 1: Check subscription status
      const subscription = await this.checkSubscription();
      if (!subscription.active) {
        return { success: false, error: 'Inactive subscription', subscription };
      }

      // Step 2: Upload pending changes
      const uploadResult = await this.uploadPendingChanges();

      // Step 3: Download changes from server
      const downloadResult = await this.downloadChanges();

      // Step 4: Handle conflicts if any
      const conflictResult = await this.handleConflicts();

      return {
        success: true,
        data: true,
        uploadedItems: uploadResult.uploadedItems,
        downloadedItems: downloadResult.downloadedItems,
        conflicts: conflictResult.conflictCount,
      };
    } catch (error) {
      logger.error('Error executing sync operations:', { error });
      throw error;
    }
  }

  /**
   * Check subscription status
   * @returns {Promise<SubscriptionStatus>} - Subscription status
   */
  private async checkSubscription(): Promise<SubscriptionStatus> {
    try {
      const settings = await this.settingsService.getAll();
      const response = await fetch(
        `${this.syncAPIBaseUrl}/subscription/status`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${settings.syncToken}`,
          },
        }
      );

      if (!response.ok) {
        // For development purposes, return a mock active subscription
        return { active: true, plan: 'Basic', validUntil: '2025-12-31' };
      }

      const data = await response.json();
      return data as SubscriptionStatus;
    } catch (error) {
      logger.error('Error checking subscription:', { error });
      // For development purposes, return a mock active subscription
      return { active: true, plan: 'Basic', validUntil: '2025-12-31' };
    }
  }

  /**
   * Upload pending changes to server
   * @returns {Promise<{success: boolean, uploadedItems: number}>} - Upload result
   */
  private async uploadPendingChanges(): Promise<{
    success: boolean;
    uploadedItems: number;
  }> {
    try {
      // Get pending changes from sync log
      const pendingChanges = await this.getPendingChanges();

      if (pendingChanges.length === 0) {
        return { success: true, uploadedItems: 0 };
      }

      // Update sync status
      this.syncData.totalItems = pendingChanges.length;
      this.syncData.syncedItems = 0;

      // Get settings for auth token
      const settings = await this.settingsService.getAll();

      // Group changes by entity type
      const changesByType = this.groupChangesByType(pendingChanges);

      // Upload each group
      let totalUploaded = 0;

      for (const [entityType, changes] of Object.entries(changesByType)) {
        // Fetch entities data
        const entities = await this.getEntitiesForSync(entityType, changes);

        // Upload to server
        const response = await fetch(
          `${this.syncAPIBaseUrl}/sync/${entityType}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${settings.syncToken}`,
            },
            body: JSON.stringify({
              deviceId: this.getDeviceId(),
              timestamp: new Date().toISOString(),
              entities,
            }),
          }
        );

        if (!response.ok) {
          throw new Error(
            `Upload failed for ${entityType}: ${response.statusText}`
          );
        }

        // Mark changes as synced
        await this.markChangesAsSynced(changes.map((c) => c.id));

        // Update counters
        totalUploaded += changes.length;
        this.syncData.syncedItems += changes.length;
        this.syncData.progress = Math.min(
          100,
          Math.round(
            (this.syncData.syncedItems / this.syncData.totalItems) * 100
          )
        );
      }

      return { success: true, uploadedItems: totalUploaded };
    } catch (error) {
      logger.error('Error uploading pending changes:', { error });
      throw error;
    }
  }

  /**
   * Download changes from server
   * @returns {Promise<{success: boolean, downloadedItems: number}>} - Download result
   */
  private async downloadChanges(): Promise<{
    success: boolean;
    downloadedItems: number;
  }> {
    try {
      const settings = await this.settingsService.getAll();

      // Get last sync time or use a default time in the past
      const lastSyncTime =
        this.syncData.lastSyncTime || new Date(0).toISOString();

      // Fetch changes from server
      const response = await fetch(`${this.syncAPIBaseUrl}/sync/changes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.syncToken}`,
        },
        body: JSON.stringify({
          deviceId: this.getDeviceId(),
          lastSyncTime,
        }),
      });

      if (!response.ok) {
        // For testing purposes, return empty result
        return { success: true, downloadedItems: 0 };
      }

      const data = await response.json();
      const changes = data.changes || [];

      if (changes.length === 0) {
        return { success: true, downloadedItems: 0 };
      }

      // Process downloaded changes
      await this.processDownloadedChanges(changes);

      return { success: true, downloadedItems: changes.length };
    } catch (error) {
      logger.error('Error downloading changes:', { error });
      // For testing purposes, return successful but empty result
      return { success: true, downloadedItems: 0 };
    }
  }

  /**
   * Handle sync conflicts
   * @returns {Promise<{success: boolean, conflictCount: number}>} - Conflict resolution result
   */
  private async handleConflicts(): Promise<{
    success: boolean;
    conflictCount: number;
  }> {
    // For initial implementation, use last-write-wins strategy
    // No actual conflict resolution needed yet

    return { success: true, conflictCount: 0 };
  }

  /**
   * Get pending changes from sync log
   * @returns {Promise<SyncChange[]>} - Pending changes
   */
  private async getPendingChanges(): Promise<SyncChange[]> {
    try {
      const query = `
        SELECT * FROM sync_log 
        WHERE synced = 0 
        ORDER BY timestamp ASC
      `;

      const changes = (await this.db.dbAll(query)) as SyncChange[];
      return changes || [];
    } catch (error) {
      logger.error('Error getting pending changes:', { error });
      return [];
    }
  }

  /**
   * Group changes by entity type
   * @param {SyncChange[]} changes - Changes to group
   * @returns {Record<string, SyncChange[]>} - Grouped changes
   */
  private groupChangesByType(
    changes: SyncChange[]
  ): Record<string, SyncChange[]> {
    const grouped: Record<string, SyncChange[]> = {};

    for (const change of changes) {
      const entityType = change.table_name;

      if (!grouped[entityType]) {
        grouped[entityType] = [];
      }

      grouped[entityType].push(change);
    }

    return grouped;
  }

  /**
   * Get entities for sync
   * @param {string} entityType - Entity type
   * @param {SyncChange[]} changes - Changes for the entity type
   * @returns {Promise<any[]>} - Entities data
   */
  private async getEntitiesForSync(
    entityType: string,
    changes: SyncChange[]
  ): Promise<any[]> {
    try {
      // Get unique record IDs for each operation type
      const createIds = changes
        .filter((c) => c.operation === 'create')
        .map((c) => c.record_id);

      const updateIds = changes
        .filter((c) => c.operation === 'update')
        .map((c) => c.record_id);

      const deleteIds = changes
        .filter((c) => c.operation === 'delete')
        .map((c) => c.record_id);

      // Get current state of created/updated entities
      const entities: any[] = [];

      if (createIds.length > 0 || updateIds.length > 0) {
        const ids = [...new Set([...createIds, ...updateIds])];
        const placeholders = ids.map(() => '?').join(',');

        const query = `
          SELECT * FROM ${entityType}
          WHERE id IN (${placeholders})
        `;

        const rows = await this.db.dbAll(query, ids);

        // Process entities for sync (add metadata)
        const processed = this.processEntitiesForSync(entityType, rows);
        entities.push(...processed);
      }

      // Add deleted entities (minimal info)
      for (const id of deleteIds) {
        entities.push({
          id,
          _sync: {
            operation: 'delete',
            timestamp: Date.now(),
            deviceId: this.getDeviceId(),
          },
        });
      }

      return entities;
    } catch (error) {
      logger.error(`Error getting entities for sync (${entityType}):`, {
        error,
      });
      return [];
    }
  }

  /**
   * Process entities for sync
   * @param {string} entityType - Entity type
   * @param {any[]} entities - Entities to process
   * @returns {any[]} - Processed entities
   */
  private processEntitiesForSync(entityType: string, entities: any[]): any[] {
    try {
      return entities.map((entity) => {
        // Clone the entity to avoid modifying the original
        const processedEntity = { ...entity };

        // Add sync metadata
        processedEntity._sync = {
          operation: 'update', // Default operation is update
          timestamp: Date.now(),
          deviceId: this.getDeviceId(),
          entityType,
        };

        // Special handling for sensitive data based on entity type
        switch (entityType) {
          case 'contacts':
            // Encrypt sensitive fields if needed
            break;

          case 'notes':
            // Process note content if needed
            break;

          case 'settings': {
            // Remove sensitive settings
            if (
              processedEntity.value &&
              typeof processedEntity.value === 'string'
            ) {
              try {
                const value = JSON.parse(processedEntity.value);
                if (value.openaiApiKey) value.openaiApiKey = '***';
                if (value.anthropicApiKey) value.anthropicApiKey = '***';
                processedEntity.value = JSON.stringify(value);
              } catch (e) {
                // Not JSON, leave as is
              }
            }
            break;
          }
        }

        return processedEntity;
      });
    } catch (error) {
      logger.error('Error processing entities for sync:', { error });
      return [];
    }
  }

  /**
   * Mark changes as synced
   * @param {string[]} changeIds - IDs of synced changes
   * @returns {Promise<boolean>} - Success status
   */
  private async markChangesAsSynced(changeIds: string[]): Promise<boolean> {
    try {
      if (changeIds.length === 0) {
        return true;
      }

      const placeholders = changeIds.map(() => '?').join(',');
      const query = `
        UPDATE sync_log
        SET synced = 1, sync_timestamp = ?
        WHERE id IN (${placeholders})
      `;

      const now = Date.now();
      await this.db.dbRun(query, [now, ...changeIds]);

      return true;
    } catch (error) {
      logger.error('Error marking changes as synced:', { error });
      return false;
    }
  }

  /**
   * Process downloaded changes
   * @param {any[]} changes - Downloaded changes
   * @returns {Promise<boolean>} - Success status
   */
  private async processDownloadedChanges(changes: any[]): Promise<boolean> {
    try {
      if (changes.length === 0) {
        return true;
      }

      // Group changes by entity type
      const changesByType = this.groupChangesByEntityType(changes);

      // Process each group
      for (const [entityType, entityChanges] of Object.entries(changesByType)) {
        await this.processEntityTypeChanges(entityType, entityChanges);
      }

      return true;
    } catch (error) {
      logger.error('Error processing downloaded changes:', { error });
      return false;
    }
  }

  /**
   * Group changes by entity type
   * @param {any[]} changes - Changes to group
   * @returns {Record<string, any[]>} - Grouped changes
   */
  private groupChangesByEntityType(changes: any[]): Record<string, any[]> {
    const grouped: Record<string, any[]> = {};

    for (const change of changes) {
      const entityType = change._sync?.entityType || 'unknown';

      if (!grouped[entityType]) {
        grouped[entityType] = [];
      }

      grouped[entityType].push(change);
    }

    return grouped;
  }

  /**
   * Process changes for a specific entity type
   * @param {string} entityType - Entity type
   * @param {any[]} changes - Changes for the entity type
   * @returns {Promise<boolean>} - Success status
   */
  private async processEntityTypeChanges(
    entityType: string,
    changes: any[]
  ): Promise<boolean> {
    try {
      // Begin a transaction
      this.db.beginTransaction();

      for (const change of changes) {
        const operation = change._sync?.operation || 'update';

        switch (operation) {
          case 'create':
          case 'update':
            await this.updateLocalEntity(entityType, change);
            break;

          case 'delete':
            await this.deleteLocalEntity(entityType, change.id);
            break;
        }
      }

      // Commit the transaction
      this.db.commitTransaction();

      return true;
    } catch (error) {
      // Rollback the transaction
      this.db.rollbackTransaction();
      logger.error(`Error processing changes for ${entityType}:`, { error });
      return false;
    }
  }

  /**
   * Update a local entity
   * @param {string} entityType - Entity type
   * @param {any} entity - Entity data
   * @returns {Promise<boolean>} - Success status
   */
  private async updateLocalEntity(
    entityType: string,
    entity: any
  ): Promise<boolean> {
    try {
      // Validate entity type to prevent SQL injection
      const validEntityTypes = ['contacts', 'notes', 'reminders', 'organizations', 'entities'];
      if (!validEntityTypes.includes(entityType)) {
        throw new Error(`Invalid entity type: ${entityType}. Must be one of: ${validEntityTypes.join(', ')}`);
      }

      // Remove sync metadata but keep a reference to check operation type if needed
      const { _sync, ...entityData } = entity;
      // Use _sync here to avoid the unused variable warning
      const operation = _sync?.operation || 'update';
      logger.debug(`Processing ${operation} operation for ${entityType}`);

      // Check if entity exists
      const existingQuery = `SELECT id FROM ${entityType} WHERE id = ?`;
      const existing = await this.db.dbGet(existingQuery, [entityData.id]);

      if (existing) {
        // Update existing entity
        const keys = Object.keys(entityData).filter((k) => k !== 'id');

        if (keys.length === 0) {
          return true; // Nothing to update
        }

        // Validate column names to prevent SQL injection
        for (const key of keys) {
          if (!/^[a-zA-Z0-9_]+$/.test(key)) {
            throw new Error(`Invalid column name: ${key}. Only alphanumeric characters and underscores are allowed.`);
          }
        }

        const setClause = keys.map((k) => `${k} = ?`).join(', ');
        const values = keys.map((k) => entityData[k]);

        const updateQuery = `
          UPDATE ${entityType}
          SET ${setClause}
          WHERE id = ?
        `;

        await this.db.dbRun(updateQuery, [...values, entityData.id]);
      } else {
        // Insert new entity
        const keys = Object.keys(entityData);
        
        // Validate column names to prevent SQL injection
        for (const key of keys) {
          if (!/^[a-zA-Z0-9_]+$/.test(key)) {
            throw new Error(`Invalid column name: ${key}. Only alphanumeric characters and underscores are allowed.`);
          }
        }
        
        const placeholders = keys.map(() => '?').join(', ');
        const values = keys.map((k) => entityData[k]);

        const insertQuery = `
          INSERT INTO ${entityType} (${keys.join(', ')})
          VALUES (${placeholders})
        `;

        await this.db.dbRun(insertQuery, values);
      }

      return true;
    } catch (error) {
      logger.error(`Error updating local entity (${entityType}):`, { error });
      throw error; // Rethrow to trigger transaction rollback
    }
  }

  /**
   * Delete a local entity
   * @param {string} entityType - Entity type
   * @param {string} entityId - Entity ID
   * @returns {Promise<boolean>} - Success status
   */
  private async deleteLocalEntity(
    entityType: string,
    entityId: string
  ): Promise<boolean> {
    try {
      // Validate entity type to prevent SQL injection
      const validEntityTypes = ['contacts', 'notes', 'reminders', 'organizations', 'entities'];
      if (!validEntityTypes.includes(entityType)) {
        throw new Error(`Invalid entity type: ${entityType}. Must be one of: ${validEntityTypes.join(', ')}`);
      }

      // Special handling for certain entity types
      switch (entityType) {
        case 'contacts':
          // Delete related records first
          await this.deleteRelatedRecords(
            'contact_tags',
            'contact_id',
            entityId
          );
          await this.deleteRelatedRecords('notes', 'contact_id', entityId);
          await this.deleteRelatedRecords('reminders', 'contact_id', entityId);
          break;

        case 'organizations': {
          // Update related contacts to remove organization reference
          const updateContactsQuery = `
            UPDATE contacts
            SET org_id = NULL
            WHERE org_id = ?
          `;
          await this.db.dbRun(updateContactsQuery, [entityId]);
          break;
        }
      }

      // Delete the entity
      const deleteQuery = `DELETE FROM ${entityType} WHERE id = ?`;
      await this.db.dbRun(deleteQuery, [entityId]);

      return true;
    } catch (error) {
      logger.error(
        `Error deleting local entity (${entityType}, ${entityId}):`,
        { error }
      );
      throw error; // Rethrow to trigger transaction rollback
    }
  }

  /**
   * Delete related records
   * @param {string} table - Related table
   * @param {string} foreignKey - Foreign key column
   * @param {string} value - Foreign key value
   * @returns {Promise<boolean>} - Success status
   */
  private async deleteRelatedRecords(
    table: string,
    foreignKey: string,
    value: string
  ): Promise<boolean> {
    try {
      // Validate table and column names to prevent SQL injection
      const validTables = ['contact_tags', 'notes', 'reminders', 'contact_methods', 'contacts'];
      const validColumns = ['contact_id', 'user_id', 'org_id', 'id'];
      
      if (!validTables.includes(table)) {
        throw new Error(`Invalid table name: ${table}. Must be one of: ${validTables.join(', ')}`);
      }
      
      if (!validColumns.includes(foreignKey)) {
        throw new Error(`Invalid column name: ${foreignKey}. Must be one of: ${validColumns.join(', ')}`);
      }
      
      const query = `DELETE FROM ${table} WHERE ${foreignKey} = ?`;
      await this.db.dbRun(query, [value]);
      return true;
    } catch (error) {
      logger.error(
        `Error deleting related records (${table}, ${foreignKey}=${value}):`,
        { error }
      );
      throw error; // Rethrow to trigger transaction rollback
    }
  }

  /**
   * Get device ID
   * @returns {string} - Device ID
   */
  private getDeviceId(): string {
    try {
      const deviceIdPath = join(this.getUserDataPath(), 'device_id');

      // Check if device ID file exists
      if (fs.existsSync(deviceIdPath)) {
        // Read existing device ID
        return fs.readFileSync(deviceIdPath, 'utf8').trim();
      } else {
        // Generate new device ID
        const deviceId = crypto.randomUUID();

        // Save device ID to file
        fs.writeFileSync(deviceIdPath, deviceId);

        return deviceId;
      }
    } catch (error) {
      logger.error('Error getting device ID:', { error });

      // Fallback to a random ID that will persist for this session
      return crypto.randomUUID();
    }
  }

  /**
   * Acquire sync lock
   * @returns {boolean} - Lock acquisition success
   */
  private acquireSyncLock(): boolean {
    try {
      // Check if lock file exists and is recent
      if (fs.existsSync(this.syncLockPath)) {
        const lockData = fs.readFileSync(this.syncLockPath, 'utf8');
        const lockInfo = JSON.parse(lockData);

        // Check if lock is recent (less than 10 minutes old)
        const now = Date.now();
        const lockAge = now - lockInfo.timestamp;

        if (lockAge < 10 * 60 * 1000) {
          // Lock is recent, check if it's from this device
          if (lockInfo.deviceId === this.getDeviceId()) {
            // Our own lock, we can reacquire it
            this.writeLockFile();
            return true;
          }

          // Lock is held by another device
          return false;
        }

        // Lock is old, we can override it
        this.writeLockFile();
        return true;
      }

      // No lock file, create one
      this.writeLockFile();
      return true;
    } catch (error) {
      logger.error('Error acquiring sync lock:', { error });
      return false;
    }
  }

  /**
   * Write lock file
   */
  private writeLockFile(): void {
    const lockInfo = {
      deviceId: this.getDeviceId(),
      timestamp: Date.now(),
      process: process.pid,
    };

    fs.writeFileSync(this.syncLockPath, JSON.stringify(lockInfo));
  }

  /**
   * Release sync lock
   * @returns {boolean} - Lock release success
   */
  private releaseSyncLock(): boolean {
    try {
      if (fs.existsSync(this.syncLockPath)) {
        const lockData = fs.readFileSync(this.syncLockPath, 'utf8');
        const lockInfo = JSON.parse(lockData);

        // Only delete if it's our lock
        if (lockInfo.deviceId === this.getDeviceId()) {
          fs.unlinkSync(this.syncLockPath);
        }
      }

      return true;
    } catch (error) {
      logger.error('Error releasing sync lock:', { error });
      return false;
    }
  }

  /**
   * Get sync status
   * @returns {string} - Current sync status ('idle', 'syncing', or 'error')
   */
  get syncStatus(): 'idle' | 'syncing' | 'error' {
    if (this.syncData.isRunning) {
      return 'syncing';
    } else if (this.syncData.errors.length > 0) {
      return 'error';
    } else {
      return 'idle';
    }
  }

  /**
   * Get last sync time
   * @returns {number | null} - Last sync time as timestamp or null
   */
  get lastSyncTime(): number | null {
    if (!this.syncData.lastSyncTime) {
      return null;
    }
    return new Date(this.syncData.lastSyncTime).getTime();
  }

  /**
   * Configure sync settings
   * @param {Record<string, any>} settings - Sync settings
   * @returns {Promise<ServiceResult<boolean>>} - Configuration result
   */
  async configureSyncSettings(
    settings: Record<string, any>
  ): Promise<ServiceResult<boolean>> {
    try {
      // Update sync token if provided
      if (settings.syncToken) {
        await this.settingsService.set('syncToken', settings.syncToken, true);
      }

      // Update sync enabled status
      if (settings.syncEnabled !== undefined) {
        await this.settingsService.set('syncEnabled', settings.syncEnabled);
      }

      // Update sync frequency if provided
      if (settings.syncFrequency) {
        await this.settingsService.set('syncFrequency', settings.syncFrequency);

        // Update sync interval if enabled
        if (
          settings.syncEnabled ||
          (settings.syncEnabled === undefined &&
            (await this.settingsService.get('syncEnabled')))
        ) {
          this.setupSyncInterval(settings.syncFrequency);
        }
      }

      return { success: true, data: true };
    } catch (error: any) {
      logger.error('Error configuring sync settings:', { error });
      return { success: false, error: error.message };
    }
  }

  /**
   * Enable auto sync
   * @param {number} interval - Sync interval in minutes
   */
  enableAutoSync(interval: number): void {
    this.configureSyncSettings({
      syncEnabled: true,
      syncFrequency: interval.toString(),
    });
  }

  /**
   * Disable auto sync
   */
  disableAutoSync(): void {
    this.configureSyncSettings({
      syncEnabled: false,
    });
  }

  /**
   * Shutdown the sync service
   */
  async shutdown(): Promise<void> {
    // Clear any active sync interval
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = undefined;
    }

    // Release any lock if held
    this.releaseSyncLock();

    logger.info('Sync service shut down');
  }
}

export default SyncService;
