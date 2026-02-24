// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Add oauth_tokens table for tracking integration authentication
 *
 * This table tracks OAuth integration metadata that corresponds to tokens
 * stored in the system keychain via SecureConfigService.
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export function up(db: Database.Database): void {
  // Create integrations table if it doesn't exist (should already exist from KG migration)
  // This table stores OAuth integration metadata in the Knowledge Graph
  db.exec(`
    CREATE TABLE IF NOT EXISTS integrations (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      user_email TEXT,
      profile_id TEXT,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      authorized_at DATETIME,
      expires_at DATETIME,
      metadata TEXT,
      CHECK (provider IN ('gmail', 'linkedin', 'outlook', 'salesforce')),
      CHECK (status IN ('pending', 'active', 'expired', 'revoked', 'disconnected'))
    );

    CREATE INDEX IF NOT EXISTS idx_integrations_provider ON integrations(provider);
    CREATE INDEX IF NOT EXISTS idx_integrations_status ON integrations(status);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_integrations_provider_email
      ON integrations(provider, user_email) WHERE status = 'active';
  `);
}

export function down(db: Database.Database): void {
  // Note: We don't drop the integrations table as it may contain important data
  // In production, this would require more careful handling
  db.exec('DROP INDEX IF EXISTS idx_integrations_provider_email');
  db.exec('DROP INDEX IF EXISTS idx_integrations_status');
  db.exec('DROP INDEX IF EXISTS idx_integrations_provider');
}
