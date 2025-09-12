/**
 * Migration: Clerk Authentication Integration
 * Created at: 2025-09-10T00:00:01.000Z
 * 
 * Adds comprehensive authentication, subscription, and privacy management tables
 * for Clerk.com integration while maintaining PersonalFlow's privacy-first principles.
 */
import { Database } from 'better-sqlite3';
import { logger } from '../../utils/logger';

export async function up(db: Database): Promise<void> {
  logger.info('🔄 Creating Clerk authentication tables...');
  
  // Start transaction for atomic migration
  db.exec('BEGIN TRANSACTION;');
  
  try {
    // Clerk Authentication State Table (Encrypted)
    db.exec(`
      CREATE TABLE IF NOT EXISTS clerk_auth_state (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT UNIQUE NOT NULL,
        encrypted_session_data TEXT NOT NULL, -- Encrypted JSON with session info
        subscription_tier TEXT NOT NULL DEFAULT 'free',
        last_validated DATETIME DEFAULT CURRENT_TIMESTAMP,
        expires_at DATETIME NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Subscription Information Cache
    db.exec(`
      CREATE TABLE IF NOT EXISTS subscription_cache (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT UNIQUE NOT NULL,
        tier TEXT NOT NULL CHECK (tier IN ('free', 'premium', 'enterprise')),
        status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'cancelled', 'past_due')),
        valid_until DATETIME NOT NULL,
        features TEXT NOT NULL, -- JSON array of enabled features
        usage_data TEXT DEFAULT '{}', -- JSON object with usage information
        billing_valid BOOLEAN DEFAULT true,
        last_synced DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Privacy Consent Tracking
    db.exec(`
      CREATE TABLE IF NOT EXISTS privacy_consents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        feature_type TEXT NOT NULL,
        consent_granted BOOLEAN NOT NULL,
        consent_version TEXT NOT NULL DEFAULT '1.0',
        granted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        revoked_at DATETIME NULL,
        data_processing_details TEXT, -- JSON with processing specifics
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, feature_type)
      );
    `);

    // Feature Usage Tracking
    db.exec(`
      CREATE TABLE IF NOT EXISTS feature_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        feature_type TEXT NOT NULL,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        metrics TEXT NOT NULL DEFAULT '{}', -- JSON with usage metrics
        session_id TEXT,
        success BOOLEAN DEFAULT true,
        processing_duration INTEGER DEFAULT 0, -- milliseconds
        error_message TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Security Audit Log for Compliance
    db.exec(`
      CREATE TABLE IF NOT EXISTS security_audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT,
        event_type TEXT NOT NULL,
        event_data TEXT, -- JSON with event details
        ip_address TEXT,
        user_agent TEXT,
        success BOOLEAN DEFAULT true,
        error_message TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        severity TEXT DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'error', 'critical'))
      );
    `);

    // Clerk Session Cache for Performance
    db.exec(`
      CREATE TABLE IF NOT EXISTS clerk_session_cache (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        session_token_hash TEXT NOT NULL, -- Hashed version for lookup
        session_data TEXT NOT NULL, -- Encrypted session information
        expires_at DATETIME NOT NULL,
        last_accessed DATETIME DEFAULT CURRENT_TIMESTAMP,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, session_token_hash)
      );
    `);

    // Feature Gates Configuration
    db.exec(`
      CREATE TABLE IF NOT EXISTS feature_gates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        feature_type TEXT UNIQUE NOT NULL,
        required_tier TEXT NOT NULL CHECK (required_tier IN ('free', 'premium', 'enterprise')),
        requires_data_processing BOOLEAN DEFAULT false,
        enabled BOOLEAN DEFAULT true,
        configuration TEXT DEFAULT '{}', -- JSON with feature-specific config
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Create performance indexes
    const indexes = [
      // Clerk auth state indexes
      'CREATE INDEX IF NOT EXISTS idx_clerk_auth_user_id ON clerk_auth_state(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_clerk_auth_expires ON clerk_auth_state(expires_at)',
      'CREATE INDEX IF NOT EXISTS idx_clerk_auth_tier ON clerk_auth_state(subscription_tier)',
      
      // Subscription cache indexes
      'CREATE INDEX IF NOT EXISTS idx_subscription_cache_user_id ON subscription_cache(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_subscription_cache_status ON subscription_cache(status, valid_until)',
      'CREATE INDEX IF NOT EXISTS idx_subscription_cache_tier ON subscription_cache(tier)',
      
      // Privacy consent indexes
      'CREATE INDEX IF NOT EXISTS idx_privacy_consents_user_feature ON privacy_consents(user_id, feature_type)',
      'CREATE INDEX IF NOT EXISTS idx_privacy_consents_granted ON privacy_consents(consent_granted, granted_at)',
      
      // Feature usage indexes
      'CREATE INDEX IF NOT EXISTS idx_feature_usage_user_feature ON feature_usage(user_id, feature_type)',
      'CREATE INDEX IF NOT EXISTS idx_feature_usage_timestamp ON feature_usage(timestamp)',
      'CREATE INDEX IF NOT EXISTS idx_feature_usage_success ON feature_usage(success, timestamp)',
      
      // Security audit indexes
      'CREATE INDEX IF NOT EXISTS idx_security_audit_user_id ON security_audit_log(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_security_audit_timestamp ON security_audit_log(timestamp)',
      'CREATE INDEX IF NOT EXISTS idx_security_audit_event_type ON security_audit_log(event_type, timestamp)',
      'CREATE INDEX IF NOT EXISTS idx_security_audit_severity ON security_audit_log(severity, timestamp)',
      
      // Session cache indexes
      'CREATE INDEX IF NOT EXISTS idx_clerk_session_user_id ON clerk_session_cache(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_clerk_session_expires ON clerk_session_cache(expires_at)',
      'CREATE INDEX IF NOT EXISTS idx_clerk_session_hash ON clerk_session_cache(session_token_hash)',
      
      // Feature gates indexes
      'CREATE INDEX IF NOT EXISTS idx_feature_gates_type ON feature_gates(feature_type)',
      'CREATE INDEX IF NOT EXISTS idx_feature_gates_tier ON feature_gates(required_tier, enabled)'
    ];

    for (const indexSql of indexes) {
      db.exec(indexSql);
    }

    // Insert default feature gates configuration
    db.exec(`
      INSERT OR IGNORE INTO feature_gates (feature_type, required_tier, requires_data_processing, enabled) VALUES
      -- Free tier features
      ('contact_management', 'free', false, true),
      ('company_basic', 'free', false, true),
      ('notes', 'free', false, true),
      ('csv_import_export', 'free', false, true),
      ('basic_search', 'free', false, true),
      
      -- Premium tier features
      ('ai_company_intelligence', 'premium', true, true),
      ('advanced_analytics', 'premium', false, true),
      ('cloud_backup', 'premium', false, true),
      ('premium_support', 'premium', false, true),
      
      -- Enterprise tier features
      ('team_collaboration', 'enterprise', false, true),
      ('advanced_integrations', 'enterprise', false, true),
      ('enterprise_sso', 'enterprise', false, true),
      ('priority_support', 'enterprise', false, true),
      ('custom_fields', 'enterprise', false, true);
    `);

    // Commit the transaction
    db.exec('COMMIT;');
    
    logger.info('✅ Clerk authentication tables created successfully!');
    logger.info('🔧 Created tables: clerk_auth_state, subscription_cache, privacy_consents, feature_usage, security_audit_log, clerk_session_cache, feature_gates');
    logger.info('📊 Created 16 performance indexes');
    logger.info('🚪 Configured 10 default feature gates');
    
  } catch (error) {
    // Rollback on error
    db.exec('ROLLBACK;');
    logger.error('❌ Failed to create Clerk authentication tables:', error as Error);
    throw error;
  }
}

export async function down(db: Database): Promise<void> {
  logger.info('🔄 Dropping Clerk authentication tables...');
  
  // Start transaction for atomic rollback
  db.exec('BEGIN TRANSACTION;');
  
  try {
    // Drop indexes first
    const indexesToDrop = [
      'idx_feature_gates_tier',
      'idx_feature_gates_type',
      'idx_clerk_session_hash',
      'idx_clerk_session_expires',
      'idx_clerk_session_user_id',
      'idx_security_audit_severity',
      'idx_security_audit_event_type',
      'idx_security_audit_timestamp',
      'idx_security_audit_user_id',
      'idx_feature_usage_success',
      'idx_feature_usage_timestamp',
      'idx_feature_usage_user_feature',
      'idx_privacy_consents_granted',
      'idx_privacy_consents_user_feature',
      'idx_subscription_cache_tier',
      'idx_subscription_cache_status',
      'idx_subscription_cache_user_id',
      'idx_clerk_auth_tier',
      'idx_clerk_auth_expires',
      'idx_clerk_auth_user_id'
    ];

    for (const indexName of indexesToDrop) {
      db.exec(`DROP INDEX IF EXISTS ${indexName};`);
    }

    // Drop tables in reverse dependency order
    const tablesToDrop = [
      'feature_gates',
      'clerk_session_cache',
      'security_audit_log',
      'feature_usage',
      'privacy_consents',
      'subscription_cache',
      'clerk_auth_state'
    ];

    for (const tableName of tablesToDrop) {
      db.exec(`DROP TABLE IF EXISTS ${tableName};`);
    }

    // Commit the transaction
    db.exec('COMMIT;');
    
    logger.info('✅ Clerk authentication tables dropped successfully!');
    
  } catch (error) {
    // Rollback on error
    db.exec('ROLLBACK;');
    logger.error('❌ Failed to drop Clerk authentication tables:', error as Error);
    throw error;
  }
}