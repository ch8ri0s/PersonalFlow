/**
 * Integration Tests for Settings Workflows
 * Tests end-to-end workflows for Settings including data deletion and Gmail credential refresh
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { KG_SCHEMA } from '../../setup/testSchema';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createDatabaseWrapper,
} from '../../helpers/facade-factory';
import type { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';

describe('Settings Workflows Integration Tests', () => {
  let db: Database.Database;
  let dbWrapper: ReturnType<typeof createDatabaseWrapper>;
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;

  beforeEach(async () => {
    // Create in-memory database for testing
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Apply Knowledge Graph schema
    db.exec(KG_SCHEMA);

    // Initialize services using facade factory
    entityService = createEntityServiceFacade(db);
    relationshipService = createRelationshipServiceFacade(db);
    dbWrapper = createDatabaseWrapper(db);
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
      await relationshipService.createRelation({
        from: contact.data.id,
        to: company.data.id,
        type: 'works_at',
        properties: { title: 'Engineer' },
      });

      await relationshipService.createRelation({
        from: contact.data.id,
        to: email.data.id,
        type: 'has_email',
        properties: { is_primary: true },
      });

      // Add observations
      const obsResult = db
        .prepare(
          `
        INSERT INTO observations (id, entity_id, observed_at, observer_type, observation_type, data, confidence)
        VALUES (?, ?, datetime('now'), 'system', 'field_update', ?, 0.95)
      `
        )
        .run('obs-1', contact.data.id, JSON.stringify({ field: 'phone', value: '+1-555-0123' }));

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
      dbWrapper.beginTransaction();

      try {
        db.prepare('DELETE FROM observations').run();
        db.prepare('DELETE FROM relations').run();
        db.prepare('DELETE FROM entities').run();

        dbWrapper.commit();
      } catch (error) {
        dbWrapper.rollback();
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

      dbWrapper.beginTransaction();
      db.prepare('DELETE FROM observations').run();
      db.prepare('DELETE FROM relations').run();
      db.prepare('DELETE FROM entities').run();
      dbWrapper.commit();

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
      dbWrapper.beginTransaction();

      const observationsResult = db.prepare('DELETE FROM observations').run();
      const relationsResult = db.prepare('DELETE FROM relations').run();
      const entitiesResult = db.prepare('DELETE FROM entities').run();

      dbWrapper.commit();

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
      dbWrapper.beginTransaction();

      try {
        db.prepare('DELETE FROM observations').run();

        // Force an error by trying to delete from non-existent table
        db.prepare('DELETE FROM non_existent_table').run();

        dbWrapper.commit();

        // Should not reach here
        expect(true).toBe(false);
      } catch (error) {
        dbWrapper.rollback();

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
      await relationshipService.createRelation({
        from: user.data.id,
        to: contact1.data.id,
        type: 'has_contact',
      });

      await relationshipService.createRelation({
        from: user.data.id,
        to: contact2.data.id,
        type: 'has_contact',
      });

      // Add observations
      db.prepare(
        `
        INSERT INTO observations (id, entity_id, observed_at, observer_type, observation_type, data)
        VALUES (?, ?, datetime('now'), 'system', 'field_update', ?)
      `
      ).run('obs-1', contact1.data.id, JSON.stringify({ field: 'note', value: 'First note' }));

      db.prepare(
        `
        INSERT INTO observations (id, entity_id, observed_at, observer_type, observation_type, data)
        VALUES (?, ?, datetime('now'), 'system', 'field_update', ?)
      `
      ).run('obs-2', contact2.data.id, JSON.stringify({ field: 'note', value: 'Second note' }));

      // Delete all data
      dbWrapper.beginTransaction();
      db.prepare('DELETE FROM observations').run();
      db.prepare('DELETE FROM relations').run();
      db.prepare('DELETE FROM entities').run();
      dbWrapper.commit();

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

      // WORKFLOW: Simulate credential refresh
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

      // getEntity returns success: true with data: null for non-existent entities
      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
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
      const relation = await relationshipService.createRelation({
        from: user.data.id,
        to: integration.data.id,
        type: 'has_integration',
        properties: { connected_at: new Date().toISOString() },
      });

      expect(relation.success).toBe(true);

      // Refresh credentials (update integration)
      await entityService.updateEntity(integration.data.id, {
        access_token: 'new_token',
        last_refreshed: new Date().toISOString(),
      });

      // Verify relationship still exists
      const relations = await relationshipService.queryRelations({
        from_entity_id: user.data.id,
        to_entity_id: integration.data.id,
      });

      expect(relations.success).toBe(true);
      expect(relations.data.length).toBe(1);
      expect(relations.data[0].relation_type).toBe('has_integration');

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
      dbWrapper.beginTransaction();
      db.prepare('DELETE FROM observations').run();
      db.prepare('DELETE FROM relations').run();
      db.prepare('DELETE FROM entities').run();
      dbWrapper.commit();

      // Verify integration is deleted (check DB directly since cache may be stale)
      const deletedEntity = db
        .prepare('SELECT COUNT(*) as count FROM entities WHERE id = ?')
        .get(integration.data.id) as { count: number };
      expect(deletedEntity.count).toBe(0);
    });

    it('should recover from failed deletion and retry credential refresh', async () => {
      // Create integration
      const integration = await entityService.createEntity('Integration', {
        provider: 'gmail',
        access_token: 'token_1',
      });

      // Try to delete but fail
      dbWrapper.beginTransaction();
      try {
        db.prepare('DELETE FROM non_existent_table').run();
        dbWrapper.commit();
      } catch (error) {
        dbWrapper.rollback();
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
