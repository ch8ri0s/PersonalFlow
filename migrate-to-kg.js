/**
 * Migration script to convert old schema data to Knowledge Graph structure
 * This preserves all your existing contacts, companies, and relationships
 */

const Database = require('better-sqlite3');
const { v4: uuidv4 } = require('uuid');

const dbPath = '/Users/olivier/Library/Application Support/PersonalFlow/database-dev.db';
const db = new Database(dbPath);

// Enable foreign keys
db.exec('PRAGMA foreign_keys = ON');

console.log('🚀 Starting Knowledge Graph migration...\n');

// Step 1: Create KG tables if they don't exist
console.log('📊 Creating Knowledge Graph tables...');
db.exec(`
  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    properties JSON NOT NULL,
    embedding BLOB,
    confidence REAL DEFAULT 1.0,
    source TEXT DEFAULT 'manual',
    source_metadata JSON,
    is_encrypted BOOLEAN DEFAULT 0,
    encryption_key_id TEXT,
    encrypted_properties BLOB,
    valid_from DATETIME DEFAULT CURRENT_TIMESTAMP,
    valid_to DATETIME,
    is_current BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_by TEXT,
    updated_by TEXT
  );

  CREATE TABLE IF NOT EXISTS relations (
    id TEXT PRIMARY KEY,
    from_entity_id TEXT NOT NULL,
    to_entity_id TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    properties JSON,
    strength REAL DEFAULT 0.5,
    confidence REAL DEFAULT 1.0,
    source TEXT DEFAULT 'manual',
    source_metadata JSON,
    valid_from DATETIME DEFAULT CURRENT_TIMESTAMP,
    valid_to DATETIME,
    is_current BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_by TEXT,
    FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
    FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS observations (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('preference', 'behavior', 'fact', 'insight', 'pattern')),
    category TEXT,
    content TEXT NOT NULL,
    properties JSON,
    confidence REAL DEFAULT 1.0,
    source TEXT DEFAULT 'manual',
    source_metadata JSON,
    inference_model TEXT,
    inference_version TEXT,
    evidence JSON,
    observed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    valid_until DATETIME,
    is_current BOOLEAN DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_by TEXT,
    verified_by TEXT,
    verified_at DATETIME,
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );
`);

// Step 2: Migrate Contacts
console.log('\n👤 Migrating contacts...');
const contacts = db.prepare('SELECT * FROM contacts').all();
const insertEntity = db.prepare(`
  INSERT OR IGNORE INTO entities (id, type, name, properties, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
`);

let contactCount = 0;
for (const contact of contacts) {
  const name = `${contact.first_name} ${contact.last_name || ''}`.trim();
  const properties = {
    first_name: contact.first_name,
    last_name: contact.last_name,
    display_name: contact.display_name,
    notes: contact.notes,
    bio: contact.bio,
    last_contacted: contact.last_contacted
  };

  insertEntity.run(
    contact.id,
    'Contact',
    name,
    JSON.stringify(properties),
    contact.created_at,
    contact.updated_at
  );
  contactCount++;
  console.log(`  ✓ Migrated contact: ${name}`);
}
console.log(`✅ Migrated ${contactCount} contacts`);

// Step 3: Migrate Contact Methods (emails, phones)
console.log('\n📧 Migrating contact methods...');
const contactMethods = db.prepare('SELECT * FROM contact_methods').all();
const insertRelation = db.prepare(`
  INSERT OR IGNORE INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, created_at)
  VALUES (?, ?, ?, ?, ?, ?)
`);

let methodCount = 0;
for (const method of contactMethods) {
  const methodId = uuidv4();
  const methodType = method.type === 'email' ? 'Email' : method.type === 'phone' ? 'Phone' : 'ContactMethod';
  const methodName = method.value;

  // Create entity for the contact method
  insertEntity.run(
    methodId,
    methodType,
    methodName,
    JSON.stringify({
      value: method.value,
      label: method.label,
      is_primary: method.is_primary
    }),
    method.created_at,
    method.created_at
  );

  // Create relation between contact and method
  const relationType = method.type === 'email' ? 'has_email' : method.type === 'phone' ? 'has_phone' : 'has_contact_method';
  insertRelation.run(
    uuidv4(),
    method.contact_id,
    methodId,
    relationType,
    JSON.stringify({ is_primary: method.is_primary, label: method.label }),
    method.created_at
  );
  methodCount++;
  console.log(`  ✓ Migrated ${method.type}: ${method.value} for contact ${method.contact_id}`);
}
console.log(`✅ Migrated ${methodCount} contact methods`);

// Step 4: Migrate Companies
console.log('\n🏢 Migrating companies...');
const companies = db.prepare('SELECT * FROM companies').all();
let companyCount = 0;
for (const company of companies) {
  const properties = {
    website: company.website,
    industry: company.industry,
    size: company.size,
    founded: company.founded,
    description: company.description,
    linkedin_url: company.linkedin_url,
    domain: company.domain,
    location: company.location
  };

  insertEntity.run(
    company.id,
    'Company',
    company.name,
    JSON.stringify(properties),
    company.created_at,
    company.updated_at
  );
  companyCount++;
  console.log(`  ✓ Migrated company: ${company.name}`);
}
console.log(`✅ Migrated ${companyCount} companies`);

// Step 5: Migrate Employment Relationships
console.log('\n💼 Migrating employment relationships...');
const employments = db.prepare('SELECT * FROM employments').all();
let employmentCount = 0;
for (const employment of employments) {
  insertRelation.run(
    employment.id,
    employment.contact_id,
    employment.company_id,
    'works_at',
    JSON.stringify({
      position_name: employment.position_name,
      department: employment.department,
      start_date: employment.start_date,
      end_date: employment.end_date,
      is_current: employment.is_current
    }),
    employment.created_at
  );
  employmentCount++;
  console.log(`  ✓ Migrated employment relationship`);
}
console.log(`✅ Migrated ${employmentCount} employment relationships`);

// Step 6: Migrate Tags
console.log('\n🏷️ Migrating tags...');
const tags = db.prepare('SELECT * FROM tags').all();
let tagCount = 0;
for (const tag of tags) {
  insertEntity.run(
    tag.id,
    'Tag',
    tag.name,
    JSON.stringify({ color: tag.color }),
    tag.created_at,
    tag.created_at
  );
  tagCount++;
  console.log(`  ✓ Migrated tag: ${tag.name}`);
}
console.log(`✅ Migrated ${tagCount} tags`);

// Step 7: Migrate Contact-Tag relationships
console.log('\n🔗 Migrating tag relationships...');
const contactTags = db.prepare('SELECT * FROM contact_tags').all();
let tagRelCount = 0;
for (const ct of contactTags) {
  insertRelation.run(
    uuidv4(),
    ct.contact_id,
    ct.tag_id,
    'tagged_with',
    null,
    ct.created_at
  );
  tagRelCount++;
}
console.log(`✅ Migrated ${tagRelCount} tag relationships`);

// Step 8: Create indexes for performance
console.log('\n📈 Creating performance indexes...');
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
  CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
  CREATE INDEX IF NOT EXISTS idx_entities_current ON entities(is_current);
  CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
  CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
  CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(relation_type);
`);

// Step 9: Final summary
console.log('\n' + '='.repeat(50));
console.log('🎉 Migration completed successfully!');
console.log('='.repeat(50));

const finalCounts = {
  entities: db.prepare('SELECT COUNT(*) as count FROM entities').get(),
  relations: db.prepare('SELECT COUNT(*) as count FROM relations').get(),
  contacts: db.prepare('SELECT COUNT(*) as count FROM entities WHERE type = "Contact"').get(),
  companies: db.prepare('SELECT COUNT(*) as count FROM entities WHERE type = "Company"').get(),
  tags: db.prepare('SELECT COUNT(*) as count FROM entities WHERE type = "Tag"').get(),
};

console.log('\n📊 Final database statistics:');
console.log(`  Total entities: ${finalCounts.entities.count}`);
console.log(`  Total relations: ${finalCounts.relations.count}`);
console.log(`  - Contacts: ${finalCounts.contacts.count}`);
console.log(`  - Companies: ${finalCounts.companies.count}`);
console.log(`  - Tags: ${finalCounts.tags.count}`);

db.close();
console.log('\n✨ Your data has been successfully migrated to the Knowledge Graph schema!');