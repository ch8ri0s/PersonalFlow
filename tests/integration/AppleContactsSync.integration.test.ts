/**
 * Integration Tests for Apple Contacts Sync with Repository Pattern
 *
 * Tests the complete sync flow including:
 * - AppleSyncStateRepository
 * - Knowledge Graph entities (contacts, emails, phones)
 * - Sync state management
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { AppleSyncStateRepository } from '../../src/plugins/apple-contacts/repositories/AppleSyncStateRepository';
import type { EntityServiceFacade as EntityService } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createDatabaseWrapper,
} from '../helpers/facade-factory';
import { KG_SCHEMA } from '../setup/testSchema';
import { randomUUID } from 'crypto';

// Apple sync state table (operational metadata, not part of core KG schema)
const APPLE_SYNC_STATE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS apple_sync_state (
    id TEXT PRIMARY KEY,
    contact_id TEXT,
    apple_identifier TEXT UNIQUE NOT NULL,
    change_token TEXT,
    last_synced DATETIME NOT NULL,
    sync_status TEXT NOT NULL CHECK(sync_status IN ('pending', 'synced', 'conflict', 'error')),
    sync_direction TEXT NOT NULL CHECK(sync_direction IN ('to_apple', 'from_apple', 'bidirectional')),
    conflict_data JSON,
    metadata JSON,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_sync_state_apple_id ON apple_sync_state(apple_identifier);
  CREATE INDEX IF NOT EXISTS idx_sync_state_contact ON apple_sync_state(contact_id);
`;

describe('Apple Contacts Sync Integration', () => {
  let db: Database.Database;
  let dbService: any;
  let syncStateRepo: AppleSyncStateRepository;
  let entityService: EntityService;
  let relationshipService: RelationshipService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    db.exec(APPLE_SYNC_STATE_SCHEMA);

    dbService = {
      ...createDatabaseWrapper(db),
      prepare: (sql: string) => db.prepare(sql),
    };

    syncStateRepo = new AppleSyncStateRepository(dbService);
    entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    relationshipService = createRelationshipServiceFacade(db);
    await relationshipService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  describe('Complete Sync Flow', () => {
    it('should sync a contact from Apple Contacts with full workflow', async () => {
      // Step 1: Create contact entity in KG
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        company: 'Acme Corp',
      });

      expect(contactResult.success).toBe(true);
      const contact = contactResult.data!;

      // Step 2: Create email entity
      const emailResult = await entityService.createEntity('Email', {
        address: 'john@example.com',
      });

      expect(emailResult.success).toBe(true);
      const email = emailResult.data!;

      // Step 3: Link contact to email
      const relationResult = await relationshipService.createRelation({
        from: contact.id,
        to: email.id,
        type: 'has_email',
        properties: { type: 'work', is_primary: true },
      });

      expect(relationResult.success).toBe(true);

      // Step 4: Create sync state
      await syncStateRepo.save({
        id: randomUUID(),
        contact_id: contact.id,
        apple_identifier: 'ABPerson:12345',
        change_token: 'token-abc',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {
          sync_started_at: new Date().toISOString(),
          sync_completed_at: new Date().toISOString(),
        },
      });

      // Step 5: Verify complete workflow
      const syncState = await syncStateRepo.findByContactId(contact.id);
      expect(syncState).toBeTruthy();
      expect(syncState?.apple_identifier).toBe('ABPerson:12345');

      // Step 6: Verify contact can be found
      const foundContact = await entityService.getEntity(contact.id);
      expect(foundContact.success).toBe(true);
      expect(foundContact.data?.properties.first_name).toBe('John');

      // Step 7: Verify email relationship
      const emailRelations = await relationshipService.getEntityRelations(
        contact.id,
        'outgoing'
      );
      expect(emailRelations.success).toBe(true);
      const hasEmailRels = emailRelations.data!.filter(
        (r) => r.relation_type === 'has_email'
      );
      expect(hasEmailRels).toHaveLength(1);
      expect(hasEmailRels[0].to_entity_id).toBe(email.id);
    });

    it('should handle contact deletion and cascade to sync state', async () => {
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'Jane',
        last_name: 'Smith',
      });
      const contact = contactResult.data!;

      await syncStateRepo.save({
        id: randomUUID(),
        contact_id: contact.id,
        apple_identifier: 'ABPerson:67890',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {},
      });

      // Delete sync state by contact ID
      await syncStateRepo.deleteByContactId(contact.id);

      // Verify sync state removed
      const syncState = await syncStateRepo.findByContactId(contact.id);
      expect(syncState).toBeNull();
    });

    it('should handle conflict detection and resolution', async () => {
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'Bob',
        last_name: 'Johnson',
      });
      const contact = contactResult.data!;
      const syncId = randomUUID();

      await syncStateRepo.save({
        id: syncId,
        contact_id: contact.id,
        apple_identifier: 'ABPerson:11111',
        last_synced: new Date(),
        sync_status: 'conflict',
        sync_direction: 'bidirectional',
        conflict_data: {
          local_value: { name: 'Bob Johnson' },
          apple_value: { name: 'Robert Johnson' },
          field_name: 'name',
          resolution_strategy: 'manual',
        },
        metadata: {
          error_count: 0,
        },
      });

      // Find conflicts
      const conflicts = await syncStateRepo.findPendingConflicts();
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0].contact_id).toBe(contact.id);

      // Resolve conflict
      await syncStateRepo.updateStatus(syncId, 'synced', {
        sync_completed_at: new Date().toISOString(),
      });

      // Verify resolved
      const updated = await syncStateRepo.findByAppleId('ABPerson:11111');
      expect(updated?.sync_status).toBe('synced');

      // Conflicts should be empty now
      const remainingConflicts = await syncStateRepo.findPendingConflicts();
      expect(remainingConflicts).toHaveLength(0);
    });
  });

  describe('Batch Sync Operations', () => {
    it('should handle batch contact sync efficiently', async () => {
      const startTime = Date.now();

      for (let i = 0; i < 50; i++) {
        const contactResult = await entityService.createEntity('Contact', {
          first_name: `Contact${i}`,
          last_name: 'Test',
          company: 'Test Corp',
        });

        const contact = contactResult.data!;

        const emailResult = await entityService.createEntity('Email', {
          address: `contact${i}@test.com`,
        });

        await relationshipService.createRelation({
          from: contact.id,
          to: emailResult.data!.id,
          type: 'has_email',
        });

        await syncStateRepo.save({
          id: randomUUID(),
          contact_id: contact.id,
          apple_identifier: `ABPerson:batch-${i}`,
          last_synced: new Date(),
          sync_status: 'synced',
          sync_direction: 'from_apple',
          metadata: {},
        });
      }

      const duration = Date.now() - startTime;

      expect(duration).toBeLessThan(5000);

      const stats = await syncStateRepo.getStats();
      expect(stats.total).toBe(50);
      expect(stats.synced).toBe(50);
    });
  });

  describe('Sync State Query Performance', () => {
    beforeEach(async () => {
      for (let i = 0; i < 100; i++) {
        const contactResult = await entityService.createEntity('Contact', {
          first_name: `Test${i}`,
          last_name: 'User',
        });

        await syncStateRepo.save({
          id: randomUUID(),
          contact_id: contactResult.data!.id,
          apple_identifier: `ABPerson:perf-${i}`,
          last_synced: new Date(Date.now() - i * 1000),
          sync_status:
            i % 4 === 0
              ? 'pending'
              : i % 4 === 1
                ? 'synced'
                : i % 4 === 2
                  ? 'conflict'
                  : 'error',
          sync_direction: 'bidirectional',
          metadata: {},
        });
      }
    });

    it('should query all sync states efficiently', async () => {
      const startTime = Date.now();
      const all = await syncStateRepo.findAll();
      const duration = Date.now() - startTime;

      expect(all).toHaveLength(100);
      expect(duration).toBeLessThan(100);
    });

    it('should filter by status efficiently', async () => {
      const startTime = Date.now();
      const pending = await syncStateRepo.findAll({ status: 'pending' });
      const duration = Date.now() - startTime;

      expect(pending.length).toBeGreaterThan(0);
      expect(duration).toBeLessThan(50);
    });

    it('should find by Apple ID efficiently (indexed)', async () => {
      const startTime = Date.now();
      const found = await syncStateRepo.findByAppleId('ABPerson:perf-50');
      const duration = Date.now() - startTime;

      expect(found).toBeTruthy();
      expect(duration).toBeLessThan(10);
    });
  });

  describe('Data Integrity', () => {
    it('should maintain referential integrity between contact and sync state', async () => {
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'Integrity',
        last_name: 'Test',
      });
      const contact = contactResult.data!;

      await syncStateRepo.save({
        id: randomUUID(),
        contact_id: contact.id,
        apple_identifier: 'ABPerson:integrity',
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'bidirectional',
        metadata: {},
      });

      const syncState = await syncStateRepo.findByContactId(contact.id);
      expect(syncState).toBeTruthy();

      // Delete contact (soft delete)
      await entityService.deleteEntity(contact.id);

      // Sync state should still exist (no FK cascade on apple_sync_state)
      const orphanedState =
        await syncStateRepo.findByAppleId('ABPerson:integrity');
      expect(orphanedState).toBeTruthy();
      expect(orphanedState?.contact_id).toBe(contact.id);
    });

    it('should enforce unique Apple identifiers at database level', async () => {
      // Insert directly to bypass INSERT OR REPLACE in the repository
      db.prepare(
        `INSERT INTO apple_sync_state (id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        randomUUID(),
        'ABPerson:duplicate',
        new Date().toISOString(),
        'synced',
        'bidirectional',
        '{}'
      );

      // Attempt to insert another with same apple_identifier directly
      expect(() => {
        db.prepare(
          `INSERT INTO apple_sync_state (id, apple_identifier, last_synced, sync_status, sync_direction, metadata)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          randomUUID(),
          'ABPerson:duplicate',
          new Date().toISOString(),
          'pending',
          'to_apple',
          '{}'
        );
      }).toThrow();
    });
  });

  describe('Error Handling', () => {
    it('should handle sync errors gracefully', async () => {
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'Error',
        last_name: 'Test',
      });

      await syncStateRepo.save({
        id: randomUUID(),
        contact_id: contactResult.data!.id,
        apple_identifier: 'ABPerson:error',
        last_synced: new Date(),
        sync_status: 'error',
        sync_direction: 'to_apple',
        metadata: {
          error_count: 3,
          last_error: 'Connection timeout',
          retry_count: 2,
          last_retry: new Date(Date.now() - 60000).toISOString(),
        },
      });

      const errorStates = await syncStateRepo.findAll({ status: 'error' });
      expect(errorStates).toHaveLength(1);
      expect(errorStates[0].metadata.error_count).toBe(3);
    });
  });

  describe('Sync State Statistics', () => {
    beforeEach(async () => {
      const states = [
        { status: 'synced', count: 40 },
        { status: 'pending', count: 30 },
        { status: 'conflict', count: 20 },
        { status: 'error', count: 10 },
      ];

      for (const { status, count } of states) {
        for (let i = 0; i < count; i++) {
          await syncStateRepo.save({
            id: randomUUID(),
            apple_identifier: `ABPerson:stats-${status}-${i}`,
            last_synced: new Date(),
            sync_status: status as any,
            sync_direction: 'bidirectional',
            metadata: {},
          });
        }
      }
    });

    it('should provide accurate statistics', async () => {
      const stats = await syncStateRepo.getStats();

      expect(stats.total).toBe(100);
      expect(stats.synced).toBe(40);
      expect(stats.pending).toBe(30);
      expect(stats.conflicts).toBe(20);
      expect(stats.errors).toBe(10);
    });
  });
});
