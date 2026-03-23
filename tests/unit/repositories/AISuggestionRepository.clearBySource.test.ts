/**
 * Tests for AISuggestionRepository.clearBySource method
 * Story 5.5: Revoke Gmail Access - Task 3 (Clear pending suggestions)
 *
 * Tests:
 * - Clears pending suggestions by source context
 * - Only clears pending suggestions (not approved/dismissed)
 * - Returns count of cleared suggestions
 * - Handles no matching suggestions
 * - Handles different source contexts
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { AISuggestionRepository } from '../../../src/repositories/AISuggestionRepository';

describe('AISuggestionRepository.clearBySource', () => {
  let db: any;
  let repo: AISuggestionRepository;

  beforeEach(() => {
    db = new Database(':memory:');

    // Create tables
    db.exec(`
      CREATE TABLE IF NOT EXISTS ai_suggestions (
        id TEXT PRIMARY KEY,
        suggestion_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        confidence REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        source_context TEXT,
        parent_operation_id TEXT,
        reviewed_at TEXT,
        reviewed_by TEXT,
        archived_at TEXT,
        archive_reason TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_suggestion_audit (
        id TEXT PRIMARY KEY,
        suggestion_id TEXT NOT NULL,
        action TEXT NOT NULL,
        user_id TEXT,
        entity_id TEXT,
        original_payload TEXT,
        created_at TEXT NOT NULL
      );
    `);

    // BaseRepository accesses (this.db as any).db.prepare()
    // So we wrap the real DB as { db: actualDb }
    const dbService = { db };

    repo = new AISuggestionRepository(dbService as any);
  });

  afterEach(() => {
    db.close();
  });

  function insertSuggestion(overrides: Record<string, any> = {}) {
    const id = overrides.id || `s-${Math.random().toString(36).slice(2, 8)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, status, source_context, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      overrides.suggestion_type || 'contact',
      overrides.payload || '{"email":"test@example.com"}',
      overrides.confidence || 0.8,
      overrides.status || 'pending',
      overrides.source_context || 'gmail_scan',
      overrides.created_at || now,
      overrides.updated_at || now,
    );
    return id;
  }

  it('clears pending suggestions for the given source', async () => {
    insertSuggestion({ source_context: 'gmail_scan', status: 'pending' });
    insertSuggestion({ source_context: 'gmail_scan', status: 'pending' });
    insertSuggestion({ source_context: 'gmail_scan', status: 'pending' });

    const cleared = await repo.clearBySource('gmail_scan');

    expect(cleared).toBe(3);

    // Verify no suggestions remain
    const remaining = db.prepare('SELECT COUNT(*) as count FROM ai_suggestions').get();
    expect(remaining.count).toBe(0);
  });

  it('only clears pending suggestions, not approved or dismissed', async () => {
    insertSuggestion({ source_context: 'gmail_scan', status: 'pending' });
    insertSuggestion({ source_context: 'gmail_scan', status: 'approved' });
    insertSuggestion({ source_context: 'gmail_scan', status: 'dismissed' });
    insertSuggestion({ source_context: 'gmail_scan', status: 'deferred' });

    const cleared = await repo.clearBySource('gmail_scan');

    expect(cleared).toBe(1); // Only the pending one

    const remaining = db.prepare('SELECT COUNT(*) as count FROM ai_suggestions').get();
    expect(remaining.count).toBe(3); // approved, dismissed, deferred remain
  });

  it('does not clear suggestions from other sources', async () => {
    insertSuggestion({ source_context: 'gmail_scan', status: 'pending' });
    insertSuggestion({ source_context: 'linkedin_scan', status: 'pending' });
    insertSuggestion({ source_context: 'manual_import', status: 'pending' });

    const cleared = await repo.clearBySource('gmail_scan');

    expect(cleared).toBe(1);

    const remaining = db.prepare('SELECT COUNT(*) as count FROM ai_suggestions').get();
    expect(remaining.count).toBe(2);
  });

  it('returns 0 when no matching suggestions exist', async () => {
    insertSuggestion({ source_context: 'linkedin_scan', status: 'pending' });

    const cleared = await repo.clearBySource('gmail_scan');

    expect(cleared).toBe(0);
  });

  it('returns 0 when source has only non-pending suggestions', async () => {
    insertSuggestion({ source_context: 'gmail_scan', status: 'approved' });
    insertSuggestion({ source_context: 'gmail_scan', status: 'dismissed' });

    const cleared = await repo.clearBySource('gmail_scan');

    expect(cleared).toBe(0);
  });

  it('handles empty database', async () => {
    const cleared = await repo.clearBySource('gmail_scan');
    expect(cleared).toBe(0);
  });
});
