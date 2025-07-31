#!/usr/bin/env node

/**
 * Direct Schema Reset Script
 * Directly creates the new schema without going through the migration system
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

// Import the reset migration
const resetMigrationPath = path.join(__dirname, '..', 'src', 'database', 'migrations', '20250731000000-reset-to-graph-schema.ts');

console.log('🔄 Setting up fresh database with graph-ready schema...');

// We'll use a simple approach: directly execute the SQL from our reset migration
// by manually creating a temporary SQLite database and running the schema

const { execSync } = require('child_process');

try {
  const appName = 'personalflow';
  const userDataPath = path.join(os.homedir(), 'Library', 'Application Support', appName);
  const dbPath = path.join(userDataPath, 'database.db');
  
  console.log(`📁 Database path: ${dbPath}`);
  
  // Ensure directory exists
  if (!fs.existsSync(userDataPath)) {
    fs.mkdirSync(userDataPath, { recursive: true });
    console.log('📁 Created user data directory');
  }
  
  // Create a simple SQLite schema directly
  // This is the core schema from our DBML converted to SQLite
  const schemaSql = `
-- Core entities
CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  role TEXT,
  avatar_url TEXT,
  language TEXT DEFAULT 'en',
  timezone TEXT DEFAULT 'UTC',
  theme TEXT DEFAULT 'light',
  encrypted_master_key TEXT NOT NULL,
  biometric_enabled BOOLEAN DEFAULT false,
  last_login_at DATETIME,
  is_active BOOLEAN DEFAULT true,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE contacts (
  id TEXT PRIMARY KEY NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  display_name TEXT,
  notes TEXT,
  bio TEXT,
  last_contacted DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE companies (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  display_name TEXT,
  description TEXT,
  domain TEXT,
  website TEXT,
  industry TEXT,
  sector TEXT,
  size_range TEXT,
  founded_year INTEGER,
  headquarters_location TEXT,
  logo_url TEXT,
  linkedin_url TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Contact methods
CREATE TABLE contact_methods (
  id TEXT PRIMARY KEY NOT NULL,
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  method_type TEXT NOT NULL,
  subtype TEXT,
  value TEXT NOT NULL,
  label TEXT,
  is_primary BOOLEAN DEFAULT false,
  is_verified BOOLEAN DEFAULT false,
  metadata TEXT, -- JSON as TEXT for SQLite
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Positions and employment
CREATE TABLE positions (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL UNIQUE,
  category TEXT,
  level TEXT,
  function TEXT,
  alternative_titles TEXT, -- JSON as TEXT
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE employments (
  id TEXT PRIMARY KEY NOT NULL,
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  position_id TEXT REFERENCES positions(id),
  custom_title TEXT,
  department TEXT,
  location TEXT,
  employment_type TEXT,
  start_date DATE NOT NULL,
  end_date DATE,
  is_current BOOLEAN DEFAULT false,
  is_primary BOOLEAN DEFAULT false,
  description TEXT,
  achievements TEXT,
  reason_for_leaving TEXT,
  verified_source TEXT,
  confidence_score REAL DEFAULT 1.0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Tags
CREATE TABLE tags (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  category TEXT,
  color TEXT,
  description TEXT,
  is_system BOOLEAN DEFAULT false,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE contact_tags (
  id TEXT PRIMARY KEY NOT NULL,
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  added_by TEXT REFERENCES users(id),
  confidence_score REAL DEFAULT 1.0,
  source TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(contact_id, tag_id)
);

CREATE TABLE company_tags (
  id TEXT PRIMARY KEY NOT NULL,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  added_by TEXT REFERENCES users(id),
  confidence_score REAL DEFAULT 1.0,
  source TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, tag_id)
);

-- Graph entities
CREATE TABLE entities (
  id TEXT PRIMARY KEY NOT NULL,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  properties TEXT, -- JSON as TEXT
  embedding BLOB,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE relations (
  id TEXT PRIMARY KEY NOT NULL,
  from_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  to_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  relation_type TEXT NOT NULL,
  properties TEXT, -- JSON as TEXT
  confidence REAL DEFAULT 1.0,
  start_date DATE,
  end_date DATE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(from_entity_id, to_entity_id, relation_type)
);

-- Migration tracking table
CREATE TABLE IF NOT EXISTS SequelizeMeta (
  name VARCHAR(255) NOT NULL PRIMARY KEY
);

-- Insert our reset migration as completed
INSERT INTO SequelizeMeta (name) VALUES ('20250731000000-reset-to-graph-schema.ts');

-- Create essential indexes
CREATE INDEX idx_contacts_name ON contacts(first_name, last_name);
CREATE INDEX idx_contacts_created_at ON contacts(created_at);
CREATE INDEX idx_companies_name ON companies(name);
CREATE INDEX idx_companies_domain ON companies(domain);
CREATE INDEX idx_contact_methods_contact_id ON contact_methods(contact_id);
CREATE INDEX idx_contact_methods_value ON contact_methods(value);
CREATE INDEX idx_employments_contact_id ON employments(contact_id);
CREATE INDEX idx_employments_company_id ON employments(company_id);
CREATE INDEX idx_entities_type ON entities(type);
CREATE INDEX idx_relations_from ON relations(from_entity_id);
CREATE INDEX idx_relations_to ON relations(to_entity_id);

-- Enable foreign keys
PRAGMA foreign_keys = ON;
`;

  // Write SQL to temporary file
  const tempSqlFile = path.join(__dirname, 'temp_schema.sql');
  fs.writeFileSync(tempSqlFile, schemaSql);

  // Execute the SQL using sqlite3 command line
  console.log('📋 Creating database schema...');
  execSync(`sqlite3 "${dbPath}" < "${tempSqlFile}"`, { stdio: 'inherit' });

  // Clean up temp file
  fs.unlinkSync(tempSqlFile);

  console.log('');
  console.log('✅ Database schema created successfully!');
  console.log('');
  console.log('🎉 Your database is now ready with the graph-ready schema from the DBML specification.');
  console.log('');
  console.log('Schema includes:');
  console.log('• Core entities (contacts, companies, users)');
  console.log('• Unified contact methods table');
  console.log('• Employment history with positions');
  console.log('• Flexible tagging system');
  console.log('• Graph entities and relations for advanced queries');
  console.log('• All necessary indexes for performance');

} catch (error) {
  console.error('❌ Schema creation failed:', error.message);
  process.exit(1);
}