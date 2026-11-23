/**
 * ActivityRegistryService Unit Tests — Story 15.1
 *
 * Tests the central workflow activity tracking service:
 * - Activity lifecycle (register, update, complete, fail, cancel)
 * - In-memory Map behavior
 * - SQLite persistence
 * - Listener pattern with throttling
 * - Crash recovery
 *
 * Uses real better-sqlite3 in-memory databases.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 to use real database
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';

// Mock logger
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

// Mock crypto.randomUUID for deterministic tests
const mockUUIDs = [
  'aaaa-1111-0000-0000-000000000001',
  'aaaa-1111-0000-0000-000000000002',
  'aaaa-1111-0000-0000-000000000003',
  'aaaa-1111-0000-0000-000000000004',
  'aaaa-1111-0000-0000-000000000005',
];
let uuidIndex = 0;

vi.stubGlobal('crypto', {
  randomUUID: () => mockUUIDs[uuidIndex++ % mockUUIDs.length],
});

import { ActivityRegistryService } from '../../../../../src/services/kg/orchestration/ActivityRegistryService';
import { WORKFLOW_NOTIFICATION_TIERS } from '../../../../../src/services/kg/orchestration/ActivityRegistry.types';
import type {
  ActivityProgressEvent,
  WorkflowType,
} from '../../../../../src/services/kg/orchestration/ActivityRegistry.types';

type DatabaseInstance = BetterSqlite3.Database;

/** Create in-memory DB with workflow_activities table */
function createTestDb(): DatabaseInstance {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS workflow_activities (
      id TEXT PRIMARY KEY,
      workflow_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      title TEXT NOT NULL,
      notification_tier TEXT NOT NULL DEFAULT 'toast',
      current_stage TEXT,
      total_stages INTEGER NOT NULL DEFAULT 0,
      completed_stages INTEGER NOT NULL DEFAULT 0,
      progress_percent REAL NOT NULL DEFAULT 0,
      items_total INTEGER NOT NULL DEFAULT 0,
      items_processed INTEGER NOT NULL DEFAULT 0,
      started_at TEXT,
      completed_at TEXT,
      estimated_remaining_seconds REAL,
      error_message TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      context TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_workflow_activities_status_started
      ON workflow_activities(status, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_workflow_activities_type_status
      ON workflow_activities(workflow_type, status);
  `);
  return db;
}

describe('ActivityRegistryService', () => {
  let db: DatabaseInstance;
  let service: ActivityRegistryService;

  beforeEach(() => {
    uuidIndex = 0;
    db = createTestDb();
    service = new ActivityRegistryService({ db });
  });

  afterEach(() => {
    db.close();
  });

  // ── Registration ───────────────────────────────────────────────────

  describe('registerActivity', () => {
    it('should register an activity and return it with a UUID', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Gmail Contact Discovery',
      });

      expect(activity.id).toBe(mockUUIDs[0]);
      expect(activity.workflow_type).toBe('gmail_scan');
      expect(activity.title).toBe('Gmail Contact Discovery');
      expect(activity.status).toBe('running');
      expect(activity.progress_percent).toBe(0);
      expect(activity.items_total).toBe(0);
      expect(activity.items_processed).toBe(0);
      expect(activity.started_at).toBeTruthy();
      expect(activity.completed_at).toBeNull();
      expect(activity.error_message).toBeNull();
    });

    it('should persist activity to SQLite', () => {
      service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Test Scan',
      });

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(mockUUIDs[0]) as any;
      expect(row).toBeTruthy();
      expect(row.workflow_type).toBe('gmail_scan');
      expect(row.title).toBe('Test Scan');
      expect(row.status).toBe('running');
    });

    it('should register with custom initial values', () => {
      const activity = service.registerActivity({
        workflow_type: 'bulk_import',
        title: 'CSV Import',
        status: 'pending',
        total_stages: 5,
        items_total: 100,
        progress_percent: 10,
        context: { file: 'contacts.csv' },
      });

      expect(activity.status).toBe('pending');
      expect(activity.total_stages).toBe(5);
      expect(activity.items_total).toBe(100);
      expect(activity.progress_percent).toBe(10);
      expect(activity.context).toEqual({ file: 'contacts.csv' });
      // pending status should not set started_at
      expect(activity.started_at).toBeNull();
    });

    it('should include activity in getActiveActivities', () => {
      service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan 1',
      });

      const actives = service.getActiveActivities();
      expect(actives).toHaveLength(1);
      expect(actives[0].id).toBe(mockUUIDs[0]);
    });
  });

  // ── Updates ────────────────────────────────────────────────────────

  describe('updateActivity', () => {
    it('should update in-memory activity', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      service.updateActivity(activity.id, {
        items_processed: 50,
        items_total: 200,
        progress_percent: 25,
      });

      const actives = service.getActiveActivities();
      expect(actives[0].items_processed).toBe(50);
      expect(actives[0].items_total).toBe(200);
      expect(actives[0].progress_percent).toBe(25);
    });

    it('should persist to SQLite on status change', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      service.updateActivity(activity.id, {
        status: 'failed',
        error_message: 'Rate limited',
      });

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(activity.id) as any;
      expect(row.status).toBe('failed');
      expect(row.error_message).toBe('Rate limited');
    });

    it('should persist to SQLite on stage change', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      service.updateActivity(activity.id, {
        current_stage: 'Fetching headers',
        completed_stages: 1,
      });

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(activity.id) as any;
      expect(row.current_stage).toBe('Fetching headers');
      expect(row.completed_stages).toBe(1);
    });

    it('should NOT persist to SQLite on progress-only updates', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      // Spy on db.prepare to detect writes after initial persist
      const prepareSpy = vi.spyOn(db, 'prepare');
      prepareSpy.mockClear();

      service.updateActivity(activity.id, {
        items_processed: 10,
        progress_percent: 5,
      });

      // Should NOT have called UPDATE (no state transition)
      const updateCalls = prepareSpy.mock.calls.filter(
        (call) => typeof call[0] === 'string' && call[0].includes('UPDATE')
      );
      expect(updateCalls).toHaveLength(0);

      prepareSpy.mockRestore();
    });

    it('should ignore updates for non-existent activity without throwing', () => {
      expect(() =>
        service.updateActivity('non-existent-id', {
          progress_percent: 50,
        })
      ).not.toThrow();
    });

    it('should update context field', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
        context: { phase: 'init' },
      });

      service.updateActivity(activity.id, {
        context: { phase: 'processing', batch: 3 },
        current_stage: 'batch3', // Force persist to verify context in SQLite
      });

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(activity.id) as any;
      expect(JSON.parse(row.context)).toEqual({
        phase: 'processing',
        batch: 3,
      });
    });
  });

  // ── Completion ─────────────────────────────────────────────────────

  describe('completeActivity', () => {
    it('should mark activity as completed with 100% progress', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      service.completeActivity(activity.id);

      // Activity should be removed from active map
      expect(service.getActiveActivities()).toHaveLength(0);

      // Should be persisted as completed
      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(activity.id) as any;
      expect(row.status).toBe('completed');
      expect(row.progress_percent).toBe(100);
      expect(row.completed_at).toBeTruthy();
    });

    it('should appear in getRecentActivities after completion', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      service.completeActivity(activity.id);

      const recent = service.getRecentActivities(5);
      expect(recent).toHaveLength(1);
      expect(recent[0].status).toBe('completed');
    });

    it('should ignore non-existent activity without throwing', () => {
      expect(() => service.completeActivity('non-existent-id')).not.toThrow();
    });
  });

  // ── Failure ────────────────────────────────────────────────────────

  describe('failActivity', () => {
    it('should mark activity as failed with error message', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      service.failActivity(activity.id, 'Auth token expired');

      expect(service.getActiveActivities()).toHaveLength(0);

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(activity.id) as any;
      expect(row.status).toBe('failed');
      expect(row.error_message).toBe('Auth token expired');
      expect(row.completed_at).toBeTruthy();
    });

    it('should default error message to "Unknown error"', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      service.failActivity(activity.id);

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(activity.id) as any;
      expect(row.error_message).toBe('Unknown error');
    });

    // DW-280 — the consent code reaches the activity record and the event.
    it('stores errorCode in context.error_code and emits it on the event', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
        context: { source: 'gmail' },
      });
      const events: ActivityProgressEvent[] = [];
      service.addListener((event) => events.push(event));

      service.failActivity(
        activity.id,
        'Consent for Gmail is missing or has been withdrawn',
        'CONSENT_REQUIRED'
      );

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(activity.id) as any;
      expect(JSON.parse(row.context)).toEqual({
        source: 'gmail',
        error_code: 'CONSENT_REQUIRED',
      });
      expect(events.at(-1)?.error_code).toBe('CONSENT_REQUIRED');
      expect(service.getActivity(activity.id)?.context).toEqual({
        source: 'gmail',
        error_code: 'CONSENT_REQUIRED',
      });
    });

    it('leaves context untouched and emits a null error_code without a code', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });
      const events: ActivityProgressEvent[] = [];
      service.addListener((event) => events.push(event));

      service.failActivity(activity.id, 'Network error');

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(activity.id) as any;
      expect(row.context).toBeNull();
      expect(events.at(-1)?.error_code).toBeNull();
    });
  });

  describe('retryActivity', () => {
    it('does not copy the failed attempt error_code into the new activity', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
        context: { source: 'gmail' },
      });
      service.failActivity(activity.id, 'Consent refused', 'CONSENT_REQUIRED');

      const retried = service.retryActivity(activity.id);

      expect(retried).not.toBeNull();
      expect(retried?.context).toEqual({ source: 'gmail' });
      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(retried!.id) as any;
      expect(JSON.parse(row.context)).toEqual({ source: 'gmail' });
    });

    it('persists a NULL context when error_code was the only key', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });
      service.failActivity(activity.id, 'Consent refused', 'CONSENT_REQUIRED');

      const retried = service.retryActivity(activity.id);

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(retried!.id) as any;
      expect(row.context).toBeNull();
    });
  });

  // ── Cancellation ───────────────────────────────────────────────────

  describe('cancelActivity', () => {
    it('should mark activity as cancelled and return true', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      const result = service.cancelActivity(activity.id);

      expect(result).toBe(true);
      expect(service.getActiveActivities()).toHaveLength(0);

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(activity.id) as any;
      expect(row.status).toBe('cancelled');
      expect(row.completed_at).toBeTruthy();
    });

    it('should return false for non-existent activity', () => {
      const result = service.cancelActivity('non-existent-id');
      expect(result).toBe(false);
    });
  });

  // ── Queries ────────────────────────────────────────────────────────

  describe('getActiveActivities', () => {
    it('should only return running or pending activities', () => {
      uuidIndex = 0;
      service.registerActivity({ workflow_type: 'gmail_scan', title: 'A' });

      uuidIndex = 1;
      const b = service.registerActivity({
        workflow_type: 'bulk_import',
        title: 'B',
        status: 'pending',
      });

      uuidIndex = 2;
      const c = service.registerActivity({
        workflow_type: 'csv_import',
        title: 'C',
      });
      service.completeActivity(c.id);

      const actives = service.getActiveActivities();
      expect(actives).toHaveLength(2);
      const types = actives.map((a) => a.workflow_type);
      expect(types).toContain('gmail_scan');
      expect(types).toContain('bulk_import');
    });
  });

  describe('getRecentActivities', () => {
    it('should return completed/failed/cancelled from SQLite', () => {
      uuidIndex = 0;
      const a = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'A',
      });
      service.completeActivity(a.id);

      uuidIndex = 1;
      const b = service.registerActivity({
        workflow_type: 'bulk_import',
        title: 'B',
      });
      service.failActivity(b.id, 'Error');

      uuidIndex = 2;
      const c = service.registerActivity({
        workflow_type: 'csv_import',
        title: 'C',
      });
      service.cancelActivity(c.id);

      const recent = service.getRecentActivities(10);
      expect(recent).toHaveLength(3);
      expect(recent.map((r) => r.status).sort()).toEqual([
        'cancelled',
        'completed',
        'failed',
      ]);
    });

    it('should respect limit parameter', () => {
      uuidIndex = 0;
      const a = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'A',
      });
      service.completeActivity(a.id);

      uuidIndex = 1;
      const b = service.registerActivity({
        workflow_type: 'bulk_import',
        title: 'B',
      });
      service.completeActivity(b.id);

      const recent = service.getRecentActivities(1);
      expect(recent).toHaveLength(1);
    });

    it('should return empty array when no DB available', () => {
      const serviceNoDb = new ActivityRegistryService(null);
      expect(serviceNoDb.getRecentActivities()).toEqual([]);
    });
  });

  // ── Listeners ──────────────────────────────────────────────────────

  describe('listener pattern', () => {
    it('should notify listener on registerActivity', () => {
      const events: ActivityProgressEvent[] = [];
      service.addListener((event) => events.push(event));

      service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      expect(events).toHaveLength(1);
      expect(events[0].workflow_type).toBe('gmail_scan');
      expect(events[0].status).toBe('running');
    });

    it('should notify listener on completeActivity', () => {
      const events: ActivityProgressEvent[] = [];

      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      service.addListener((event) => events.push(event));
      service.completeActivity(activity.id);

      expect(events).toHaveLength(1);
      expect(events[0].status).toBe('completed');
      expect(events[0].progress_percent).toBe(100);
    });

    it('should notify listener on failActivity', () => {
      const events: ActivityProgressEvent[] = [];

      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      service.addListener((event) => events.push(event));
      service.failActivity(activity.id, 'Network error');

      expect(events).toHaveLength(1);
      expect(events[0].status).toBe('failed');
      expect(events[0].error_message).toBe('Network error');
    });

    it('should support multiple listeners', () => {
      const events1: ActivityProgressEvent[] = [];
      const events2: ActivityProgressEvent[] = [];
      service.addListener((event) => events1.push(event));
      service.addListener((event) => events2.push(event));

      service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      expect(events1).toHaveLength(1);
      expect(events2).toHaveLength(1);
    });

    it('should removeListener correctly', () => {
      const events: ActivityProgressEvent[] = [];
      const listener = (event: ActivityProgressEvent) => events.push(event);
      service.addListener(listener);
      service.removeListener(listener);

      service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      expect(events).toHaveLength(0);
    });

    it('should isolate listener errors', () => {
      const events: ActivityProgressEvent[] = [];
      service.addListener(() => {
        throw new Error('Listener crash');
      });
      service.addListener((event) => events.push(event));

      // Should not throw despite first listener error
      service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      expect(events).toHaveLength(1);
    });
  });

  // ── Throttling ─────────────────────────────────────────────────────

  describe('throttling', () => {
    it('should throttle rapid progress-only updates', () => {
      const events: ActivityProgressEvent[] = [];
      service.addListener((event) => events.push(event));

      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      // Register emits 1 event (forced). Now rapid updates:
      const initialCount = events.length;

      // These are progress-only (no state transition), so throttled
      for (let i = 1; i <= 10; i++) {
        service.updateActivity(activity.id, {
          items_processed: i * 10,
          progress_percent: i * 10,
        });
      }

      // Should have emitted fewer events than 10 (throttled at 1/sec)
      // First update gets through (>1s since register), rest throttled
      expect(events.length - initialCount).toBeLessThanOrEqual(2);
    });

    it('should bypass throttle for state transitions', () => {
      const events: ActivityProgressEvent[] = [];
      service.addListener((event) => events.push(event));

      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      const initialCount = events.length;

      // Status change bypasses throttle
      service.updateActivity(activity.id, {
        status: 'failed',
        error_message: 'Error',
      });

      expect(events.length - initialCount).toBe(1);
      expect(events[events.length - 1].status).toBe('failed');
    });

    it('should bypass throttle for stage transitions', () => {
      const events: ActivityProgressEvent[] = [];
      service.addListener((event) => events.push(event));

      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      const initialCount = events.length;

      // Stage change bypasses throttle
      service.updateActivity(activity.id, { current_stage: 'Stage 1' });
      service.updateActivity(activity.id, { current_stage: 'Stage 2' });

      expect(events.length - initialCount).toBe(2);
    });
  });

  // ── Crash Recovery ─────────────────────────────────────────────────

  describe('crash recovery', () => {
    it('should mark stale running activities as failed on construction', () => {
      // Manually insert a stale running activity (started 10 minutes ago)
      const staleTime = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      db.prepare(
        `
        INSERT INTO workflow_activities (id, workflow_type, status, title, started_at, created_at, updated_at)
        VALUES (?, ?, 'running', ?, ?, ?, ?)
      `
      ).run(
        'stale-activity-1',
        'gmail_scan',
        'Old Scan',
        staleTime,
        staleTime,
        staleTime
      );

      // Create a new service instance (triggers recovery)
      const newService = new ActivityRegistryService({ db });

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get('stale-activity-1') as any;
      expect(row.status).toBe('failed');
      expect(row.error_message).toBe('Interrupted by application restart');
      expect(row.completed_at).toBeTruthy();

      // Should not appear in active list
      expect(newService.getActiveActivities()).toHaveLength(0);
    });

    it('should recover stale pending activities with null started_at', () => {
      // Insert a stale pending activity (created 10 minutes ago, started_at is NULL)
      const staleTime = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      db.prepare(
        `
        INSERT INTO workflow_activities (id, workflow_type, status, title, started_at, created_at, updated_at)
        VALUES (?, ?, 'pending', ?, NULL, ?, ?)
      `
      ).run(
        'stale-pending-1',
        'bulk_import',
        'Old Import',
        staleTime,
        staleTime
      );

      // Create a new service instance (triggers recovery)
      new ActivityRegistryService({ db });

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get('stale-pending-1') as any;
      expect(row.status).toBe('failed');
      expect(row.error_message).toBe('Interrupted by application restart');
      expect(row.completed_at).toBeTruthy();
    });

    it('should NOT recover recent running activities', () => {
      // Insert a recent running activity (started 1 minute ago)
      const recentTime = new Date(Date.now() - 1 * 60 * 1000).toISOString();
      db.prepare(
        `
        INSERT INTO workflow_activities (id, workflow_type, status, title, started_at, created_at, updated_at)
        VALUES (?, ?, 'running', ?, ?, ?, ?)
      `
      ).run(
        'recent-activity-1',
        'gmail_scan',
        'Recent Scan',
        recentTime,
        recentTime,
        recentTime
      );

      // Create a new service instance
      new ActivityRegistryService({ db });

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get('recent-activity-1') as any;
      // Should still be running (not recovered)
      expect(row.status).toBe('running');
    });
  });

  // ── No DB mode ─────────────────────────────────────────────────────

  describe('no DB mode', () => {
    it('should work without database (in-memory only)', () => {
      const serviceNoDb = new ActivityRegistryService(null);

      const activity = serviceNoDb.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      expect(activity.id).toBeTruthy();
      expect(serviceNoDb.getActiveActivities()).toHaveLength(1);

      serviceNoDb.completeActivity(activity.id);
      expect(serviceNoDb.getActiveActivities()).toHaveLength(0);
    });
  });

  // ── Concurrent Registration ────────────────────────────────────────

  describe('concurrent registration', () => {
    it('should handle multiple simultaneous registrations', () => {
      uuidIndex = 0;
      const a1 = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan 1',
      });
      uuidIndex = 1;
      const a2 = service.registerActivity({
        workflow_type: 'bulk_import',
        title: 'Import 1',
      });
      uuidIndex = 2;
      const a3 = service.registerActivity({
        workflow_type: 'csv_import',
        title: 'CSV 1',
      });

      expect(service.getActiveActivities()).toHaveLength(3);

      // Complete one, fail another
      service.completeActivity(a1.id);
      service.failActivity(a2.id, 'Error');

      expect(service.getActiveActivities()).toHaveLength(1);
      expect(service.getActiveActivities()[0].id).toBe(a3.id);

      // Recent should have 2
      const recent = service.getRecentActivities(10);
      expect(recent).toHaveLength(2);
    });
  });

  // ── Notification Tier ────────────────────────────────────────────

  describe('notification tier', () => {
    it('should default notification_tier from WORKFLOW_NOTIFICATION_TIERS', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Gmail Scan',
      });
      expect(activity.notification_tier).toBe('toast');

      uuidIndex = 1;
      const silent = service.registerActivity({
        workflow_type: 'embedding_generation',
        title: 'Embeddings',
      });
      expect(silent.notification_tier).toBe('silent');
    });

    it('should allow explicit notification_tier override', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Gmail Scan',
        notification_tier: 'silent',
      });
      expect(activity.notification_tier).toBe('silent');
    });

    it('should persist notification_tier to SQLite', () => {
      service.registerActivity({
        workflow_type: 'embedding_generation',
        title: 'Embeddings',
      });

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(mockUUIDs[0]) as any;
      expect(row.notification_tier).toBe('silent');
    });

    it('should override to persistent on failure', () => {
      const activity = service.registerActivity({
        workflow_type: 'embedding_generation',
        title: 'Embeddings',
      });
      expect(activity.notification_tier).toBe('silent');

      service.failActivity(activity.id, 'GPU error');

      const row = db
        .prepare('SELECT * FROM workflow_activities WHERE id = ?')
        .get(activity.id) as any;
      expect(row.notification_tier).toBe('persistent');
    });

    it('should emit notification_tier in progress events', () => {
      const events: ActivityProgressEvent[] = [];
      service.addListener((event) => events.push(event));

      service.registerActivity({
        workflow_type: 'embedding_generation',
        title: 'Embeddings',
      });

      expect(events).toHaveLength(1);
      expect(events[0].notification_tier).toBe('silent');
    });

    it('should emit persistent tier on fail events', () => {
      const activity = service.registerActivity({
        workflow_type: 'gmail_scan',
        title: 'Scan',
      });

      const events: ActivityProgressEvent[] = [];
      service.addListener((event) => events.push(event));
      service.failActivity(activity.id, 'Auth error');

      expect(events).toHaveLength(1);
      expect(events[0].notification_tier).toBe('persistent');
    });

    it('should have correct tier mappings for all workflow types', () => {
      // Verify toast tier
      const toastTypes: WorkflowType[] = [
        'gmail_scan',
        'data_source_scan',
        'bulk_import',
        'csv_import',
        'deduplication',
        'entity_merge',
        'mac_contact_sync',
        'linkedin_enhancement',
      ];
      for (const wt of toastTypes) {
        expect(WORKFLOW_NOTIFICATION_TIERS[wt]).toBe('toast');
      }

      // Verify silent tier
      const silentTypes: WorkflowType[] = [
        'embedding_generation',
        'suggestion_pipeline',
        'contact_workflow',
      ];
      for (const wt of silentTypes) {
        expect(WORKFLOW_NOTIFICATION_TIERS[wt]).toBe('silent');
      }
    });

    it('should read notification_tier from SQLite in getRecentActivities', () => {
      const activity = service.registerActivity({
        workflow_type: 'embedding_generation',
        title: 'Embeddings',
        notification_tier: 'silent',
      });
      service.completeActivity(activity.id);

      const recent = service.getRecentActivities(5);
      expect(recent).toHaveLength(1);
      expect(recent[0].notification_tier).toBe('silent');
    });
  });
});
