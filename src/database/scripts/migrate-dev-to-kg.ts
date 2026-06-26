// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Script: Legacy DEV Database → Pure KG Architecture
 *
 * Migrates 19 contacts, 3 companies, 10 contact methods, and 15 tags
 * from legacy relational schema to Knowledge Graph entities and relations.
 */
/* eslint-disable no-console, max-lines-per-function, complexity, sonarjs/cognitive-complexity */

import * as Database from 'better-sqlite3';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { nanoid } from 'nanoid';

const dbPath =
  process.env.DB_PATH ||
  join(
    homedir(),
    'Library',
    'Application Support',
    'PersonalFlow',
    'database-dev.db'
  );

interface LegacyContact {
  id: string;
  first_name: string;
  last_name: string;
  display_name: string | null;
  notes: string | null;
  bio: string | null;
  last_contacted: string | null;
  created_at: string;
  updated_at: string;
}

interface LegacyCompany {
  id: string;
  name: string;
  website: string | null;
  description: string | null;
  [key: string]: any;
}

interface LegacyContactMethod {
  id: string;
  contact_id: string;
  method_type: 'email' | 'phone';
  subtype: string;
  value: string;
  is_primary: boolean;
  [key: string]: any;
}

interface LegacyTag {
  id: string;
  name: string;
  color: string | null;
  [key: string]: any;
}

// Map legacy IDs to new entity IDs
const entityIdMap = new Map<string, string>();

async function migrateDevToKG() {
  console.log(
    '🚀 Starting DEV database migration to KG-first architecture...\n'
  );

  const db = new (Database as any)(dbPath);

  try {
    // Enable WAL mode
    db.pragma('journal_mode = WAL');
    // Temporarily disable foreign keys during migration
    db.pragma('foreign_keys = OFF');

    // Step 1: Verify KG tables exist
    console.log('📋 Step 1: Verifying KG tables exist...');
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('entities', 'relations', 'observations')"
      )
      .all();

    if (tables.length !== 3) {
      console.error('❌ KG tables not found. Run migrations first!');
      console.log('Run: DB_PATH=database-dev.db npm run migration:up');
      process.exit(1);
    }
    console.log('✅ KG tables verified\n');

    // Step 2: Migrate Contacts (19)
    console.log('📋 Step 2: Migrating 19 contacts...');
    const contacts = db
      .prepare('SELECT * FROM contacts')
      .all() as LegacyContact[];
    console.log(`Found ${contacts.length} contacts to migrate`);

    for (const contact of contacts) {
      const entityId = nanoid();
      entityIdMap.set(contact.id, entityId);

      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      ).run(
        entityId,
        'Contact',
        `${contact.first_name} ${contact.last_name}`,
        JSON.stringify({
          first_name: contact.first_name,
          last_name: contact.last_name,
          display_name: contact.display_name,
          bio: contact.bio,
          notes: contact.notes,
          last_contacted: contact.last_contacted,
          legacy_id: contact.id,
        }),
        contact.created_at,
        contact.updated_at
      );
    }
    console.log(`✅ Migrated ${contacts.length} contacts\n`);

    // Step 3: Migrate Companies (3)
    console.log('📋 Step 3: Migrating companies...');
    const companies = db
      .prepare('SELECT * FROM companies')
      .all() as LegacyCompany[];
    console.log(`Found ${companies.length} companies to migrate`);

    for (const company of companies) {
      const entityId = nanoid();
      entityIdMap.set(company.id, entityId);

      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `
      ).run(
        entityId,
        'Company',
        company.name,
        JSON.stringify({
          name: company.name,
          website: company.website,
          description: company.description,
          legacy_id: company.id,
        })
      );
    }
    console.log(`✅ Migrated ${companies.length} companies\n`);

    // Step 4: Migrate Contact Methods (10 - emails/phones)
    console.log('📋 Step 4: Migrating contact methods...');
    const methods = db
      .prepare('SELECT * FROM contact_methods')
      .all() as LegacyContactMethod[];
    console.log(`Found ${methods.length} contact methods to migrate`);

    let emailCount = 0;
    let phoneCount = 0;

    for (const method of methods) {
      const contactEntityId = entityIdMap.get(method.contact_id);
      if (!contactEntityId) {
        console.warn(
          `⚠️  Contact ${method.contact_id} not found for method ${method.id}`
        );
        continue;
      }

      const methodEntityId = nanoid();
      const methodType = method.method_type === 'email' ? 'Email' : 'Phone';

      // Create Email or Phone entity
      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `
      ).run(
        methodEntityId,
        methodType,
        method.value,
        JSON.stringify({
          [method.method_type === 'email' ? 'address' : 'number']: method.value,
          subtype: method.subtype,
          legacy_id: method.id,
        })
      );

      // Create relationship
      const relationId = nanoid();
      const relationType =
        method.method_type === 'email' ? 'has_email' : 'has_phone';

      db.prepare(
        `
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, created_at)
        VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      `
      ).run(
        relationId,
        contactEntityId,
        methodEntityId,
        relationType,
        JSON.stringify({ is_primary: method.is_primary })
      );

      if (method.method_type === 'email') emailCount++;
      else phoneCount++;
    }
    console.log(`✅ Migrated ${emailCount} emails and ${phoneCount} phones\n`);

    // Step 5: Migrate Tags (15)
    console.log('📋 Step 5: Migrating tags...');
    const tags = db.prepare('SELECT * FROM tags').all() as LegacyTag[];
    console.log(`Found ${tags.length} tags to migrate`);

    for (const tag of tags) {
      const entityId = nanoid();
      entityIdMap.set(tag.id, entityId);

      db.prepare(
        `
        INSERT INTO entities (id, type, name, properties, created_at, updated_at)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `
      ).run(
        entityId,
        'Tag',
        tag.name,
        JSON.stringify({
          name: tag.name,
          color: tag.color,
          legacy_id: tag.id,
        })
      );
    }
    console.log(`✅ Migrated ${tags.length} tags\n`);

    // Step 6: Migrate Contact-Tag Relationships
    console.log('📋 Step 6: Migrating contact-tag relationships...');
    const contactTags = db
      .prepare('SELECT * FROM contact_tags')
      .all() as Array<{ contact_id: string; tag_id: string }>;
    console.log(`Found ${contactTags.length} contact-tag relationships`);

    for (const ct of contactTags) {
      const contactEntityId = entityIdMap.get(ct.contact_id);
      const tagEntityId = entityIdMap.get(ct.tag_id);

      if (contactEntityId && tagEntityId) {
        const relationId = nanoid();
        db.prepare(
          `
          INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at)
          VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
        `
        ).run(relationId, contactEntityId, tagEntityId, 'tagged_with');
      }
    }
    console.log(`✅ Migrated ${contactTags.length} relationships\n`);

    // Step 7: Verify migration
    console.log('📋 Step 7: Verifying migration...');
    const entityCounts = db
      .prepare(
        `
      SELECT type, COUNT(*) as count
      FROM entities
      GROUP BY type
    `
      )
      .all() as Array<{ type: string; count: number }>;

    console.log('\nEntity counts after migration:');
    entityCounts.forEach(({ type, count }) => {
      console.log(`  ${type}: ${count}`);
    });

    const relationCount = db
      .prepare('SELECT COUNT(*) as count FROM relations')
      .get() as { count: number };
    console.log(`  Relations: ${relationCount.count}\n`);

    // Step 8: Drop legacy tables
    console.log('📋 Step 8: Dropping legacy tables...');
    const legacyTables = [
      'contacts',
      'companies',
      'contact_methods',
      'tags',
      'contact_tags',
      'notes',
      'positions',
      'employments',
      'reminders',
      'settings',
      'company_tags',
      'company_entities',
      'contact_entities',
      'entity_relations',
      'relationships',
      'linkedin_credentials',
      'enrichment_queue',
      'company_deduplication_log',
      'company_embeddings',
      'company_enrichment_history',
      'company_external_data',
      'company_intelligence',
      'user_profiles',
      'users',
      'v_company_with_intelligence',
      'SequelizeMeta',
      'fts_companies',
      'fts_companies_config',
      'fts_companies_data',
      'fts_companies_docsize',
      'fts_companies_idx',
    ];

    let droppedCount = 0;
    for (const table of legacyTables) {
      try {
        db.exec(`DROP TABLE IF EXISTS ${table}`);
        droppedCount++;
      } catch {
        // Table may not exist, continue
      }
    }
    console.log(`✅ Dropped ${droppedCount} legacy tables\n`);

    // Step 9: Final verification
    console.log('📋 Step 9: Final verification...');
    const remainingTables = db
      .prepare(
        `
      SELECT name FROM sqlite_master
      WHERE type='table'
      ORDER BY name
    `
      )
      .all() as Array<{ name: string }>;

    console.log('\nRemaining tables:');
    remainingTables.forEach(({ name }) => {
      console.log(`  - ${name}`);
    });

    console.log(
      '\n✅ Migration complete! Database is now pure KG-first architecture.'
    );
    console.log(`\n📊 Summary:`);
    console.log(`  - ${contacts.length} contacts migrated`);
    console.log(`  - ${companies.length} companies migrated`);
    console.log(`  - ${emailCount} emails + ${phoneCount} phones migrated`);
    console.log(`  - ${tags.length} tags migrated`);
    console.log(`  - ${contactTags.length} contact-tag relationships created`);
    console.log(`  - ${droppedCount} legacy tables dropped`);
    console.log(`  - ${remainingTables.length} KG tables remaining\n`);
  } catch (error) {
    console.error('❌ Migration failed:', error);
    throw error;
  } finally {
    db.close();
  }
}

// Run migration if called directly
if (require.main === module) {
  migrateDevToKG().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}

export { migrateDevToKG };
