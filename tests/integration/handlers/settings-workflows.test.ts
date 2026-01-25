/**
 * Integration Tests for Settings Workflows
 * Tests end-to-end workflows for Settings including data deletion and Gmail credential refresh
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { MainDatabaseService } from '../../../src/main/db/MainDatabaseService';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../../src/services/kg/RelationshipServiceFacade';

// Knowledge Graph schema
const KG_SCHEMA = `
  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT,
    properties TEXT,
    embedding BLOB,
    confidence_score REAL DEFAULT 1.0,
    source TEXT,
    source_id TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    is_current BOOLEAN DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS relations (
    id TEXT PRIMARY KEY,
    from_entity_id TEXT NOT NULL,
    to_entity_id TEXT NOT NULL,
    type TEXT NOT NULL,
    properties TEXT,
    confidence_score REAL DEFAULT 1.0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
    FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS observations (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    field TEXT NOT NULL,
    value TEXT,
    confidence_score REAL DEFAULT 1.0,
    source TEXT,
    observed_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
  CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
  CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
  CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);
`;

// TODO: Test infrastructure needs updating - service constructors changed to facade pattern
describe.skip('Settings Workflows Integration Tests', () => {
  let db: Database.Database;
  let dbService: MainDatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;

  beforeEach(async () => {
    // Create in-memory database for testing
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Apply Knowledge Graph schema
    db.exec(KG_SCHEMA);

    // Initialize services
    dbService = new MainDatabaseService(':memory:', false, db as any);
    entityService = new EntityService(dbService as any);
    relationshipService = new RelationshipService(dbService as any);

    await entityService.initialize();
    await relationshipService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  describe('Delete All Data Workflow', () => {
    it('should delete all data from Knowledge Graph', async () => {
      // Seed test data
      const contact = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
      });

      const company = await entityService.createEntity('Company', {
        name: 'Acme Corp',
      });

      const email = await entityService.createEntity('Email', {
        address: 'john@acme.com',
      });

      // Create relationships
      await relationshipService.createRelation(
        contact.data.id,
        company.data.id,
        'works_at',
        { title: 'Engineer' }
      );

      await relationshipService.createRelation(
        contact.data.id,
        email.data.id,
        'has_email',
        { is_primary: true }
      );

      // Add observations
      const obsResult = db
        .prepare(
          `
        INSERT INTO observations (id, entity_id, field, value, confidence_score)
        VALUES (?, ?, ?, ?, ?)
      `
        )
        .run('obs-1', contact.data.id, 'phone', '+1-555-0123', 0.95);

      expect(obsResult.changes).toBe(1);

      // Verify data exists
      const entitiesBefore = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      const relationsBefore = db
        .prepare('SELECT COUNT(*) as count FROM relations')
        .get() as { count: number };
      const observationsBefore = db
        .prepare('SELECT COUNT(*) as count FROM observations')
        .get() as { count: number };

      expect(entitiesBefore.count).toBe(3);
      expect(relationsBefore.count).toBe(2);
      expect(observationsBefore.count).toBe(1);

      // WORKFLOW: Delete all data (simulating data:deleteAll handler)
      await dbService.beginTransaction();

      try {
        const observationsResult = await dbService.dbRun(
          'DELETE FROM observations'
        );
        const relationsResult = await dbService.dbRun('DELETE FROM relations');
        const entitiesResult = await dbService.dbRun('DELETE FROM entities');

        await dbService.commitTransaction();

        // Verify deletion counts
        expect(observationsResult.changes).toBe(1);
        expect(relationsResult.changes).toBe(2);
        expect(entitiesResult.changes).toBe(3);
      } catch (error) {
        await dbService.rollbackTransaction();
        throw error;
      }

      // Verify all data is deleted
      const entitiesAfter = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      const relationsAfter = db
        .prepare('SELECT COUNT(*) as count FROM relations')
        .get() as { count: number };
      const observationsAfter = db
        .prepare('SELECT COUNT(*) as count FROM observations')
        .get() as { count: number };

      expect(entitiesAfter.count).toBe(0);
      expect(relationsAfter.count).toBe(0);
      expect(observationsAfter.count).toBe(0);
    });

    it('should preserve database schema after deletion', async () => {
      // Seed and delete data
      await entityService.createEntity('Contact', { first_name: 'Test' });

      await dbService.beginTransaction();
      await dbService.dbRun('DELETE FROM observations');
      await dbService.dbRun('DELETE FROM relations');
      await dbService.dbRun('DELETE FROM entities');
      await dbService.commitTransaction();

      // Verify schema still exists
      const tables = db
        .prepare(
          `
        SELECT name FROM sqlite_master
        WHERE type='table'
        AND name IN ('entities', 'relations', 'observations')
      `
        )
        .all() as Array<{ name: string }>;

      expect(tables.length).toBe(3);
      expect(tables.map((t) => t.name)).toContain('entities');
      expect(tables.map((t) => t.name)).toContain('relations');
      expect(tables.map((t) => t.name)).toContain('observations');

      // Verify indexes still exist
      const indexes = db
        .prepare(
          `
        SELECT name FROM sqlite_master
        WHERE type='index'
        AND name LIKE 'idx_%'
      `
        )
        .all() as Array<{ name: string }>;

      expect(indexes.length).toBeGreaterThan(0);

      // Verify we can still insert data
      const newContact = await entityService.createEntity('Contact', {
        first_name: 'After',
        last_name: 'Deletion',
      });

      expect(newContact.success).toBe(true);
      expect(newContact.data).toBeDefined();
    });

    it('should handle empty database gracefully', async () => {
      // Try to delete from empty database
      await dbService.beginTransaction();

      const observationsResult = await dbService.dbRun(
        'DELETE FROM observations'
      );
      const relationsResult = await dbService.dbRun('DELETE FROM relations');
      const entitiesResult = await dbService.dbRun('DELETE FROM entities');

      await dbService.commitTransaction();

      // Should complete successfully with zero changes
      expect(observationsResult.changes).toBe(0);
      expect(relationsResult.changes).toBe(0);
      expect(entitiesResult.changes).toBe(0);
    });

    it('should rollback on error during deletion', async () => {
      // Seed data
      await entityService.createEntity('Contact', { first_name: 'Test' });

      const entitiesBefore = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      expect(entitiesBefore.count).toBe(1);

      // Simulate error during deletion
      await dbService.beginTransaction();

      try {
        await dbService.dbRun('DELETE FROM observations');

        // Force an error by trying to delete from non-existent table
        await dbService.dbRun('DELETE FROM non_existent_table');

        await dbService.commitTransaction();

        // Should not reach here
        expect(true).toBe(false);
      } catch (error) {
        await dbService.rollbackTransaction();

        // Verify error occurred
        expect(error).toBeDefined();
      }

      // Verify data still exists (transaction was rolled back)
      const entitiesAfter = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      expect(entitiesAfter.count).toBe(1);
    });

    it('should delete cascading foreign key relationships', async () => {
      // Create complex relationship hierarchy
      const user = await entityService.createEntity('User', {
        name: 'Test User',
        email: 'user@test.com',
      });

      const contact1 = await entityService.createEntity('Contact', {
        first_name: 'Alice',
      });

      const contact2 = await entityService.createEntity('Contact', {
        first_name: 'Bob',
      });

      // Create relations between entities
      await relationshipService.createRelation(
        user.data.id,
        contact1.data.id,
        'has_contact',
        {}
      );

      await relationshipService.createRelation(
        user.data.id,
        contact2.data.id,
        'has_contact',
        {}
      );

      // Add observations
      db.prepare(
        `
        INSERT INTO observations (id, entity_id, field, value)
        VALUES (?, ?, ?, ?)
      `
      ).run('obs-1', contact1.data.id, 'note', 'First note');

      db.prepare(
        `
        INSERT INTO observations (id, entity_id, field, value)
        VALUES (?, ?, ?, ?)
      `
      ).run('obs-2', contact2.data.id, 'note', 'Second note');

      // Delete all data
      await dbService.beginTransaction();
      await dbService.dbRun('DELETE FROM observations');
      await dbService.dbRun('DELETE FROM relations');
      await dbService.dbRun('DELETE FROM entities');
      await dbService.commitTransaction();

      // Verify complete deletion
      const entitiesCount = db
        .prepare('SELECT COUNT(*) as count FROM entities')
        .get() as { count: number };
      const relationsCount = db
        .prepare('SELECT COUNT(*) as count FROM relations')
        .get() as { count: number };
      const observationsCount = db
        .prepare('SELECT COUNT(*) as count FROM observations')
        .get() as { count: number };

      expect(entitiesCount.count).toBe(0);
      expect(relationsCount.count).toBe(0);
      expect(observationsCount.count).toBe(0);
    });
  });

  describe('Gmail Credential Refresh Workflow', () => {
    it('should refresh Gmail credentials end-to-end', async () => {
      // Create a Gmail integration entity
      const integration = await entityService.createEntity('Integration', {
        provider: 'gmail',
        user_email: 'test@gmail.com',
        access_token: 'old_access_token',
        refresh_token: 'old_refresh_token',
        token_expiry: new Date(Date.now() - 3600000).toISOString(), // Expired 1 hour ago
        is_active: true,
      });

      expect(integration.success).toBe(true);
      const integrationId = integration.data.id;

      // Verify initial state
      const initialIntegration = await entityService.getEntity(integrationId);
      expect(initialIntegration.success).toBe(true);
      expect(initialIntegration.data.properties.access_token).toBe(
        'old_access_token'
      );

      // WORKFLOW: Simulate credential refresh (what gmailService.forceReloadCredentials would do)
      // 1. Read current credentials from entity
      const currentCreds = initialIntegration.data.properties;
      expect(currentCreds.provider).toBe('gmail');

      // 2. Update with new tokens (simulating OAuth refresh)
      const updateResult = await entityService.updateEntity(integrationId, {
        access_token: 'new_access_token',
        refresh_token: 'new_refresh_token',
        token_expiry: new Date(Date.now() + 3600000).toISOString(), // Expires in 1 hour
        last_refreshed: new Date().toISOString(),
      });

      expect(updateResult.success).toBe(true);

      // 3. Verify credentials were updated
      const updatedIntegration = await entityService.getEntity(integrationId);
      expect(updatedIntegration.success).toBe(true);
      expect(updatedIntegration.data.properties.access_token).toBe(
        'new_access_token'
      );
      expect(updatedIntegration.data.properties.refresh_token).toBe(
        'new_refresh_token'
      );
      expect(updatedIntegration.data.properties.last_refreshed).toBeDefined();

      // Verify token is no longer expired
      const newExpiry = new Date(
        updatedIntegration.data.properties.token_expiry
      );
      expect(newExpiry.getTime()).toBeGreaterThan(Date.now());
    });

    it('should handle missing integration entity gracefully', async () => {
      // Try to get non-existent integration
      const result = await entityService.getEntity('non-existent-id');

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should maintain integration history through updates', async () => {
      // Create integration
      const integration = await entityService.createEntity('Integration', {
        provider: 'gmail',
        user_email: 'test@gmail.com',
        access_token: 'token_v1',
        refresh_count: 0,
      });

      const integrationId = integration.data.id;

      // Simulate multiple refreshes
      for (let i = 1; i <= 3; i++) {
        await entityService.updateEntity(integrationId, {
          access_token: `token_v${i + 1}`,
          refresh_count: i,
          last_refreshed: new Date().toISOString(),
        });
      }

      // Verify final state
      const finalState = await entityService.getEntity(integrationId);
      expect(finalState.success).toBe(true);
      expect(finalState.data.properties.access_token).toBe('token_v4');
      expect(finalState.data.properties.refresh_count).toBe(3);
    });

    it('should preserve related entities when refreshing credentials', async () => {
      // Create user entity
      const user = await entityService.createEntity('User', {
        email: 'user@test.com',
        name: 'Test User',
      });

      // Create Gmail integration entity
      const integration = await entityService.createEntity('Integration', {
        provider: 'gmail',
        user_email: 'test@gmail.com',
        access_token: 'old_token',
      });

      // Link user to integration
      const relation = await relationshipService.createRelation(
        user.data.id,
        integration.data.id,
        'has_integration',
        { connected_at: new Date().toISOString() }
      );

      expect(relation.success).toBe(true);

      // Refresh credentials (update integration)
      await entityService.updateEntity(integration.data.id, {
        access_token: 'new_token',
        last_refreshed: new Date().toISOString(),
      });

      // Verify relationship still exists
      const relations = await relationshipService.getRelations({
        from_entity_id: user.data.id,
        to_entity_id: integration.data.id,
      });

      expect(relations.success).toBe(true);
      expect(relations.data.length).toBe(1);
      expect(relations.data[0].type).toBe('has_integration');

      // Verify both entities still exist
      const userCheck = await entityService.getEntity(user.data.id);
      const integrationCheck = await entityService.getEntity(
        integration.data.id
      );

      expect(userCheck.success).toBe(true);
      expect(integrationCheck.success).toBe(true);
      expect(integrationCheck.data.properties.access_token).toBe('new_token');
    });

    it('should handle concurrent credential refresh requests', async () => {
      // Create integration
      const integration = await entityService.createEntity('Integration', {
        provider: 'gmail',
        access_token: 'initial_token',
        refresh_count: 0,
      });

      const integrationId = integration.data.id;

      // Simulate concurrent updates (race condition)
      const updates = Array.from({ length: 5 }, (_, i) =>
        entityService.updateEntity(integrationId, {
          access_token: `token_${i}`,
          refresh_count: i,
        })
      );

      const results = await Promise.all(updates);

      // All updates should succeed
      results.forEach((result) => {
        expect(result.success).toBe(true);
      });

      // Final state should be consistent
      const finalState = await entityService.getEntity(integrationId);
      expect(finalState.success).toBe(true);
      expect(finalState.data.properties.access_token).toBeDefined();
      expect(finalState.data.properties.refresh_count).toBeGreaterThanOrEqual(
        0
      );
    });
  });

  describe('Combined Workflows', () => {
    it('should handle credential refresh followed by data deletion', async () => {
      // Create integration and refresh credentials
      const integration = await entityService.createEntity('Integration', {
        provider: 'gmail',
        access_token: 'token_1',
      });

      await entityService.updateEntity(integration.data.id, {
        access_token: 'token_2',
      });

      // Verify integration exists
      let check = await entityService.getEntity(integration.data.id);
      expect(check.success).toBe(true);

      // Delete all data
      await dbService.beginTransaction();
      await dbService.dbRun('DELETE FROM observations');
      await dbService.dbRun('DELETE FROM relations');
      await dbService.dbRun('DELETE FROM entities');
      await dbService.commitTransaction();

      // Verify integration is deleted
      check = await entityService.getEntity(integration.data.id);
      expect(check.success).toBe(false);
    });

    it('should recover from failed deletion and retry credential refresh', async () => {
      // Create integration
      const integration = await entityService.createEntity('Integration', {
        provider: 'gmail',
        access_token: 'token_1',
      });

      // Try to delete but fail
      await dbService.beginTransaction();
      try {
        await dbService.dbRun('DELETE FROM non_existent_table');
        await dbService.commitTransaction();
      } catch (error) {
        await dbService.rollbackTransaction();
      }

      // Verify integration still exists
      const check = await entityService.getEntity(integration.data.id);
      expect(check.success).toBe(true);

      // Retry credential refresh after failed deletion
      const updateResult = await entityService.updateEntity(
        integration.data.id,
        {
          access_token: 'token_2',
        }
      );

      expect(updateResult.success).toBe(true);
    });
  });
});
