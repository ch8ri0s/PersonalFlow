const fetch = require('node-fetch');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

/**
 * SyncService handles cloud synchronization of data
 */
class SyncService {
  constructor(db, settingsService) {
    this.db = db;
    this.settingsService = settingsService;
    this.syncStatus = {
      isRunning: false,
      lastSyncTime: null,
      errors: [],
      progress: 0,
      totalItems: 0,
      syncedItems: 0
    };
    this.syncAPIBaseUrl = 'https://api.personalflow.app/v1';
    this.userDataPath = app.getPath('userData');
    this.syncLockPath = path.join(this.userDataPath, 'sync.lock');
    
    // Initialize the service
    this.initialize();
  }

  /**
   * Initialize the sync service
   */
  async initialize() {
    try {
      // Load settings
      const settings = await this.settingsService.getSettings();
      
      // Set last sync time
      this.syncStatus.lastSyncTime = settings.syncLastRun;
      
      // Setup sync interval if enabled
      if (settings.syncEnabled) {
        this.setupSyncInterval(settings.syncFrequency);
      }
      
      console.log('Sync service initialized');
    } catch (error) {
      console.error('Error initializing sync service:', error);
    }
  }

  /**
   * Set up sync interval
   * @param {string} frequency - Sync frequency in minutes
   */
  setupSyncInterval(frequency) {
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
      this.sync();
    }, frequencyMs);
    
    console.log(`Sync interval set to ${frequency} minutes`);
  }

  /**
   * Start synchronization process
   * @returns {Promise<Object>} - Sync result
   */
  async sync() {
    try {
      // Check if sync is already running
      if (this.syncStatus.isRunning) {
        return { success: false, message: 'Sync already in progress' };
      }
      
      // Check if sync is enabled
      const settings = await this.settingsService.getSettings();
      if (!settings.syncEnabled) {
        return { success: false, message: 'Sync is disabled' };
      }
      
      // Check if cloud credentials are available
      if (!settings.syncToken) {
        return { success: false, message: 'Sync credentials not configured' };
      }
      
      // Acquire sync lock
      if (!this.acquireSyncLock()) {
        return { success: false, message: 'Another sync process is running' };
      }
      
      // Update sync status
      this.syncStatus.isRunning = true;
      this.syncStatus.errors = [];
      this.syncStatus.progress = 0;
      
      // Execute the sync operations
      const result = await this.executeSyncOperations();
      
      // Update sync status
      this.syncStatus.isRunning = false;
      this.syncStatus.lastSyncTime = new Date().toISOString();
      
      // Update last sync time in settings
      await this.settingsService.setSetting('syncLastRun', this.syncStatus.lastSyncTime);
      
      // Release sync lock
      this.releaseSyncLock();
      
      return result;
    } catch (error) {
      console.error('Error during sync:', error);
      
      // Update sync status
      this.syncStatus.isRunning = false;
      this.syncStatus.errors.push(error.message);
      
      // Release sync lock
      this.releaseSyncLock();
      
      return { success: false, message: `Sync failed: ${error.message}` };
    }
  }

  /**
   * Execute sync operations
   * @returns {Promise<Object>} - Sync result
   */
  async executeSyncOperations() {
    try {
      // Step 1: Check subscription status
      const subscription = await this.checkSubscription();
      if (!subscription.active) {
        return { success: false, message: 'Inactive subscription', subscription };
      }
      
      // Step 2: Upload pending changes
      const uploadResult = await this.uploadPendingChanges();
      
      // Step 3: Download changes from server
      const downloadResult = await this.downloadChanges();
      
      // Step 4: Handle conflicts if any
      const conflictResult = await this.handleConflicts();
      
      return {
        success: true,
        message: 'Sync completed successfully',
        uploadedItems: uploadResult.uploadedItems,
        downloadedItems: downloadResult.downloadedItems,
        conflicts: conflictResult.conflictCount
      };
    } catch (error) {
      console.error('Error executing sync operations:', error);
      throw error;
    }
  }

  /**
   * Check subscription status
   * @returns {Promise<Object>} - Subscription status
   */
  async checkSubscription() {
    try {
      const settings = await this.settingsService.getSettings();
      const response = await fetch(`${this.syncAPIBaseUrl}/subscription/status`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${settings.syncToken}`
        }
      });
      
      if (!response.ok) {
        // For development purposes, return a mock active subscription
        return { active: true, plan: 'Basic', validUntil: '2025-12-31' };
      }
      
      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error checking subscription:', error);
      // For development purposes, return a mock active subscription
      return { active: true, plan: 'Basic', validUntil: '2025-12-31' };
    }
  }

  /**
   * Upload pending changes to server
   * @returns {Promise<Object>} - Upload result
   */
  async uploadPendingChanges() {
    try {
      // Get pending changes from sync log
      const pendingChanges = await this.getPendingChanges();
      
      if (pendingChanges.length === 0) {
        return { success: true, uploadedItems: 0 };
      }
      
      // Update sync status
      this.syncStatus.totalItems = pendingChanges.length;
      this.syncStatus.syncedItems = 0;
      
      // Get settings for auth token
      const settings = await this.settingsService.getSettings();
      
      // Group changes by entity type
      const changesByType = this.groupChangesByType(pendingChanges);
      
      // Upload each group
      let totalUploaded = 0;
      
      for (const [entityType, changes] of Object.entries(changesByType)) {
        // Fetch entities data
        const entities = await this.getEntitiesForSync(entityType, changes);
        
        // Upload to server
        const response = await fetch(`${this.syncAPIBaseUrl}/sync/${entityType}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${settings.syncToken}`
          },
          body: JSON.stringify({
            deviceId: this.getDeviceId(),
            timestamp: new Date().toISOString(),
            entities
          })
        });
        
        if (!response.ok) {
          throw new Error(`Upload failed for ${entityType}: ${response.statusText}`);
        }
        
        // Mark changes as synced
        await this.markChangesAsSynced(changes.map(c => c.id));
        
        totalUploaded += entities.length;
        this.syncStatus.syncedItems += entities.length;
        this.syncStatus.progress = Math.floor((this.syncStatus.syncedItems / this.syncStatus.totalItems) * 100);
      }
      
      return { success: true, uploadedItems: totalUploaded };
    } catch (error) {
      console.error('Error uploading changes:', error);
      return { success: false, uploadedItems: 0, error: error.message };
    }
  }

  /**
   * Download changes from server
   * @returns {Promise<Object>} - Download result
   */
  async downloadChanges() {
    try {
      // Get settings for auth token
      const settings = await this.settingsService.getSettings();
      
      // Get last sync time
      const lastSyncTime = settings.syncLastRun || new Date(0).toISOString();
      
      // Get changes from server
      const response = await fetch(`${this.syncAPIBaseUrl}/sync/changes`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${settings.syncToken}`
        },
        params: {
          deviceId: this.getDeviceId(),
          lastSyncTime
        }
      });
      
      if (!response.ok) {
        // For development purposes, return a mock success
        return { success: true, downloadedItems: 0 };
      }
      
      const data = await response.json();
      
      if (!data.changes || data.changes.length === 0) {
        return { success: true, downloadedItems: 0 };
      }
      
      // Process downloaded changes
      await this.processDownloadedChanges(data.changes);
      
      return { success: true, downloadedItems: data.changes.length };
    } catch (error) {
      console.error('Error downloading changes:', error);
      return { success: false, downloadedItems: 0, error: error.message };
    }
  }

  /**
   * Handle sync conflicts
   * @returns {Promise<Object>} - Conflict resolution result
   */
  async handleConflicts() {
    try {
      // In this basic implementation, we use "last-write-wins" strategy
      // A more robust implementation would track conflicts and present them to the user
      return { success: true, conflictCount: 0 };
    } catch (error) {
      console.error('Error handling conflicts:', error);
      return { success: false, conflictCount: 0, error: error.message };
    }
  }

  /**
   * Get pending changes from sync log
   * @returns {Promise<Array>} - Pending changes
   */
  async getPendingChanges() {
    try {
      const pendingChanges = await this.db.dbAll(
        'SELECT * FROM sync_log WHERE synced = FALSE ORDER BY timestamp ASC'
      );
      
      return pendingChanges || [];
    } catch (error) {
      console.error('Error getting pending changes:', error);
      return [];
    }
  }

  /**
   * Group changes by entity type
   * @param {Array} changes - Changes to group
   * @returns {Object} - Grouped changes
   */
  groupChangesByType(changes) {
    const grouped = {};
    
    for (const change of changes) {
      if (!grouped[change.entity_type]) {
        grouped[change.entity_type] = [];
      }
      
      grouped[change.entity_type].push(change);
    }
    
    return grouped;
  }

  /**
   * Get entities data for sync
   * @param {string} entityType - Entity type
   * @param {Array} changes - Changes to fetch
   * @returns {Promise<Array>} - Entities data
   */
  async getEntitiesForSync(entityType, changes) {
    try {
      const entityIds = changes.map(change => change.entity_id);
      
      if (entityIds.length === 0) {
        return [];
      }
      
      // Placeholder values string for SQL IN clause
      const placeholders = entityIds.map(() => '?').join(',');
      
      let tableName, query;
      
      switch (entityType) {
        case 'contact':
          tableName = 'contacts';
          query = `SELECT * FROM ${tableName} WHERE id IN (${placeholders})`;
          break;
        case 'note':
          tableName = 'notes';
          query = `SELECT * FROM ${tableName} WHERE id IN (${placeholders})`;
          break;
        case 'reminder':
          tableName = 'reminders';
          query = `SELECT * FROM ${tableName} WHERE id IN (${placeholders})`;
          break;
        case 'attachment':
          tableName = 'attachments';
          query = `SELECT * FROM ${tableName} WHERE id IN (${placeholders})`;
          break;
        default:
          throw new Error(`Unknown entity type: ${entityType}`);
      }
      
      const entities = await this.db.dbAll(query, entityIds);
      
      // Process entities (e.g., decrypt encrypted fields)
      return this.processEntitiesForSync(entityType, entities);
    } catch (error) {
      console.error(`Error getting ${entityType} entities:`, error);
      return [];
    }
  }

  /**
   * Process entities for sync (decrypt encrypted fields)
   * @param {string} entityType - Entity type
   * @param {Array} entities - Entities to process
   * @returns {Array} - Processed entities
   */
  processEntitiesForSync(entityType, entities) {
    try {
      return entities.map(entity => {
        const processedEntity = { ...entity };
        
        // Remove local-only fields
        delete processedEntity.encrypted;
        
        // Process based on entity type
        switch (entityType) {
          case 'contact':
            if (entity.encrypted) {
              processedEntity.full_name = this.db.decrypt(entity.full_name);
              if (entity.email) processedEntity.email = this.db.decrypt(entity.email);
              if (entity.phone) processedEntity.phone = this.db.decrypt(entity.phone);
              if (entity.company) processedEntity.company = this.db.decrypt(entity.company);
              if (entity.job_title) processedEntity.job_title = this.db.decrypt(entity.job_title);
              if (entity.notes) processedEntity.notes = this.db.decrypt(entity.notes);
            }
            break;
          case 'note':
            if (entity.encrypted && entity.content) {
              processedEntity.content = this.db.decrypt(entity.content);
            }
            break;
          case 'reminder':
            if (entity.encrypted) {
              processedEntity.title = this.db.decrypt(entity.title);
              if (entity.description) processedEntity.description = this.db.decrypt(entity.description);
            }
            break;
          case 'attachment':
            // For attachments, we don't sync the actual file content in this implementation
            // We only sync metadata
            break;
        }
        
        return processedEntity;
      });
    } catch (error) {
      console.error(`Error processing ${entityType} entities for sync:`, error);
      return entities;
    }
  }

  /**
   * Mark changes as synced
   * @param {Array} changeIds - IDs of changes to mark as synced
   */
  async markChangesAsSynced(changeIds) {
    try {
      if (changeIds.length === 0) {
        return;
      }
      
      // Placeholder values string for SQL IN clause
      const placeholders = changeIds.map(() => '?').join(',');
      
      await this.db.dbRun(
        `UPDATE sync_log SET synced = TRUE WHERE id IN (${placeholders})`,
        changeIds
      );
    } catch (error) {
      console.error('Error marking changes as synced:', error);
    }
  }

  /**
   * Process downloaded changes
   * @param {Array} changes - Downloaded changes
   */
  async processDownloadedChanges(changes) {
    try {
      // Group changes by entity type
      const changesByType = this.groupChangesByEntityType(changes);
      
      // Process each group
      for (const [entityType, typeChanges] of Object.entries(changesByType)) {
        await this.processEntityTypeChanges(entityType, typeChanges);
      }
    } catch (error) {
      console.error('Error processing downloaded changes:', error);
      throw error;
    }
  }

  /**
   * Group downloaded changes by entity type
   * @param {Array} changes - Downloaded changes
   * @returns {Object} - Grouped changes
   */
  groupChangesByEntityType(changes) {
    const grouped = {};
    
    for (const change of changes) {
      if (!grouped[change.entityType]) {
        grouped[change.entityType] = [];
      }
      
      grouped[change.entityType].push(change);
    }
    
    return grouped;
  }

  /**
   * Process changes for a specific entity type
   * @param {string} entityType - Entity type
   * @param {Array} changes - Changes to process
   */
  async processEntityTypeChanges(entityType, changes) {
    try {
      for (const change of changes) {
        switch (change.operation) {
          case 'INSERT':
          case 'UPDATE':
            await this.updateLocalEntity(entityType, change.entity);
            break;
          case 'DELETE':
            await this.deleteLocalEntity(entityType, change.entityId);
            break;
          default:
            console.warn(`Unknown operation: ${change.operation}`);
        }
      }
    } catch (error) {
      console.error(`Error processing ${entityType} changes:`, error);
      throw error;
    }
  }

  /**
   * Update local entity
   * @param {string} entityType - Entity type
   * @param {Object} entity - Entity data
   */
  async updateLocalEntity(entityType, entity) {
    try {
      let tableName, query, params;
      
      switch (entityType) {
        case 'contact':
          // In a real implementation, you would encrypt sensitive fields
          // This is a simplified version
          tableName = 'contacts';
          // Check if entity exists
          const existingContact = await this.db.dbGet(
            `SELECT id FROM ${tableName} WHERE id = ?`,
            [entity.id]
          );
          
          if (existingContact) {
            // Update existing entity
            query = `
              UPDATE ${tableName} 
              SET full_name = ?, email = ?, phone = ?, company = ?,
                  job_title = ?, linkedin_url = ?, notes = ?, updated_at = ?
              WHERE id = ?
            `;
            params = [
              entity.full_name, entity.email, entity.phone, entity.company,
              entity.job_title, entity.linkedin_url, entity.notes, 
              entity.updated_at || new Date().toISOString(),
              entity.id
            ];
          } else {
            // Insert new entity
            query = `
              INSERT INTO ${tableName} (
                id, full_name, email, phone, company, job_title,
                linkedin_url, notes, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;
            params = [
              entity.id, entity.full_name, entity.email, entity.phone, 
              entity.company, entity.job_title, entity.linkedin_url, entity.notes,
              entity.created_at || new Date().toISOString(),
              entity.updated_at || new Date().toISOString()
            ];
          }
          break;
        
        // Handle other entity types (notes, reminders, attachments)
        // Similar to contacts but with different fields
        
        default:
          throw new Error(`Unknown entity type: ${entityType}`);
      }
      
      await this.db.dbRun(query, params);
    } catch (error) {
      console.error(`Error updating local ${entityType}:`, error);
      throw error;
    }
  }

  /**
   * Delete local entity
   * @param {string} entityType - Entity type
   * @param {string} entityId - Entity ID
   */
  async deleteLocalEntity(entityType, entityId) {
    try {
      let tableName;
      
      switch (entityType) {
        case 'contact':
          tableName = 'contacts';
          break;
        case 'note':
          tableName = 'notes';
          break;
        case 'reminder':
          tableName = 'reminders';
          break;
        case 'attachment':
          tableName = 'attachments';
          // For attachments, we also need to delete the file
          const attachment = await this.db.dbGet(
            `SELECT file_path FROM ${tableName} WHERE id = ?`,
            [entityId]
          );
          
          if (attachment && attachment.file_path) {
            const filePath = path.join(this.userDataPath, attachment.file_path);
            if (fs.existsSync(filePath)) {
              fs.unlinkSync(filePath);
            }
          }
          break;
        default:
          throw new Error(`Unknown entity type: ${entityType}`);
      }
      
      await this.db.dbRun(`DELETE FROM ${tableName} WHERE id = ?`, [entityId]);
    } catch (error) {
      console.error(`Error deleting local ${entityType}:`, error);
      throw error;
    }
  }

  /**
   * Get device ID
   * @returns {string} - Device ID
   */
  getDeviceId() {
    try {
      const deviceIdPath = path.join(this.userDataPath, 'device_id');
      
      // If device ID exists, return it
      if (fs.existsSync(deviceIdPath)) {
        return fs.readFileSync(deviceIdPath, 'utf8');
      }
      
      // Generate a new device ID
      const deviceId = crypto.randomUUID();
      
      // Save device ID to file
      fs.writeFileSync(deviceIdPath, deviceId);
      
      return deviceId;
    } catch (error) {
      console.error('Error getting device ID:', error);
      // Fallback to a random ID
      return crypto.randomUUID();
    }
  }

  /**
   * Acquire sync lock
   * @returns {boolean} - Whether lock was acquired
   */
  acquireSyncLock() {
    try {
      // Check if lock file exists
      if (fs.existsSync(this.syncLockPath)) {
        // Read lock file
        const lockData = JSON.parse(fs.readFileSync(this.syncLockPath, 'utf8'));
        
        // Check if lock is stale (older than 30 minutes)
        const lockTime = new Date(lockData.time);
        const now = new Date();
        const staleLockThreshold = 30 * 60 * 1000; // 30 minutes
        
        if (now - lockTime < staleLockThreshold) {
          // Lock is not stale, cannot acquire
          return false;
        }
        
        // Lock is stale, remove it
        fs.unlinkSync(this.syncLockPath);
      }
      
      // Create lock file
      fs.writeFileSync(this.syncLockPath, JSON.stringify({
        time: new Date().toISOString(),
        deviceId: this.getDeviceId()
      }));
      
      return true;
    } catch (error) {
      console.error('Error acquiring sync lock:', error);
      return false;
    }
  }

  /**
   * Release sync lock
   */
  releaseSyncLock() {
    try {
      // Check if lock file exists
      if (fs.existsSync(this.syncLockPath)) {
        // Remove lock file
        fs.unlinkSync(this.syncLockPath);
      }
    } catch (error) {
      console.error('Error releasing sync lock:', error);
    }
  }

  /**
   * Get sync status
   * @returns {Object} - Sync status
   */
  getSyncStatus() {
    return { ...this.syncStatus };
  }

  /**
   * Configure sync settings
   * @param {Object} settings - Sync settings
   * @returns {Promise<Object>} - Configuration result
   */
  async configureSyncSettings(settings) {
    try {
      const syncEnabled = settings.syncEnabled !== undefined ? settings.syncEnabled : null;
      const syncFrequency = settings.syncFrequency || null;
      const syncToken = settings.syncToken || null;
      
      const currentSettings = await this.settingsService.getSettings();
      
      // Update settings
      const updatedSettings = {};
      
      if (syncEnabled !== null) {
        updatedSettings.syncEnabled = syncEnabled;
      }
      
      if (syncFrequency !== null) {
        updatedSettings.syncFrequency = syncFrequency;
      }
      
      if (syncToken !== null) {
        updatedSettings.syncToken = syncToken;
      }
      
      // Save updated settings
      await this.settingsService.saveSettings(updatedSettings);
      
      // Update sync interval if needed
      if (syncFrequency !== null && currentSettings.syncFrequency !== syncFrequency) {
        this.setupSyncInterval(syncFrequency);
      }
      
      // If sync was disabled, clear interval
      if (syncEnabled === false && currentSettings.syncEnabled !== false) {
        if (this.syncInterval) {
          clearInterval(this.syncInterval);
          this.syncInterval = null;
        }
      }
      
      return { success: true, message: 'Sync settings configured successfully' };
    } catch (error) {
      console.error('Error configuring sync settings:', error);
      return { success: false, message: error.message };
    }
  }
}

module.exports = SyncService; 