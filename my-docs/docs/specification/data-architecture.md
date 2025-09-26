# PersonalFlow CRM - Data Architecture & Database Schema

## Overview

This document defines the comprehensive data architecture and database schema for PersonalFlow CRM, designed to support privacy-first relationship management with intelligent company analysis and network mapping capabilities.

---

## Database Architecture Principles

### **1. Privacy-First Design**
- All data stored locally in encrypted SQLite database
- Field-level encryption for sensitive information
- User control over data retention and deletion
- Comprehensive audit trails for compliance

### **2. Scalability for Growth**
- Optimized for 50,000+ contacts per user
- Strategic indexing for fast queries (&lt;300ms)
- Efficient schema design with proper normalization
- Background processing for heavy operations

### **3. Relationship Intelligence**
- Rich relationship modeling between entities
- Temporal data support for career tracking
- Knowledge graph foundations
- Company hierarchy and network mapping

### **4. Data Integrity**
- Foreign key constraints and referential integrity
- Data validation at database level
- Transaction support for complex operations
- Backup and recovery mechanisms

---

## Core Database Schema

### **Users Table**
```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    email VARCHAR(255) UNIQUE NOT NULL,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    profile_image_url VARCHAR(500),
    
    -- Privacy settings
    privacy_level INTEGER DEFAULT 1, -- 1=standard, 2=high, 3=maximum
    data_retention_months INTEGER DEFAULT 120, -- 10 years default
    analytics_consent BOOLEAN DEFAULT FALSE,
    external_enrichment_consent BOOLEAN DEFAULT FALSE,
    
    -- Security
    biometric_enabled BOOLEAN DEFAULT FALSE,
    encryption_key_id VARCHAR(100),
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_login_at TIMESTAMP,
    
    -- Soft delete
    deleted_at TIMESTAMP NULL
);

-- Indexes
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_deleted ON users(deleted_at) WHERE deleted_at IS NULL;
```

### **Companies Table**
```sql
CREATE TABLE companies (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    name VARCHAR(255) NOT NULL,
    legal_name VARCHAR(255),
    domain VARCHAR(255),
    website_url VARCHAR(500),
    
    -- Company details
    industry VARCHAR(100),
    industry_code VARCHAR(10), -- NAICS/SIC codes
    company_size VARCHAR(50), -- startup, small, medium, large, enterprise
    employee_count_range VARCHAR(50), -- 1-10, 11-50, 51-200, etc.
    annual_revenue_range VARCHAR(50),
    founded_year INTEGER,
    
    -- Location
    headquarters_country VARCHAR(100),
    headquarters_state VARCHAR(100),
    headquarters_city VARCHAR(100),
    headquarters_address TEXT,
    timezone VARCHAR(50),
    
    -- Intelligence metadata
    extraction_confidence REAL DEFAULT 1.0, -- 0.0-1.0 confidence score
    data_source VARCHAR(50) DEFAULT 'manual', -- manual, email_extraction, enrichment
    last_enriched_at TIMESTAMP,
    enrichment_provider VARCHAR(100),
    
    -- Status and verification
    is_verified BOOLEAN DEFAULT FALSE,
    verification_source VARCHAR(100),
    status VARCHAR(50) DEFAULT 'active', -- active, inactive, acquired, merged
    
    -- Privacy and consent
    enrichment_consent BOOLEAN DEFAULT FALSE,
    data_processing_consent BOOLEAN DEFAULT TRUE,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL
);

-- Indexes for performance
CREATE INDEX idx_companies_domain ON companies(domain) WHERE domain IS NOT NULL;
CREATE INDEX idx_companies_name ON companies(name);
CREATE INDEX idx_companies_industry ON companies(industry);
CREATE INDEX idx_companies_size ON companies(company_size);
CREATE INDEX idx_companies_deleted ON companies(deleted_at) WHERE deleted_at IS NULL;

-- Full-text search index
CREATE VIRTUAL TABLE companies_fts USING fts5(
    name, legal_name, domain, industry, 
    content='companies',
    content_rowid='rowid'
);
```

### **Contacts Table** (Enhanced)
```sql
CREATE TABLE contacts (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    
    -- Basic information
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    full_name VARCHAR(200) GENERATED ALWAYS AS (
        CASE 
            WHEN first_name IS NOT NULL AND last_name IS NOT NULL 
            THEN first_name || ' ' || last_name
            ELSE COALESCE(first_name, last_name, 'Unknown')
        END
    ) STORED,
    display_name VARCHAR(200),
    nickname VARCHAR(100),
    
    -- Contact information
    primary_email VARCHAR(255),
    personal_email VARCHAR(255),
    work_email VARCHAR(255),
    primary_phone VARCHAR(50),
    mobile_phone VARCHAR(50),
    work_phone VARCHAR(50),
    
    -- Professional information
    current_company_id UUID REFERENCES companies(id),
    current_job_title VARCHAR(255),
    current_department VARCHAR(100),
    linkedin_url VARCHAR(500),
    twitter_handle VARCHAR(100),
    
    -- Personal information  
    birthday DATE,
    anniversary DATE,
    spouse_name VARCHAR(200),
    children_count INTEGER,
    
    -- Location
    country VARCHAR(100),
    state VARCHAR(100),
    city VARCHAR(100),
    address TEXT,
    timezone VARCHAR(50),
    
    -- Relationship metadata
    relationship_type VARCHAR(100), -- colleague, friend, client, prospect, etc.
    relationship_strength INTEGER DEFAULT 3, -- 1-5 scale
    how_we_met TEXT,
    mutual_connections INTEGER DEFAULT 0,
    
    -- Interaction tracking
    last_interaction_at TIMESTAMP,
    last_interaction_type VARCHAR(100),
    interaction_count INTEGER DEFAULT 0,
    email_interaction_count INTEGER DEFAULT 0,
    meeting_interaction_count INTEGER DEFAULT 0,
    
    -- Intelligence and tags
    ai_summary TEXT, -- AI-generated summary of relationship
    personal_notes TEXT ENCRYPTED, -- User's private notes
    tags TEXT, -- JSON array of tags
    categories TEXT, -- JSON array of categories
    
    -- Data sources and confidence
    data_source VARCHAR(50) DEFAULT 'manual', -- manual, gmail, linkedin, import
    data_confidence REAL DEFAULT 1.0,
    last_verified_at TIMESTAMP,
    
    -- Privacy settings
    is_sensitive BOOLEAN DEFAULT FALSE, -- Extra privacy protection
    sharing_consent BOOLEAN DEFAULT FALSE,
    
    -- Profile and media
    profile_image_url VARCHAR(500),
    profile_image_data BLOB ENCRYPTED, -- Locally stored image
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL
);

-- Performance indexes
CREATE INDEX idx_contacts_user_id ON contacts(user_id);
CREATE INDEX idx_contacts_company_id ON contacts(current_company_id);
CREATE INDEX idx_contacts_email ON contacts(primary_email);
CREATE INDEX idx_contacts_name ON contacts(first_name, last_name);
CREATE INDEX idx_contacts_last_interaction ON contacts(last_interaction_at DESC);
CREATE INDEX idx_contacts_relationship ON contacts(relationship_strength, relationship_type);
CREATE INDEX idx_contacts_deleted ON contacts(deleted_at) WHERE deleted_at IS NULL;

-- Composite indexes for common queries
CREATE INDEX idx_contacts_company_active ON contacts(current_company_id, deleted_at) 
    WHERE deleted_at IS NULL;
CREATE INDEX idx_contacts_user_company ON contacts(user_id, current_company_id);

-- Full-text search
CREATE VIRTUAL TABLE contacts_fts USING fts5(
    first_name, last_name, display_name, primary_email, 
    current_job_title, personal_notes, ai_summary,
    content='contacts',
    content_rowid='rowid'
);
```

### **Employment Relationships Table**
```sql
CREATE TABLE employment_relationships (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    
    -- Position details
    job_title VARCHAR(255),
    department VARCHAR(100),
    division VARCHAR(100),
    level VARCHAR(100), -- junior, senior, director, vp, c-level
    employment_type VARCHAR(50), -- full_time, part_time, contractor, intern
    
    -- Temporal information
    start_date DATE,
    end_date DATE,
    is_current BOOLEAN DEFAULT FALSE,
    duration_months INTEGER GENERATED ALWAYS AS (
        CASE 
            WHEN start_date IS NOT NULL THEN
                CASE 
                    WHEN end_date IS NOT NULL 
                    THEN CAST((julianday(end_date) - julianday(start_date)) / 30.44 AS INTEGER)
                    ELSE CAST((julianday('now') - julianday(start_date)) / 30.44 AS INTEGER)
                END
            ELSE NULL
        END
    ) STORED,
    
    -- Metadata
    confidence_score REAL DEFAULT 1.0,
    data_source VARCHAR(50) DEFAULT 'manual', -- manual, linkedin, email_detection
    verification_status VARCHAR(50) DEFAULT 'unverified', -- verified, unverified, disputed
    
    -- Additional context
    reporting_manager_contact_id UUID REFERENCES contacts(id),
    team_size INTEGER,
    responsibilities TEXT,
    achievements TEXT,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,
    
    -- Constraints
    UNIQUE(contact_id, company_id, start_date),
    CHECK (start_date <= COALESCE(end_date, DATE('now')))
);

-- Indexes
CREATE INDEX idx_employment_contact ON employment_relationships(contact_id);
CREATE INDEX idx_employment_company ON employment_relationships(company_id);
CREATE INDEX idx_employment_current ON employment_relationships(is_current, end_date);
CREATE INDEX idx_employment_temporal ON employment_relationships(start_date, end_date);
CREATE INDEX idx_employment_company_current ON employment_relationships(company_id, is_current);

-- Trigger to maintain is_current field
CREATE TRIGGER maintain_current_employment
AFTER INSERT ON employment_relationships
BEGIN
    UPDATE employment_relationships 
    SET is_current = FALSE 
    WHERE contact_id = NEW.contact_id 
    AND id != NEW.id 
    AND NEW.is_current = TRUE;
END;
```

### **Interactions Table** (Enhanced)
```sql
CREATE TABLE interactions (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    
    -- Interaction details
    type VARCHAR(100) NOT NULL, -- email, call, meeting, linkedin, note, etc.
    subject VARCHAR(255),
    content TEXT ENCRYPTED, -- Interaction notes/summary
    outcome VARCHAR(100), -- positive, negative, neutral, follow_up_needed
    
    -- Temporal information
    interaction_date TIMESTAMP NOT NULL,
    duration_minutes INTEGER,
    
    -- Context and location
    location VARCHAR(255),
    platform VARCHAR(100), -- gmail, zoom, linkedin, in_person, etc.
    meeting_type VARCHAR(100), -- one_on_one, group, conference, etc.
    
    -- Related entities
    related_company_id UUID REFERENCES companies(id),
    related_opportunity_id UUID, -- Future opportunity tracking
    parent_interaction_id UUID REFERENCES interactions(id), -- For follow-ups
    
    -- Metadata and tracking
    is_outbound BOOLEAN DEFAULT TRUE, -- Did user initiate?
    response_time_hours INTEGER, -- How long to respond
    sentiment_score REAL, -- -1.0 to 1.0, AI-analyzed sentiment
    importance_level INTEGER DEFAULT 3, -- 1-5 scale
    
    -- AI analysis
    ai_summary TEXT, -- AI-generated interaction summary
    extracted_entities TEXT, -- JSON of people, companies, topics mentioned
    action_items TEXT, -- JSON array of follow-up actions
    
    -- Privacy and consent
    is_sensitive BOOLEAN DEFAULT FALSE,
    sharing_consent BOOLEAN DEFAULT FALSE,
    
    -- External references
    external_id VARCHAR(255), -- Gmail message ID, calendar event ID, etc.
    external_url VARCHAR(500), -- Link to external resource
    
    -- Attachments and media
    has_attachments BOOLEAN DEFAULT FALSE,
    attachment_count INTEGER DEFAULT 0,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL
);

-- Performance indexes
CREATE INDEX idx_interactions_contact ON interactions(contact_id);
CREATE INDEX idx_interactions_date ON interactions(interaction_date DESC);
CREATE INDEX idx_interactions_type ON interactions(type);
CREATE INDEX idx_interactions_user_date ON interactions(user_id, interaction_date DESC);
CREATE INDEX idx_interactions_contact_date ON interactions(contact_id, interaction_date DESC);
CREATE INDEX idx_interactions_company ON interactions(related_company_id);
CREATE INDEX idx_interactions_deleted ON interactions(deleted_at) WHERE deleted_at IS NULL;

-- Full-text search for interaction content
CREATE VIRTUAL TABLE interactions_fts USING fts5(
    subject, content, ai_summary, location,
    content='interactions',
    content_rowid='rowid'
);
```

### **Reminders Table** (Enhanced)
```sql
CREATE TABLE reminders (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    
    -- Reminder details
    title VARCHAR(255) NOT NULL,
    description TEXT,
    type VARCHAR(100) DEFAULT 'follow_up', -- follow_up, birthday, anniversary, meeting, call
    priority INTEGER DEFAULT 3, -- 1-5 scale
    
    -- Scheduling
    due_date TIMESTAMP NOT NULL,
    due_time TIME,
    timezone VARCHAR(50),
    
    -- Recurrence
    is_recurring BOOLEAN DEFAULT FALSE,
    recurrence_pattern VARCHAR(100), -- daily, weekly, monthly, yearly, custom
    recurrence_interval INTEGER DEFAULT 1,
    recurrence_end_date DATE,
    parent_reminder_id UUID REFERENCES reminders(id), -- For recurring series
    
    -- Status and completion
    status VARCHAR(50) DEFAULT 'pending', -- pending, completed, snoozed, cancelled
    completed_at TIMESTAMP,
    completed_notes TEXT,
    snooze_until TIMESTAMP,
    snooze_count INTEGER DEFAULT 0,
    
    -- AI and automation
    is_auto_generated BOOLEAN DEFAULT FALSE,
    auto_generation_rule VARCHAR(100), -- last_interaction, birthday, etc.
    suggested_actions TEXT, -- JSON array of AI-suggested actions
    
    -- Related entities
    related_company_id UUID REFERENCES companies(id),
    related_interaction_id UUID REFERENCES interactions(id),
    
    -- Notification settings
    notification_methods TEXT, -- JSON: ["desktop", "email", "mobile"]
    advance_notification_hours INTEGER DEFAULT 24,
    
    -- Context and preparation
    preparation_notes TEXT,
    relevant_context TEXT, -- AI-generated context for the reminder
    last_interaction_summary TEXT,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,
    
    -- Constraints
    CHECK (due_date > created_at)
);

-- Indexes
CREATE INDEX idx_reminders_contact ON reminders(contact_id);
CREATE INDEX idx_reminders_due_date ON reminders(due_date);
CREATE INDEX idx_reminders_status ON reminders(status);
CREATE INDEX idx_reminders_user_due ON reminders(user_id, due_date);
CREATE INDEX idx_reminders_pending ON reminders(status, due_date) 
    WHERE status = 'pending';
CREATE INDEX idx_reminders_recurring ON reminders(is_recurring, parent_reminder_id);
```

### **Company Hierarchies Table**
```sql
CREATE TABLE company_hierarchies (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    parent_company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    child_company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    
    -- Relationship details
    relationship_type VARCHAR(100) NOT NULL, -- subsidiary, division, acquired, merged, partner
    ownership_percentage REAL, -- 0.0-100.0 for ownership stakes
    
    -- Temporal information
    effective_date DATE NOT NULL,
    end_date DATE,
    is_active BOOLEAN DEFAULT TRUE,
    
    -- Transaction details (for acquisitions/mergers)
    transaction_value DECIMAL(15,2),
    transaction_currency VARCHAR(10) DEFAULT 'USD',
    announcement_date DATE,
    
    -- Metadata
    data_source VARCHAR(100) DEFAULT 'manual',
    confidence_score REAL DEFAULT 1.0,
    verification_status VARCHAR(50) DEFAULT 'unverified',
    
    -- Additional context
    notes TEXT,
    public_announcement_url VARCHAR(500),
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,
    
    -- Constraints
    UNIQUE(parent_company_id, child_company_id, effective_date),
    CHECK (parent_company_id != child_company_id),
    CHECK (effective_date <= COALESCE(end_date, DATE('now')))
);

-- Indexes for hierarchy queries
CREATE INDEX idx_hierarchy_parent ON company_hierarchies(parent_company_id);
CREATE INDEX idx_hierarchy_child ON company_hierarchies(child_company_id);
CREATE INDEX idx_hierarchy_active ON company_hierarchies(is_active, effective_date);
CREATE INDEX idx_hierarchy_temporal ON company_hierarchies(effective_date, end_date);
```

### **Contact Tags Table** (Enhanced)
```sql
CREATE TABLE contact_tags (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    
    -- Tag details
    tag_name VARCHAR(100) NOT NULL,
    tag_category VARCHAR(100), -- company, industry, skill, interest, relationship, etc.
    tag_type VARCHAR(50) DEFAULT 'manual', -- manual, auto_company, auto_industry, auto_ai
    
    -- Company relationship (for company-derived tags)
    related_company_id UUID REFERENCES companies(id),
    
    -- Tag metadata
    confidence_score REAL DEFAULT 1.0,
    data_source VARCHAR(100) DEFAULT 'manual',
    
    -- Color and display
    color_hex VARCHAR(7), -- #RRGGBB format
    is_highlighted BOOLEAN DEFAULT FALSE,
    
    -- Usage tracking
    usage_count INTEGER DEFAULT 1,
    last_used_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL,
    
    -- Constraints
    UNIQUE(contact_id, tag_name, tag_category)
);

-- Indexes
CREATE INDEX idx_tags_contact ON contact_tags(contact_id);
CREATE INDEX idx_tags_name ON contact_tags(tag_name);
CREATE INDEX idx_tags_category ON contact_tags(tag_category);
CREATE INDEX idx_tags_type ON contact_tags(tag_type);
CREATE INDEX idx_tags_company ON contact_tags(related_company_id);
CREATE INDEX idx_tags_usage ON contact_tags(usage_count DESC, last_used_at DESC);
```

---

## Intelligence and Analytics Tables

### **Contact Embeddings Table** (Phase 2)
```sql
CREATE TABLE contact_embeddings (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    
    -- Embedding data
    embedding_vector BLOB NOT NULL, -- Serialized vector data
    vector_dimensions INTEGER NOT NULL DEFAULT 384,
    model_name VARCHAR(100) NOT NULL,
    model_version VARCHAR(50) NOT NULL,
    
    -- Source and content
    source_fields TEXT, -- JSON array of fields used for embedding
    content_hash VARCHAR(64), -- SHA-256 of source content
    
    -- Metadata
    embedding_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    is_current BOOLEAN DEFAULT TRUE,
    quality_score REAL, -- 0.0-1.0 embedding quality
    
    -- Performance tracking
    generation_time_ms INTEGER,
    token_count INTEGER,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Constraints
    UNIQUE(contact_id, model_name, model_version, content_hash)
);

-- Indexes
CREATE INDEX idx_embeddings_contact ON contact_embeddings(contact_id);
CREATE INDEX idx_embeddings_current ON contact_embeddings(is_current, model_name);
CREATE INDEX idx_embeddings_model ON contact_embeddings(model_name, model_version);
```

### **Network Connections Table** (Phase 2)
```sql
CREATE TABLE network_connections (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    contact1_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    contact2_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    
    -- Connection strength and analysis
    connection_strength REAL DEFAULT 0.5, -- 0.0-1.0 calculated strength
    connection_type VARCHAR(100), -- colleagues, mutual_contacts, same_company, etc.
    
    -- Connection paths
    shortest_path_length INTEGER,
    connection_path TEXT, -- JSON array of connection path
    mutual_companies INTEGER DEFAULT 0,
    mutual_connections INTEGER DEFAULT 0,
    
    -- Temporal analysis
    connection_start_date DATE,
    connection_end_date DATE,
    overlap_months INTEGER,
    
    -- Interaction analysis
    mutual_interactions INTEGER DEFAULT 0,
    last_mutual_interaction TIMESTAMP,
    
    -- Analysis metadata
    analysis_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    analysis_version VARCHAR(20),
    confidence_score REAL DEFAULT 0.5,
    
    -- Manual overrides
    user_assigned_strength REAL,
    user_notes TEXT,
    is_hidden BOOLEAN DEFAULT FALSE,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Constraints
    UNIQUE(contact1_id, contact2_id),
    CHECK (contact1_id < contact2_id), -- Ensure ordered pairs
    CHECK (connection_strength BETWEEN 0.0 AND 1.0)
);

-- Indexes for network analysis
CREATE INDEX idx_connections_contact1 ON network_connections(contact1_id);
CREATE INDEX idx_connections_contact2 ON network_connections(contact2_id);
CREATE INDEX idx_connections_strength ON network_connections(connection_strength DESC);
CREATE INDEX idx_connections_type ON network_connections(connection_type);
```

### **Company Intelligence Table** (Phase 2)
```sql
CREATE TABLE company_intelligence (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    
    -- Intelligence data
    intelligence_type VARCHAR(100) NOT NULL, -- industry_analysis, competitor_analysis, news, etc.
    data_payload TEXT NOT NULL, -- JSON data specific to intelligence type
    
    -- Source and confidence
    data_source VARCHAR(100) NOT NULL, -- ai_analysis, web_scraping, user_input, etc.
    confidence_score REAL DEFAULT 0.5,
    source_url VARCHAR(500),
    
    -- Temporal information
    data_date DATE, -- Date the intelligence data refers to
    expiry_date DATE, -- When this intelligence expires
    is_current BOOLEAN DEFAULT TRUE,
    
    -- Processing metadata
    processing_model VARCHAR(100),
    processing_version VARCHAR(50),
    processing_time_ms INTEGER,
    
    -- User interaction
    user_rating INTEGER, -- 1-5 user rating of intelligence quality
    user_feedback TEXT,
    is_verified BOOLEAN DEFAULT FALSE,
    verified_by_user_at TIMESTAMP,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP NULL
);

-- Indexes
CREATE INDEX idx_intelligence_company ON company_intelligence(company_id);
CREATE INDEX idx_intelligence_type ON company_intelligence(intelligence_type);
CREATE INDEX idx_intelligence_date ON company_intelligence(data_date DESC);
CREATE INDEX idx_intelligence_current ON company_intelligence(is_current, expiry_date);
```

---

## Security and Audit Tables

### **Audit Logs Table**
```sql
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    user_id UUID REFERENCES users(id),
    
    -- Operation details
    table_name VARCHAR(100) NOT NULL,
    record_id UUID,
    operation VARCHAR(50) NOT NULL, -- SELECT, INSERT, UPDATE, DELETE
    
    -- Data tracking
    old_values TEXT, -- JSON of previous values
    new_values TEXT, -- JSON of new values
    changed_fields TEXT, -- JSON array of changed field names
    
    -- Context
    source_ip VARCHAR(45), -- IPv4/IPv6 address
    user_agent TEXT,
    session_id VARCHAR(255),
    api_endpoint VARCHAR(255),
    
    -- GDPR and compliance
    data_category VARCHAR(100), -- personal, company, interaction, etc.
    processing_purpose VARCHAR(255), -- user_management, contact_analysis, etc.
    legal_basis VARCHAR(100), -- consent, legitimate_interest, etc.
    
    -- Timestamp
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for audit queries
CREATE INDEX idx_audit_user ON audit_logs(user_id);
CREATE INDEX idx_audit_table ON audit_logs(table_name);
CREATE INDEX idx_audit_operation ON audit_logs(operation);
CREATE INDEX idx_audit_timestamp ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_record ON audit_logs(table_name, record_id);
```

### **Data Consent Table**
```sql
CREATE TABLE data_consent (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    
    -- Consent details
    consent_type VARCHAR(100) NOT NULL, -- analytics, ai_processing, external_enrichment, etc.
    consent_granted BOOLEAN NOT NULL,
    consent_version VARCHAR(20) NOT NULL,
    
    -- Legal and compliance
    legal_basis VARCHAR(100), -- gdpr_consent, ccpa_consent, legitimate_interest
    consent_text TEXT, -- The actual consent text shown to user
    processing_purposes TEXT, -- JSON array of processing purposes
    
    -- Temporal tracking
    granted_at TIMESTAMP,
    withdrawn_at TIMESTAMP,
    expires_at TIMESTAMP,
    
    -- Source and context
    consent_method VARCHAR(100), -- ui_dialog, api_call, import
    ip_address VARCHAR(45),
    user_agent TEXT,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX idx_consent_user ON data_consent(user_id);
CREATE INDEX idx_consent_type ON data_consent(consent_type);
CREATE INDEX idx_consent_granted ON data_consent(consent_granted);
CREATE INDEX idx_consent_current ON data_consent(user_id, consent_type, withdrawn_at) 
    WHERE withdrawn_at IS NULL;
```

---

## Performance Optimization

### **Database Configuration**
```sql
-- SQLite performance optimizations
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA cache_size = -64000; -- 64MB cache
PRAGMA temp_store = MEMORY;
PRAGMA mmap_size = 268435456; -- 256MB memory map
PRAGMA optimize;

-- Enable foreign key constraints
PRAGMA foreign_keys = ON;

-- Auto-vacuum for space management
PRAGMA auto_vacuum = INCREMENTAL;
```

### **Query Optimization Patterns**
```sql
-- Efficient contact search with company info
SELECT 
    c.id, c.first_name, c.last_name, c.primary_email,
    c.current_job_title, co.name as company_name, co.industry
FROM contacts c
LEFT JOIN companies co ON c.current_company_id = co.id
WHERE c.deleted_at IS NULL
    AND c.user_id = ?
    AND (
        c.first_name LIKE ? OR 
        c.last_name LIKE ? OR 
        c.primary_email LIKE ? OR
        co.name LIKE ?
    )
ORDER BY c.last_interaction_at DESC NULLS LAST
LIMIT 50;

-- Company employee aggregation
SELECT 
    co.id, co.name, co.industry,
    COUNT(c.id) as employee_count,
    MAX(i.interaction_date) as last_interaction
FROM companies co
LEFT JOIN contacts c ON co.id = c.current_company_id AND c.deleted_at IS NULL
LEFT JOIN interactions i ON c.id = i.contact_id
WHERE co.deleted_at IS NULL
GROUP BY co.id, co.name, co.industry
HAVING employee_count > 0
ORDER BY employee_count DESC;
```

### **Backup and Recovery**
```sql
-- Incremental backup strategy
CREATE TABLE backup_metadata (
    id UUID PRIMARY KEY DEFAULT (uuid()),
    backup_type VARCHAR(50) NOT NULL, -- full, incremental
    backup_path VARCHAR(500) NOT NULL,
    backup_size_bytes INTEGER,
    checksum VARCHAR(64),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Data retention policy
CREATE TRIGGER enforce_data_retention
AFTER UPDATE ON users
WHEN NEW.data_retention_months IS NOT NULL
BEGIN
    DELETE FROM interactions 
    WHERE user_id = NEW.id 
    AND created_at < datetime('now', '-' || NEW.data_retention_months || ' months');
    
    DELETE FROM reminders 
    WHERE user_id = NEW.id 
    AND created_at < datetime('now', '-' || NEW.data_retention_months || ' months')
    AND status IN ('completed', 'cancelled');
END;
```

---

## Data Migration Scripts

### **From Existing PersonalFlow Schema**
```sql
-- Migration script to add company intelligence features
ALTER TABLE contacts ADD COLUMN current_company_id UUID REFERENCES companies(id);
ALTER TABLE contacts ADD COLUMN ai_summary TEXT;
ALTER TABLE contacts ADD COLUMN relationship_strength INTEGER DEFAULT 3;

-- Migrate existing company data from string fields
INSERT INTO companies (id, name, domain, created_at)
SELECT 
    uuid(),
    DISTINCT company,
    CASE 
        WHEN email LIKE '%@%.%' THEN SUBSTR(email, INSTR(email, '@') + 1)
        ELSE NULL
    END,
    MIN(created_at)
FROM contacts 
WHERE company IS NOT NULL AND company != ''
GROUP BY company, SUBSTR(email, INSTR(email, '@') + 1);

-- Update contact references
UPDATE contacts 
SET current_company_id = (
    SELECT id FROM companies 
    WHERE companies.name = contacts.company
    LIMIT 1
)
WHERE company IS NOT NULL;
```

### **Import from External CRM Systems**
```sql
-- Salesforce import mapping
CREATE TEMPORARY TABLE salesforce_import (
    sfdc_id TEXT,
    first_name TEXT,
    last_name TEXT,
    email TEXT,
    phone TEXT,
    account_name TEXT,
    title TEXT,
    -- ... other Salesforce fields
);

INSERT INTO companies (name, data_source)
SELECT DISTINCT account_name, 'salesforce_import'
FROM salesforce_import
WHERE account_name IS NOT NULL;

INSERT INTO contacts (
    first_name, last_name, primary_email, primary_phone,
    current_company_id, current_job_title, data_source
)
SELECT 
    si.first_name, si.last_name, si.email, si.phone,
    c.id, si.title, 'salesforce_import'
FROM salesforce_import si
LEFT JOIN companies c ON c.name = si.account_name;
```

---

## Data Validation and Constraints

### **Business Rule Validation**
```sql
-- Ensure unique current employment per contact
CREATE TRIGGER validate_current_employment
BEFORE INSERT ON employment_relationships
WHEN NEW.is_current = TRUE
BEGIN
    SELECT RAISE(ABORT, 'Contact already has a current employment')
    WHERE EXISTS (
        SELECT 1 FROM employment_relationships 
        WHERE contact_id = NEW.contact_id 
        AND is_current = TRUE 
        AND id != NEW.id
    );
END;

-- Validate interaction dates are not in the future
CREATE TRIGGER validate_interaction_date
BEFORE INSERT ON interactions
BEGIN
    SELECT RAISE(ABORT, 'Interaction date cannot be in the future')
    WHERE NEW.interaction_date > datetime('now');
END;

-- Ensure reminder due dates are reasonable
CREATE TRIGGER validate_reminder_date
BEFORE INSERT ON reminders
BEGIN
    SELECT RAISE(ABORT, 'Reminder due date must be in the future')
    WHERE NEW.due_date <= datetime('now');
    
    SELECT RAISE(ABORT, 'Reminder due date too far in future')
    WHERE NEW.due_date > datetime('now', '+10 years');
END;
```

### **Data Quality Checks**
```sql
-- Email format validation
CREATE TRIGGER validate_email_format
BEFORE INSERT ON contacts
WHEN NEW.primary_email IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'Invalid email format')
    WHERE NEW.primary_email NOT GLOB '*@*.*';
END;

-- Phone number normalization
CREATE TRIGGER normalize_phone_numbers
BEFORE INSERT ON contacts
BEGIN
    UPDATE contacts SET 
        primary_phone = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            NEW.primary_phone, '(', ''), ')', ''), '-', ''), ' ', ''), '.', '')
    WHERE NEW.primary_phone IS NOT NULL;
END;
```

---

## Implementation Checklist

### **Phase 1: Foundation Database (Priority 1)**
- [ ] Core schema implementation (users, contacts, companies)
- [ ] Employment relationships tracking
- [ ] Basic interactions and reminders
- [ ] Contact tags and categorization
- [ ] Performance indexes and optimization

### **Phase 2: Intelligence Database (Priority 2)**
- [ ] Contact embeddings for semantic search
- [ ] Network connections analysis
- [ ] Company intelligence storage
- [ ] Advanced analytics tables
- [ ] Full-text search optimization

### **Phase 3: Security and Compliance (Priority 1)**
- [ ] Audit logging implementation
- [ ] Data consent management
- [ ] Encryption key management
- [ ] Backup and recovery procedures
- [ ] GDPR compliance validation

### **Performance and Maintenance**
- [ ] Query performance monitoring
- [ ] Index usage analysis
- [ ] Data retention policy enforcement
- [ ] Database size monitoring and optimization
- [ ] Regular backup and recovery testing

---

**This data architecture provides the foundation for PersonalFlow CRM's evolution from basic contact management to sophisticated relationship intelligence while maintaining optimal performance and privacy compliance.**