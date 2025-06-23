/**
 * Database schema definition for PersonalFlow CRM
 * Following Attio-style data model with relationships
 */

export const SCHEMA_VERSION = 101; // 1.0.1 -> 101 (integer for SQLite pragma)

export interface TableDefinitions {
  [tableName: string]: string;
}

export interface ViewDefinitions {
  [viewName: string]: string;
}

export const TABLES: TableDefinitions = {
  // Unified Contacts Table
  contacts: `
    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      company TEXT,
      job_title TEXT,
      linkedin TEXT,
      twitter TEXT,
      website TEXT,
      avatar_url TEXT,
      notes TEXT,
      last_contacted DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,

  // Multi-Contact Support Tables
  contact_emails: `
    CREATE TABLE IF NOT EXISTS contact_emails (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      email TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'work',
      is_primary BOOLEAN DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
    )
  `,

  contact_phones: `
    CREATE TABLE IF NOT EXISTS contact_phones (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      phone TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'work',
      is_whatsapp BOOLEAN DEFAULT 0,
      is_primary BOOLEAN DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
    )
  `,

  contact_meeting_ids: `
    CREATE TABLE IF NOT EXISTS contact_meeting_ids (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      meeting_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
      CHECK (platform IN ('google_meet', 'zoom', 'teams', 'other'))
    )
  `,

  contact_addresses: `
    CREATE TABLE IF NOT EXISTS contact_addresses (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      street TEXT,
      city TEXT,
      state TEXT,
      postal_code TEXT,
      country TEXT,
      type TEXT NOT NULL DEFAULT 'work',
      is_primary BOOLEAN DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
      CHECK (type IN ('work', 'home', 'mailing', 'other'))
    )
  `,

  // Companies/Organizations
  companies: `
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      domain TEXT,
      industry TEXT,
      sector TEXT,
      size TEXT,
      location TEXT,
      website TEXT,
      linkedin TEXT,
      description TEXT,
      logo_url TEXT,
      confidence_score REAL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,

  // Deals/Opportunities
  deals: `
    CREATE TABLE IF NOT EXISTS deals (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      stage TEXT NOT NULL,
      value DECIMAL(10,2),
      currency TEXT DEFAULT 'USD',
      status TEXT,
      close_date DATE,
      probability INTEGER,
      description TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,

  // Partnerships
  partnerships: `
    CREATE TABLE IF NOT EXISTS partnerships (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      start_date DATE,
      end_date DATE,
      status TEXT,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,

  // Activities (Timeline Events)
  activities: `
    CREATE TABLE IF NOT EXISTS activities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      metadata JSON,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,

  // Notes
  notes: `
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      content TEXT NOT NULL,
      ai_summary TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,

  // Tags
  tags: `
    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      color TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,

  // Contact-Companies (Employment)
  people_companies: `
    CREATE TABLE IF NOT EXISTS people_companies (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      company_id TEXT NOT NULL,
      role TEXT,
      start_date DATE,
      end_date DATE,
      is_primary BOOLEAN DEFAULT 0,
      confidence_score REAL,
      detection_method TEXT DEFAULT 'manual',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (contact_id) REFERENCES contacts (id) ON DELETE CASCADE,
      FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    )
  `,

  // Deal Participants
  deal_participants: `
    CREATE TABLE IF NOT EXISTS deal_participants (
      id TEXT PRIMARY KEY,
      deal_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      role TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (deal_id) REFERENCES deals (id) ON DELETE CASCADE
    )
  `,

  // Partnership Entities
  partnership_entities: `
    CREATE TABLE IF NOT EXISTS partnership_entities (
      id TEXT PRIMARY KEY,
      partnership_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (partnership_id) REFERENCES partnerships (id) ON DELETE CASCADE
    )
  `,

  // Entity Tags
  entity_tags: `
    CREATE TABLE IF NOT EXISTS entity_tags (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      tag_id TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (tag_id) REFERENCES tags (id) ON DELETE CASCADE
    )
  `,

  // Settings (unchanged)
  settings: `
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      encrypted BOOLEAN DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,

  // Users (App Account/Profile)
  users: `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT,
      language TEXT DEFAULT 'en',
      avatar_url TEXT,
      encrypted_master_key TEXT NOT NULL, -- For AES-256 local encryption
      biometric_enabled BOOLEAN DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,

  // Company Bookmarks
  company_bookmarks: `
    CREATE TABLE IF NOT EXISTS company_bookmarks (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
    )
  `,

  // Sync Log
  sync_log: `
    CREATE TABLE IF NOT EXISTS sync_log (
      id TEXT PRIMARY KEY,
      operation TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,
};

// Indexes for performance
export const INDEXES: string[] = [
  // Contact indexes
  'CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(first_name, last_name)',
  'CREATE INDEX IF NOT EXISTS idx_contacts_created_at ON contacts(created_at)',
  'CREATE INDEX IF NOT EXISTS idx_contacts_updated_at ON contacts(updated_at)',
  
  // Multi-contact data indexes
  'CREATE INDEX IF NOT EXISTS idx_contact_emails_contact ON contact_emails(contact_id)',
  'CREATE INDEX IF NOT EXISTS idx_contact_emails_email ON contact_emails(email)',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_primary_email ON contact_emails(contact_id) WHERE is_primary = 1',
  
  'CREATE INDEX IF NOT EXISTS idx_contact_phones_contact ON contact_phones(contact_id)',
  'CREATE INDEX IF NOT EXISTS idx_contact_phones_phone ON contact_phones(phone)',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_primary_phone ON contact_phones(contact_id) WHERE is_primary = 1',
  
  'CREATE INDEX IF NOT EXISTS idx_contact_meeting_ids_contact ON contact_meeting_ids(contact_id)',
  'CREATE INDEX IF NOT EXISTS idx_contact_meeting_ids_platform ON contact_meeting_ids(platform)',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_primary_meeting_platform ON contact_meeting_ids(contact_id, platform) WHERE is_primary = 1',
  
  'CREATE INDEX IF NOT EXISTS idx_contact_addresses_contact ON contact_addresses(contact_id)',
  'CREATE INDEX IF NOT EXISTS idx_contact_addresses_type ON contact_addresses(type)',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_primary_address ON contact_addresses(contact_id) WHERE is_primary = 1',
  
  // Other entity indexes
  'CREATE INDEX IF NOT EXISTS idx_companies_name ON companies(name)',
  'CREATE INDEX IF NOT EXISTS idx_companies_domain ON companies(domain)',
  'CREATE INDEX IF NOT EXISTS idx_companies_sector ON companies(sector)',
  'CREATE INDEX IF NOT EXISTS idx_companies_industry ON companies(industry)',
  'CREATE INDEX IF NOT EXISTS idx_deals_stage ON deals(stage)',
  'CREATE INDEX IF NOT EXISTS idx_activities_entity ON activities(entity_type, entity_id)',
  'CREATE INDEX IF NOT EXISTS idx_notes_entity ON notes(entity_type, entity_id)',
  'CREATE INDEX IF NOT EXISTS idx_people_companies_contact ON people_companies(contact_id)',
  'CREATE INDEX IF NOT EXISTS idx_people_companies_company ON people_companies(company_id)',
  'CREATE INDEX IF NOT EXISTS idx_deal_participants_deal ON deal_participants(deal_id)',
  'CREATE INDEX IF NOT EXISTS idx_deal_participants_entity ON deal_participants(entity_type, entity_id)',
  'CREATE INDEX IF NOT EXISTS idx_partnership_entities_partnership ON partnership_entities(partnership_id)',
  'CREATE INDEX IF NOT EXISTS idx_partnership_entities_entity ON partnership_entities(entity_type, entity_id)',
  'CREATE INDEX IF NOT EXISTS idx_entity_tags_entity ON entity_tags(entity_type, entity_id)',
  'CREATE INDEX IF NOT EXISTS idx_entity_tags_tag ON entity_tags(tag_id)',
  // Company bookmarks for fast lookup
  'CREATE INDEX IF NOT EXISTS idx_company_bookmarks_company ON company_bookmarks(company_id)',
  // Ensure one primary company per contact
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_primary_company ON people_companies(contact_id) WHERE is_primary = 1',
  // For fast LinkedIn-based lookups/enrichments
  'CREATE INDEX IF NOT EXISTS idx_companies_linkedin ON companies(linkedin)',

  'CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)',
];

// Views for common queries
export const VIEWS: ViewDefinitions = {
  // View for contact details with primary company
  contact_details: `
    CREATE VIEW IF NOT EXISTS contact_details AS
    SELECT 
      c.*,
      co.name as company_name,
      co.id as company_id,
      ce.email as primary_email,
      cp.phone as primary_phone
    FROM contacts c
    LEFT JOIN people_companies pc ON c.id = pc.contact_id AND pc.is_primary = 1
    LEFT JOIN companies co ON pc.company_id = co.id
    LEFT JOIN contact_emails ce ON c.id = ce.contact_id AND ce.is_primary = 1
    LEFT JOIN contact_phones cp ON c.id = cp.contact_id AND cp.is_primary = 1
  `,

  // View for deal overview with participants
  deal_overview: `
    CREATE VIEW IF NOT EXISTS deal_overview AS
    SELECT 
      d.*,
      json_group_array(
        json_object(
          'type', dp.entity_type,
          'id', dp.entity_id,
          'role', dp.role
        )
      ) as participants
    FROM deals d
    LEFT JOIN deal_participants dp ON d.id = dp.deal_id
    GROUP BY d.id
  `,

  // View for activity timeline
  activity_timeline: `
    CREATE VIEW IF NOT EXISTS activity_timeline AS
    SELECT 
      a.*,
      COALESCE(c.first_name || ' ' || c.last_name, co.name) as entity_name
    FROM activities a
    LEFT JOIN contacts c ON a.entity_type = 'contact' AND a.entity_id = c.id
    LEFT JOIN companies co ON a.entity_type = 'company' AND a.entity_id = co.id
    ORDER BY a.created_at DESC
  `,

  active_deals: `
    CREATE VIEW IF NOT EXISTS active_deals AS
    SELECT d.*, 
           COUNT(DISTINCT dp.id) as participant_count,
           GROUP_CONCAT(DISTINCT t.name) as tags
    FROM deals d
    LEFT JOIN deal_participants dp ON d.id = dp.deal_id
    LEFT JOIN entity_tags et ON d.id = et.entity_id AND et.entity_type = 'deal'
    LEFT JOIN tags t ON et.tag_id = t.id
    WHERE d.status = 'active'
    GROUP BY d.id
  `,

  company_summary: `
    CREATE VIEW IF NOT EXISTS company_summary AS
    SELECT c.*,
           COUNT(DISTINCT pc.contact_id) as contact_count,
           GROUP_CONCAT(DISTINCT t.name) as tags
    FROM companies c
    LEFT JOIN people_companies pc ON c.id = pc.company_id
    LEFT JOIN entity_tags et ON c.id = et.entity_id AND et.entity_type = 'company'
    LEFT JOIN tags t ON et.tag_id = t.id
    GROUP BY c.id
  `,

  contact_timeline: `
    CREATE VIEW IF NOT EXISTS contact_timeline AS
    SELECT c.id as contact_id,
           c.first_name,
           c.last_name,
           a.type as activity_type,
           a.title,
           a.description,
           a.created_at
    FROM contacts c
    LEFT JOIN activities a ON c.id = a.entity_id AND a.entity_type = 'contact'
    ORDER BY a.created_at DESC
  `,

  company_contacts: `
    CREATE VIEW IF NOT EXISTS company_contacts AS
    SELECT 
      c.id AS company_id,
      c.name AS company_name,
      con.id AS contact_id,
      con.first_name,
      con.last_name,
      ce.email,
      pc.role,
      pc.start_date,
      pc.end_date,
      pc.is_primary
    FROM companies c
    JOIN people_companies pc ON c.id = pc.company_id
    JOIN contacts con ON pc.contact_id = con.id
    LEFT JOIN contact_emails ce ON con.id = ce.contact_id AND ce.is_primary = 1
    ORDER BY con.last_name, con.first_name
  `,
};
