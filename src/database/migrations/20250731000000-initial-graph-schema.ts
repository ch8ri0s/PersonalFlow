/**
 * Initial Database Schema Migration
 * Creates the complete graph-ready schema based on the DBML specification
 * This is the foundation migration for PersonalFlow CRM
 */
import { Database } from 'better-sqlite3-multiple-ciphers';
import { logger } from '../../utils/logger';

export async function up(db: Database): Promise<void> {
  logger.info('🔄 Creating initial graph-ready database schema...');

  // Enable foreign keys
  db.exec('PRAGMA foreign_keys = ON;');

  // Execute the complete schema in one transaction
  db.exec(`
    -- Core system tables
    CREATE TABLE IF NOT EXISTS users (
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

    -- Core entities
    CREATE TABLE IF NOT EXISTS contacts (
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

    CREATE TABLE IF NOT EXISTS companies (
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
    CREATE TABLE IF NOT EXISTS contact_methods (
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
    CREATE TABLE IF NOT EXISTS positions (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL UNIQUE,
      category TEXT,
      level TEXT,
      function TEXT,
      alternative_titles TEXT, -- JSON as TEXT
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS employments (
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

    -- Tags system
    CREATE TABLE IF NOT EXISTS tags (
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

    CREATE TABLE IF NOT EXISTS contact_tags (
      id TEXT PRIMARY KEY NOT NULL,
      contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      added_by TEXT REFERENCES users(id),
      confidence_score REAL DEFAULT 1.0,
      source TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(contact_id, tag_id)
    );

    CREATE TABLE IF NOT EXISTS company_tags (
      id TEXT PRIMARY KEY NOT NULL,
      company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      added_by TEXT REFERENCES users(id),
      confidence_score REAL DEFAULT 1.0,
      source TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(company_id, tag_id)
    );

    -- Graph entities system
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY NOT NULL,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      properties TEXT, -- JSON as TEXT
      embedding BLOB,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS relations (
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

    -- Relationships (contact-to-contact)
    CREATE TABLE IF NOT EXISTS relationships (
      id TEXT PRIMARY KEY NOT NULL,
      from_contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      to_contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      relationship_type TEXT NOT NULL,
      strength TEXT,
      context TEXT,
      start_date DATE,
      end_date DATE,
      is_active BOOLEAN DEFAULT true,
      metadata TEXT, -- JSON as TEXT
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(from_contact_id, to_contact_id, relationship_type)
    );

    -- Essential indexes for performance
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(first_name, last_name);
    CREATE INDEX IF NOT EXISTS idx_contacts_created_at ON contacts(created_at);
    CREATE INDEX IF NOT EXISTS idx_contacts_last_contacted ON contacts(last_contacted);
    
    CREATE INDEX IF NOT EXISTS idx_companies_name ON companies(name);
    CREATE INDEX IF NOT EXISTS idx_companies_domain ON companies(domain);
    CREATE INDEX IF NOT EXISTS idx_companies_industry ON companies(industry);
    
    CREATE INDEX IF NOT EXISTS idx_contact_methods_contact_id ON contact_methods(contact_id);
    CREATE INDEX IF NOT EXISTS idx_contact_methods_method_type ON contact_methods(method_type);
    CREATE INDEX IF NOT EXISTS idx_contact_methods_value ON contact_methods(value);
    CREATE INDEX IF NOT EXISTS idx_contact_methods_primary ON contact_methods(method_type, is_primary);
    
    CREATE INDEX IF NOT EXISTS idx_positions_title ON positions(title);
    CREATE INDEX IF NOT EXISTS idx_positions_category ON positions(category);
    CREATE INDEX IF NOT EXISTS idx_positions_level ON positions(level);
    
    CREATE INDEX IF NOT EXISTS idx_employments_contact_id ON employments(contact_id);
    CREATE INDEX IF NOT EXISTS idx_employments_company_id ON employments(company_id);
    CREATE INDEX IF NOT EXISTS idx_employments_position_id ON employments(position_id);
    CREATE INDEX IF NOT EXISTS idx_employments_current ON employments(is_current);
    CREATE INDEX IF NOT EXISTS idx_employments_primary_current ON employments(contact_id, is_current, is_primary);
    CREATE INDEX IF NOT EXISTS idx_employments_start_date ON employments(start_date);
    
    CREATE INDEX IF NOT EXISTS idx_tags_name ON tags(name);
    CREATE INDEX IF NOT EXISTS idx_tags_category ON tags(category);
    
    CREATE INDEX IF NOT EXISTS idx_contact_tags_contact_id ON contact_tags(contact_id);
    CREATE INDEX IF NOT EXISTS idx_contact_tags_tag_id ON contact_tags(tag_id);
    
    CREATE INDEX IF NOT EXISTS idx_company_tags_company_id ON company_tags(company_id);
    CREATE INDEX IF NOT EXISTS idx_company_tags_tag_id ON company_tags(tag_id);
    
    CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
    CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
    
    CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
    CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
    CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(relation_type);
    
    CREATE INDEX IF NOT EXISTS idx_relationships_from ON relationships(from_contact_id);
    CREATE INDEX IF NOT EXISTS idx_relationships_to ON relationships(to_contact_id);
    CREATE INDEX IF NOT EXISTS idx_relationships_type ON relationships(relationship_type);
  `);

  logger.info('✅ Initial graph-ready database schema created successfully!');
  logger.info('');
  logger.info('Schema includes:');
  logger.info('• Core entities (users, contacts, companies)');
  logger.info('• Unified contact methods system');
  logger.info('• Employment history with normalized positions');
  logger.info('• Flexible tagging system');
  logger.info('• Graph entities and relations for advanced queries');
  logger.info('• Contact-to-contact relationships');
  logger.info('• All necessary indexes for optimal performance');
}

export async function down(db: Database): Promise<void> {
  logger.info('🔄 Rolling back initial schema...');
  
  // Drop tables in reverse dependency order
  db.exec(`
    DROP TABLE IF EXISTS relationships;
    DROP TABLE IF EXISTS relations;
    DROP TABLE IF EXISTS entities;
    DROP TABLE IF EXISTS company_tags;
    DROP TABLE IF EXISTS contact_tags;
    DROP TABLE IF EXISTS tags;
    DROP TABLE IF EXISTS employments;
    DROP TABLE IF EXISTS positions;
    DROP TABLE IF EXISTS contact_methods;
    DROP TABLE IF EXISTS companies;
    DROP TABLE IF EXISTS contacts;
    DROP TABLE IF EXISTS users;
  `);

  logger.info('✅ Initial schema rollback completed');
}