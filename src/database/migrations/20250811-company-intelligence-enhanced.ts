/**
 * Migration: company-intelligence-enhanced
 * Created at: 2025-08-11T14:30:00.000Z
 * Creates optimized tables for enhanced company intelligence features
 */
import { Database } from 'better-sqlite3';
import { logger } from '../../utils/logger';

export async function up(db: Database): Promise<void> {
  logger.info('🔄 Creating enhanced company intelligence tables...');
  
  db.exec(`
    -- Create company_intelligence table for optimized company data queries
    CREATE TABLE IF NOT EXISTS company_intelligence (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      
      -- Basic company info (indexed columns for performance)
      industry TEXT,
      sector TEXT, 
      size_category TEXT, -- 'startup', 'small', 'medium', 'enterprise'
      employee_count INTEGER,
      revenue_range TEXT,
      founded_year INTEGER,
      
      -- Geographic info
      headquarters_city TEXT,
      headquarters_state TEXT,
      headquarters_country TEXT,
      
      -- External identifiers
      domain TEXT,
      linkedin_slug TEXT,
      crunchbase_permalink TEXT,
      stock_symbol TEXT,
      
      -- AI-generated insights (local processing)
      company_description TEXT,
      technology_stack TEXT, -- JSON array
      business_model TEXT,
      
      -- Confidence and audit
      overall_confidence_score REAL DEFAULT 0.0,
      last_enriched_at DATETIME,
      enrichment_source TEXT, -- 'ai_local', 'domain_extraction', 'manual'
      
      -- External data placeholders (for future MVP enhancement)
      external_data_enabled BOOLEAN DEFAULT FALSE,
      external_data_consent_date DATETIME,
      external_data_ttl DATETIME,
      
      -- Timestamps
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      
      UNIQUE(company_id)
    );

    -- Create company_enrichment_history for audit trail
    CREATE TABLE IF NOT EXISTS company_enrichment_history (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      enrichment_type TEXT NOT NULL, -- 'industry_classification', 'size_estimation', 'confidence_update', etc.
      field_name TEXT NOT NULL,
      old_value TEXT,
      new_value TEXT,
      confidence_score REAL,
      source TEXT NOT NULL, -- 'ai_llm', 'domain_analysis', 'manual_entry', 'deduplication'
      reasoning TEXT, -- AI explanation or reasoning
      user_id TEXT, -- For manual entries
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Create company_deduplication_log for merge operations
    CREATE TABLE IF NOT EXISTS company_deduplication_log (
      id TEXT PRIMARY KEY,
      primary_company_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      duplicate_company_id TEXT NOT NULL, -- May reference deleted entity
      operation_type TEXT NOT NULL, -- 'merge', 'mark_duplicate', 'false_positive'
      confidence_score REAL,
      similarity_factors TEXT, -- JSON with similarity breakdown
      user_decision TEXT, -- 'auto', 'manual_approve', 'manual_reject'
      preserved_data TEXT, -- JSON with data preservation decisions
      relationships_transferred INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Create company_external_data table (placeholder for future external enrichment)
    CREATE TABLE IF NOT EXISTS company_external_data (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      
      -- Market data (with TTL for privacy compliance)
      market_cap BIGINT,
      funding_raised BIGINT,
      last_funding_round TEXT,
      recent_news_summary TEXT,
      competitor_mentions TEXT, -- JSON array
      leadership_info TEXT, -- JSON with CEO, executives
      
      -- Data lifecycle and privacy
      data_source TEXT NOT NULL, -- 'clearbit', 'crunchbase', 'linkedin', etc.
      fetched_at DATETIME NOT NULL,
      ttl_expires_at DATETIME NOT NULL,
      user_consented BOOLEAN DEFAULT FALSE,
      consent_scope TEXT, -- JSON array of consented data types
      
      -- Processing metadata
      processing_duration_ms INTEGER,
      api_rate_limited BOOLEAN DEFAULT FALSE,
      last_error TEXT,
      
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      
      UNIQUE(company_id, data_source)
    );

    -- Create enrichment_queue for background processing
    CREATE TABLE IF NOT EXISTS enrichment_queue (
      id TEXT PRIMARY KEY,
      job_type TEXT NOT NULL, -- 'bulk_enrichment', 'single_company', 'deduplication_scan'
      payload TEXT NOT NULL, -- JSON with job details
      priority INTEGER DEFAULT 5, -- 1=highest, 10=lowest
      status TEXT DEFAULT 'queued', -- 'queued', 'processing', 'completed', 'failed', 'cancelled'
      
      -- Progress tracking
      total_items INTEGER DEFAULT 0,
      processed_items INTEGER DEFAULT 0,
      failed_items INTEGER DEFAULT 0,
      
      -- Processing metadata
      started_at DATETIME,
      completed_at DATETIME,
      last_heartbeat DATETIME,
      worker_id TEXT,
      error_message TEXT,
      retry_count INTEGER DEFAULT 0,
      max_retries INTEGER DEFAULT 3,
      
      -- Webhook/callback support
      webhook_url TEXT,
      callback_channel TEXT, -- IPC channel for UI updates
      
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Create company_embeddings table for vector similarity caching
    CREATE TABLE IF NOT EXISTS company_embeddings (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      
      -- Embedding data
      features_text TEXT NOT NULL, -- The text that was embedded (for cache validation)
      embedding_vector TEXT NOT NULL, -- JSON array of the Float32Array
      vector_dimension INTEGER NOT NULL,
      model_name TEXT NOT NULL DEFAULT 'Xenova/all-MiniLM-L6-v2',
      
      -- Metadata
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_accessed DATETIME DEFAULT CURRENT_TIMESTAMP,
      access_count INTEGER DEFAULT 1,
      
      UNIQUE(company_id, model_name)
    );

    -- Create high-performance indexes
    CREATE INDEX IF NOT EXISTS idx_company_intelligence_company_id ON company_intelligence(company_id);
    CREATE INDEX IF NOT EXISTS idx_company_intelligence_industry ON company_intelligence(industry);
    CREATE INDEX IF NOT EXISTS idx_company_intelligence_sector ON company_intelligence(industry, sector);
    CREATE INDEX IF NOT EXISTS idx_company_intelligence_size ON company_intelligence(size_category);
    CREATE INDEX IF NOT EXISTS idx_company_intelligence_domain ON company_intelligence(domain);
    CREATE INDEX IF NOT EXISTS idx_company_intelligence_location ON company_intelligence(headquarters_country, headquarters_state);
    CREATE INDEX IF NOT EXISTS idx_company_intelligence_confidence ON company_intelligence(overall_confidence_score);
    CREATE INDEX IF NOT EXISTS idx_company_intelligence_enriched ON company_intelligence(last_enriched_at, enrichment_source);

    -- Composite indexes for common query patterns
    CREATE INDEX IF NOT EXISTS idx_company_intel_industry_size ON company_intelligence(industry, size_category, overall_confidence_score);
    CREATE INDEX IF NOT EXISTS idx_company_intel_location_industry ON company_intelligence(headquarters_country, industry, size_category);
    
    -- History and audit indexes
    CREATE INDEX IF NOT EXISTS idx_enrichment_history_company ON company_enrichment_history(company_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_enrichment_history_type ON company_enrichment_history(enrichment_type, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_enrichment_history_source ON company_enrichment_history(source, created_at DESC);
    
    -- Deduplication indexes
    CREATE INDEX IF NOT EXISTS idx_dedup_log_primary ON company_deduplication_log(primary_company_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_dedup_log_duplicate ON company_deduplication_log(duplicate_company_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_dedup_log_operation ON company_deduplication_log(operation_type, created_at DESC);
    
    -- External data indexes
    CREATE INDEX IF NOT EXISTS idx_external_data_company ON company_external_data(company_id);
    CREATE INDEX IF NOT EXISTS idx_external_data_source ON company_external_data(data_source, fetched_at DESC);
    CREATE INDEX IF NOT EXISTS idx_external_data_ttl ON company_external_data(ttl_expires_at);
    CREATE INDEX IF NOT EXISTS idx_external_data_consent ON company_external_data(user_consented, consent_scope);
    
    -- Queue indexes
    CREATE INDEX IF NOT EXISTS idx_queue_status_priority ON enrichment_queue(status, priority, created_at);
    CREATE INDEX IF NOT EXISTS idx_queue_type_status ON enrichment_queue(job_type, status, created_at);
    CREATE INDEX IF NOT EXISTS idx_queue_worker ON enrichment_queue(worker_id, last_heartbeat);
    CREATE INDEX IF NOT EXISTS idx_queue_retry ON enrichment_queue(retry_count, max_retries, status);
    
    -- Embeddings indexes
    CREATE INDEX IF NOT EXISTS idx_embeddings_company ON company_embeddings(company_id);
    CREATE INDEX IF NOT EXISTS idx_embeddings_model ON company_embeddings(model_name, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_embeddings_access ON company_embeddings(last_accessed DESC);
    CREATE INDEX IF NOT EXISTS idx_embeddings_features_hash ON company_embeddings(company_id, features_text);
    
    -- Create triggers for automatic timestamp updates
    CREATE TRIGGER IF NOT EXISTS update_company_intelligence_timestamp 
    AFTER UPDATE ON company_intelligence
    BEGIN
      UPDATE company_intelligence SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
    END;
    
    CREATE TRIGGER IF NOT EXISTS update_enrichment_queue_timestamp 
    AFTER UPDATE ON enrichment_queue
    BEGIN
      UPDATE enrichment_queue SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
    END;

    -- Create view for optimized company queries
    CREATE VIEW IF NOT EXISTS v_company_with_intelligence AS
    SELECT 
      e.id,
      e.name,
      e.created_at as entity_created_at,
      e.updated_at as entity_updated_at,
      ci.industry,
      ci.sector,
      ci.size_category,
      ci.employee_count,
      ci.revenue_range,
      ci.founded_year,
      ci.headquarters_city,
      ci.headquarters_state,
      ci.headquarters_country,
      ci.domain,
      ci.linkedin_slug,
      ci.company_description,
      ci.technology_stack,
      ci.business_model,
      ci.overall_confidence_score,
      ci.last_enriched_at,
      ci.enrichment_source,
      ci.external_data_enabled,
      JSON_EXTRACT(e.properties, '$.website') as website,
      JSON_EXTRACT(e.properties, '$.location') as fallback_location,
      JSON_EXTRACT(e.properties, '$.ceo') as ceo
    FROM entities e
    LEFT JOIN company_intelligence ci ON e.id = ci.company_id
    WHERE e.type = 'company';
  `);
  
  logger.info('✅ Enhanced company intelligence tables created successfully!');
}

export async function down(db: Database): Promise<void> {
  logger.info('🔄 Dropping enhanced company intelligence tables...');
  
  db.exec(`
    -- Drop view first
    DROP VIEW IF EXISTS v_company_with_intelligence;
    
    -- Drop triggers
    DROP TRIGGER IF EXISTS update_enrichment_queue_timestamp;
    DROP TRIGGER IF EXISTS update_company_intelligence_timestamp;
    
    -- Drop indexes
    DROP INDEX IF EXISTS idx_embeddings_features_hash;
    DROP INDEX IF EXISTS idx_embeddings_access;
    DROP INDEX IF EXISTS idx_embeddings_model;
    DROP INDEX IF EXISTS idx_embeddings_company;
    DROP INDEX IF EXISTS idx_queue_retry;
    DROP INDEX IF EXISTS idx_queue_worker;
    DROP INDEX IF EXISTS idx_queue_type_status;
    DROP INDEX IF EXISTS idx_queue_status_priority;
    DROP INDEX IF EXISTS idx_external_data_consent;
    DROP INDEX IF EXISTS idx_external_data_ttl;
    DROP INDEX IF EXISTS idx_external_data_source;
    DROP INDEX IF EXISTS idx_external_data_company;
    DROP INDEX IF EXISTS idx_dedup_log_operation;
    DROP INDEX IF EXISTS idx_dedup_log_duplicate;
    DROP INDEX IF EXISTS idx_dedup_log_primary;
    DROP INDEX IF EXISTS idx_enrichment_history_source;
    DROP INDEX IF EXISTS idx_enrichment_history_type;
    DROP INDEX IF EXISTS idx_enrichment_history_company;
    DROP INDEX IF EXISTS idx_company_intel_location_industry;
    DROP INDEX IF EXISTS idx_company_intel_industry_size;
    DROP INDEX IF EXISTS idx_company_intelligence_enriched;
    DROP INDEX IF EXISTS idx_company_intelligence_confidence;
    DROP INDEX IF EXISTS idx_company_intelligence_location;
    DROP INDEX IF EXISTS idx_company_intelligence_domain;
    DROP INDEX IF EXISTS idx_company_intelligence_size;
    DROP INDEX IF EXISTS idx_company_intelligence_sector;
    DROP INDEX IF EXISTS idx_company_intelligence_industry;
    DROP INDEX IF EXISTS idx_company_intelligence_company_id;
    
    -- Drop tables in reverse order
    DROP TABLE IF EXISTS enrichment_queue;
    DROP TABLE IF EXISTS company_embeddings;
    DROP TABLE IF EXISTS company_external_data;
    DROP TABLE IF EXISTS company_deduplication_log;
    DROP TABLE IF EXISTS company_enrichment_history;
    DROP TABLE IF EXISTS company_intelligence;
  `);
  
  logger.info('✅ Enhanced company intelligence tables rollback completed!');
}