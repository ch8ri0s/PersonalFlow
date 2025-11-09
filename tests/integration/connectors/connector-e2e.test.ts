/**
 * Connector End-to-End Integration Tests
 * Tests the complete connector flow from registration to analytics
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { SettingsService } from '../../../src/services/kg/SettingsService';
import { DatabaseService } from '../../../src/services/DatabaseService';
import { connectorRegistry } from '../../../src/services/kg/integrations/connectors/ConnectorRegistry';
import { GmailConnector } from '../../../src/services/kg/integrations/connectors/GmailConnector';
import { LinkedInConnector } from '../../../src/services/kg/integrations/connectors/LinkedInConnector';
import { ConnectorAnalyticsService } from '../../../src/services/kg/integrations/connectors/ConnectorAnalyticsService';

describe('Connector End-to-End Integration', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let settingsService: SettingsService;
  let analyticsService: ConnectorAnalyticsService;
  let gmailConnector: GmailConnector;
  let linkedInConnector: LinkedInConnector;

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Apply Knowledge Graph schema
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties JSON,
        embedding BLOB,
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties JSON,
        confidence REAL DEFAULT 1.0,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );

      CREATE TABLE observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        property_name TEXT NOT NULL,
        property_value TEXT,
        observed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        source TEXT,
        confidence REAL DEFAULT 1.0,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );
    `);

    // Initialize services
    dbService = new DatabaseService(db);
    entityService = new EntityService(dbService);
    settingsService = new SettingsService(dbService);
    analyticsService = new ConnectorAnalyticsService(dbService);

    await entityService.initialize();
    await settingsService.initialize();
    await analyticsService.initialize();

    // Initialize connectors
    gmailConnector = new GmailConnector(entityService, settingsService);
    linkedInConnector = new LinkedInConnector(entityService, settingsService);

    // Clear registry
    connectorRegistry['connectors'].clear();
  });

  afterEach(() => {
    db.close();
  });

  describe('Connector Registration', () => {
    it('should register Gmail connector successfully', () => {
      connectorRegistry.register(gmailConnector);

      const connector = connectorRegistry.getConnector('gmail');
      expect(connector).toBeDefined();
      expect(connector?.metadata.name).toBe('gmail');
      expect(connector?.metadata.displayName).toBe('Gmail');
    });

    it('should register LinkedIn connector successfully', () => {
      connectorRegistry.register(linkedInConnector);

      const connector = connectorRegistry.getConnector('linkedin');
      expect(connector).toBeDefined();
      expect(connector?.metadata.name).toBe('linkedin');
      expect(connector?.metadata.displayName).toBe('LinkedIn');
    });

    it('should list all registered connectors', () => {
      connectorRegistry.register(gmailConnector);
      connectorRegistry.register(linkedInConnector);

      const connectors = connectorRegistry.listConnectors();
      expect(connectors).toHaveLength(2);
      expect(connectors.map(c => c.name)).toContain('gmail');
      expect(connectors.map(c => c.name)).toContain('linkedin');
    });

    it('should get registry statistics', () => {
      connectorRegistry.register(gmailConnector);
      connectorRegistry.register(linkedInConnector);

      const stats = connectorRegistry.getStats();
      expect(stats.totalConnectors).toBe(2);
      expect(stats.bySourceType.email).toBe(1);
      expect(stats.bySourceType.social).toBe(1);
    });

    it('should filter connectors by source type', () => {
      connectorRegistry.register(gmailConnector);
      connectorRegistry.register(linkedInConnector);

      const emailConnectors = connectorRegistry.listConnectorsByType('email');
      expect(emailConnectors).toHaveLength(1);
      expect(emailConnectors[0].name).toBe('gmail');

      const socialConnectors = connectorRegistry.listConnectorsByType('social');
      expect(socialConnectors).toHaveLength(1);
      expect(socialConnectors[0].name).toBe('linkedin');
    });
  });

  describe('Connector Configuration Validation', () => {
    beforeEach(() => {
      connectorRegistry.register(gmailConnector);
      connectorRegistry.register(linkedInConnector);
    });

    it('should validate correct Gmail configuration', async () => {
      const config = {
        connectorName: 'gmail',
        credentials: {
          client_id: 'test-client-id',
          client_secret: 'test-secret',
          redirect_uri: 'http://localhost:3000/callback',
        },
      };

      const result = await connectorRegistry.validateConfig(config);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject invalid Gmail configuration', async () => {
      const config = {
        connectorName: 'gmail',
        credentials: {
          client_id: '',
          client_secret: 'test-secret',
        },
      };

      const result = await connectorRegistry.validateConfig(config);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('should validate correct LinkedIn configuration', async () => {
      const config = {
        connectorName: 'linkedin',
        credentials: {
          client_id: 'test-client-id',
          client_secret: 'test-secret',
          redirect_uri: 'http://localhost:3000/callback',
        },
      };

      const result = await connectorRegistry.validateConfig(config);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe('Analytics Integration', () => {
    beforeEach(() => {
      connectorRegistry.register(gmailConnector);
      connectorRegistry.register(linkedInConnector);
    });

    it('should record successful sync event', async () => {
      await analyticsService.recordSync({
        connectorName: 'gmail',
        integrationId: 'gmail-test',
        syncType: 'manual',
        startTime: new Date(Date.now() - 2000),
        endTime: new Date(),
        success: true,
        itemCount: 10,
        dataVolume: 1024,
        responseTime: 2000,
      });

      const analytics = await analyticsService.getAnalytics('gmail');
      expect(analytics.totalSyncs).toBe(1);
      expect(analytics.successfulSyncs).toBe(1);
      expect(analytics.failedSyncs).toBe(0);
      expect(analytics.successRate).toBe(1.0);
    });

    it('should record failed sync event', async () => {
      await analyticsService.recordSync({
        connectorName: 'gmail',
        integrationId: 'gmail-test',
        syncType: 'manual',
        startTime: new Date(Date.now() - 2000),
        endTime: new Date(),
        success: false,
        itemCount: 0,
        dataVolume: 0,
        responseTime: 2000,
        error: 'Connection timeout',
      });

      const analytics = await analyticsService.getAnalytics('gmail');
      expect(analytics.totalSyncs).toBe(1);
      expect(analytics.successfulSyncs).toBe(0);
      expect(analytics.failedSyncs).toBe(1);
      expect(analytics.successRate).toBe(0);
    });

    it('should calculate health status based on sync history', async () => {
      // Record 8 successful syncs
      for (let i = 0; i < 8; i++) {
        await analyticsService.recordSync({
          connectorName: 'gmail',
          integrationId: 'gmail-test',
          syncType: 'automatic',
          startTime: new Date(Date.now() - 1000),
          endTime: new Date(),
          success: true,
          itemCount: 5,
          dataVolume: 512,
          responseTime: 1000,
        });
      }

      // Record 2 failed syncs
      for (let i = 0; i < 2; i++) {
        await analyticsService.recordSync({
          connectorName: 'gmail',
          integrationId: 'gmail-test',
          syncType: 'automatic',
          startTime: new Date(Date.now() - 1000),
          endTime: new Date(),
          success: false,
          itemCount: 0,
          dataVolume: 0,
          responseTime: 1000,
          error: 'Rate limit exceeded',
        });
      }

      const health = await analyticsService.getHealth('gmail');
      expect(health.status).toBe('healthy'); // 80% success rate
      expect(health.errorRate).toBe(0.2);
      expect(health.uptime).toBe(0.8);
      expect(health.lastError).toBe('Rate limit exceeded');
    });

    it('should track analytics for multiple connectors independently', async () => {
      // Gmail syncs
      await analyticsService.recordSync({
        connectorName: 'gmail',
        integrationId: 'gmail-test',
        syncType: 'manual',
        startTime: new Date(Date.now() - 1500),
        endTime: new Date(),
        success: true,
        itemCount: 10,
        dataVolume: 1024,
        responseTime: 1500,
      });

      // LinkedIn syncs
      await analyticsService.recordSync({
        connectorName: 'linkedin',
        integrationId: 'linkedin-test',
        syncType: 'manual',
        startTime: new Date(Date.now() - 2500),
        endTime: new Date(),
        success: true,
        itemCount: 5,
        dataVolume: 512,
        responseTime: 2500,
      });

      const gmailAnalytics = await analyticsService.getAnalytics('gmail');
      const linkedInAnalytics = await analyticsService.getAnalytics('linkedin');

      expect(gmailAnalytics.totalSyncs).toBe(1);
      expect(gmailAnalytics.avgResponseTime).toBe(1500);
      expect(gmailAnalytics.totalDataVolume).toBe(1024);

      expect(linkedInAnalytics.totalSyncs).toBe(1);
      expect(linkedInAnalytics.avgResponseTime).toBe(2500);
      expect(linkedInAnalytics.totalDataVolume).toBe(512);
    });

    it('should get recent syncs history', async () => {
      // Record multiple syncs
      for (let i = 0; i < 5; i++) {
        await analyticsService.recordSync({
          connectorName: 'gmail',
          integrationId: 'gmail-test',
          syncType: 'automatic',
          startTime: new Date(Date.now() - 1000 * i),
          endTime: new Date(Date.now() - 500 * i),
          success: i % 2 === 0, // Alternate success/failure
          itemCount: i * 2,
          dataVolume: i * 256,
          responseTime: 500,
        });
      }

      const recentSyncs = await analyticsService.getRecentSyncs('gmail', 3);
      expect(recentSyncs).toHaveLength(3);
      expect(recentSyncs[0].success).toBe(true); // Most recent
    });

    it('should calculate performance trends over time', async () => {
      const now = Date.now();

      // Record syncs over 3 days
      for (let day = 0; day < 3; day++) {
        for (let i = 0; i < 3; i++) {
          await analyticsService.recordSync({
            connectorName: 'gmail',
            integrationId: 'gmail-test',
            syncType: 'automatic',
            startTime: new Date(now - (day * 24 * 60 * 60 * 1000) - 1000),
            endTime: new Date(now - (day * 24 * 60 * 60 * 1000)),
            success: true,
            itemCount: 10,
            dataVolume: 1024,
            responseTime: 1000 + (day * 100), // Increasing response time
          });
        }
      }

      const trends = await analyticsService.getPerformanceTrends('gmail', 7);
      expect(trends.length).toBeGreaterThan(0);

      // Should show trend over the days
      const firstDay = trends[0];
      expect(firstDay.avgResponseTime).toBeGreaterThan(0);
      expect(firstDay.totalSyncs).toBe(3);
    });
  });

  describe('Complete Workflow', () => {
    it('should support complete connector lifecycle', async () => {
      // 1. Register connectors
      connectorRegistry.register(gmailConnector);
      connectorRegistry.register(linkedInConnector);

      // 2. Validate configuration
      const config = {
        connectorName: 'gmail',
        credentials: {
          client_id: 'test-id',
          client_secret: 'test-secret',
          redirect_uri: 'http://localhost:3000/callback',
        },
      };

      const validation = await connectorRegistry.validateConfig(config);
      expect(validation.valid).toBe(true);

      // 3. Record sync events
      await analyticsService.recordSync({
        connectorName: 'gmail',
        integrationId: 'gmail-integration',
        syncType: 'manual',
        startTime: new Date(Date.now() - 1500),
        endTime: new Date(),
        success: true,
        itemCount: 15,
        dataVolume: 2048,
        responseTime: 1500,
      });

      // 4. Verify analytics
      const analytics = await analyticsService.getAnalytics('gmail');
      expect(analytics.totalSyncs).toBe(1);
      expect(analytics.successRate).toBe(1.0);

      // 5. Check health
      const health = await analyticsService.getHealth('gmail');
      expect(health.status).toBe('healthy');

      // 6. Get all analytics
      const allAnalytics = await analyticsService.getAllAnalytics();
      expect(allAnalytics.has('gmail')).toBe(true);
    });
  });

  describe('Data Cleanup', () => {
    it('should cleanup old analytics data', async () => {
      const now = Date.now();
      const oldDate = now - (100 * 24 * 60 * 60 * 1000); // 100 days ago

      // Record old sync
      await analyticsService.recordSync({
        connectorName: 'gmail',
        integrationId: 'gmail-test',
        syncType: 'automatic',
        startTime: new Date(oldDate - 1000),
        endTime: new Date(oldDate),
        success: true,
        itemCount: 10,
        dataVolume: 1024,
        responseTime: 1000,
      });

      // Record recent sync
      await analyticsService.recordSync({
        connectorName: 'gmail',
        integrationId: 'gmail-test',
        syncType: 'automatic',
        startTime: new Date(now - 1000),
        endTime: new Date(now),
        success: true,
        itemCount: 10,
        dataVolume: 1024,
        responseTime: 1000,
      });

      // Cleanup data older than 90 days
      const deletedCount = await analyticsService.cleanupOldData(90);
      expect(deletedCount).toBe(1);

      // Recent data should still exist
      const analytics = await analyticsService.getAnalytics('gmail');
      expect(analytics.totalSyncs).toBe(1); // Only recent sync remains
    });
  });
});
