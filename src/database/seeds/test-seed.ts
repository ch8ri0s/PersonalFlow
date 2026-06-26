// SPDX-License-Identifier: EUPL-1.2
/**
 * Test Seed Script: Create Fresh KG-first TEST Database
 *
 * Seeds a clean Knowledge Graph database with test data for unit/integration tests.
 * Includes duplicate scenarios for testing deduplication logic.
 */

import * as Database from 'better-sqlite3';
import { join } from 'node:path';
import { nanoid } from 'nanoid';

const TEST_DB_PATH =
  process.env.TEST_DB_PATH || join(process.cwd(), 'test-data', 'test.db');

interface TestContact {
  first_name: string;
  last_name: string;
  bio?: string;
}

interface TestCompany {
  name: string;
  website?: string;
  description?: string;
}

interface TestTag {
  name: string;
  color?: string;
}

// Entity ID map for creating relations
const entityIdMap = new Map<string, string>();

/**
 * Verify KG tables exist and clear existing data
 */
function verifyAndClearDatabase(db: any): void {
  console.log('📋 Step 1: Verifying KG tables exist...');
  const tables = db
    .prepare(
      `
    SELECT name FROM sqlite_master
    WHERE type='table' AND name IN ('entities', 'relations', 'observations')
  `
    )
    .all();

  if (tables.length !== 3) {
    console.error(
      '❌ KG tables not found. Database must have migrations applied first!'
    );
    console.log('Run: TEST_DB_PATH=test-data/test.db npm run migration:up');
    process.exit(1);
  }
  console.log('✅ KG tables verified\n');

  console.log('📋 Step 2: Clearing existing data...');
  db.prepare('DELETE FROM relations').run();
  db.prepare('DELETE FROM observations').run();
  db.prepare('DELETE FROM entities').run();
  console.log('✅ Database cleared\n');
}

/**
 * Seed core entities (contacts and companies)
 */
function seedCoreEntities(db: any): {
  contactCount: number;
  companyCount: number;
} {
  console.log('📋 Step 3: Seeding test contacts...');

  const testContacts: TestContact[] = [
    {
      first_name: 'Roger',
      last_name: 'Federer',
      bio: 'Professional tennis player, 20 Grand Slam titles',
    },
    {
      first_name: 'Roger',
      last_name: 'Fedrer', // Typo for dedup testing
      bio: 'Tennis champion',
    },
    {
      first_name: 'John',
      last_name: 'Doe',
      bio: 'Software engineer at Test Corp',
    },
    {
      first_name: 'Jane',
      last_name: 'Smith',
      bio: 'Product manager',
    },
  ];

  for (const contact of testContacts) {
    const entityId = nanoid();
    entityIdMap.set(`${contact.first_name}_${contact.last_name}`, entityId);

    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, created_at, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `
    ).run(
      entityId,
      'Contact',
      `${contact.first_name} ${contact.last_name}`,
      JSON.stringify({
        first_name: contact.first_name,
        last_name: contact.last_name,
        bio: contact.bio,
      })
    );
  }
  console.log(`✅ Seeded ${testContacts.length} contacts\n`);

  console.log('📋 Step 4: Seeding test companies...');

  const testCompanies: TestCompany[] = [
    {
      name: 'Test Corp',
      website: 'https://testcorp.com',
      description: 'A test company for integration tests',
    },
    {
      name: 'Acme Inc',
      website: 'https://acme.com',
      description: 'Another test company',
    },
  ];

  for (const company of testCompanies) {
    const entityId = nanoid();
    entityIdMap.set(company.name, entityId);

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
      })
    );
  }
  console.log(`✅ Seeded ${testCompanies.length} companies\n`);

  return {
    contactCount: testContacts.length,
    companyCount: testCompanies.length,
  };
}

/**
 * Seed emails for contacts
 */
function seedEmails(db: any): number {
  console.log('📋 Step 5: Seeding test emails...');

  const testEmails: Array<{
    address: string;
    contactKey: string;
    is_primary: boolean;
  }> = [
    {
      address: 'roger.federer@tennis.com',
      contactKey: 'Roger_Federer',
      is_primary: true,
    },
    { address: 'roger@atp.org', contactKey: 'Roger_Fedrer', is_primary: true },
    {
      address: 'john.doe@testcorp.com',
      contactKey: 'John_Doe',
      is_primary: true,
    },
    {
      address: 'john.personal@gmail.com',
      contactKey: 'John_Doe',
      is_primary: false,
    },
    {
      address: 'jane.smith@testcorp.com',
      contactKey: 'Jane_Smith',
      is_primary: true,
    },
  ];

  let emailCount = 0;
  for (const email of testEmails) {
    const emailEntityId = nanoid();
    const contactEntityId = entityIdMap.get(email.contactKey);

    if (!contactEntityId) {
      console.warn(`⚠️  Contact ${email.contactKey} not found, skipping email`);
      continue;
    }

    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, created_at, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `
    ).run(
      emailEntityId,
      'Email',
      email.address,
      JSON.stringify({
        address: email.address,
        subtype: email.is_primary ? 'work' : 'personal',
      })
    );

    const relationId = nanoid();
    db.prepare(
      `
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, created_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `
    ).run(
      relationId,
      contactEntityId,
      emailEntityId,
      'has_email',
      JSON.stringify({ is_primary: email.is_primary })
    );

    emailCount++;
  }
  console.log(`✅ Seeded ${emailCount} emails with relations\n`);
  return emailCount;
}

/**
 * Seed phones for contacts
 */
function seedPhones(db: any): number {
  console.log('📋 Step 6: Seeding test phones...');

  const testPhones: Array<{
    number: string;
    contactKey: string;
    is_primary: boolean;
  }> = [
    { number: '+1-555-0101', contactKey: 'Roger_Federer', is_primary: true },
    { number: '+1-555-0102', contactKey: 'John_Doe', is_primary: true },
    { number: '+1-555-0103', contactKey: 'Jane_Smith', is_primary: true },
  ];

  let phoneCount = 0;
  for (const phone of testPhones) {
    const phoneEntityId = nanoid();
    const contactEntityId = entityIdMap.get(phone.contactKey);

    if (!contactEntityId) {
      console.warn(`⚠️  Contact ${phone.contactKey} not found, skipping phone`);
      continue;
    }

    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, created_at, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `
    ).run(
      phoneEntityId,
      'Phone',
      phone.number,
      JSON.stringify({
        number: phone.number,
        subtype: 'mobile',
      })
    );

    const relationId = nanoid();
    db.prepare(
      `
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, created_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `
    ).run(
      relationId,
      contactEntityId,
      phoneEntityId,
      'has_phone',
      JSON.stringify({ is_primary: phone.is_primary })
    );

    phoneCount++;
  }
  console.log(`✅ Seeded ${phoneCount} phones with relations\n`);
  return phoneCount;
}

/**
 * Seed contact methods (emails and phones)
 */
function seedContactMethods(db: any): {
  emailCount: number;
  phoneCount: number;
} {
  const emailCount = seedEmails(db);
  const phoneCount = seedPhones(db);
  return { emailCount, phoneCount };
}

/**
 * Seed relationships (tags, tag relations, employments)
 */
function seedRelationships(db: any): {
  tagCount: number;
  tagRelationCount: number;
  employmentCount: number;
} {
  console.log('📋 Step 7: Seeding test tags...');

  const testTags: TestTag[] = [
    { name: 'VIP', color: '#FFD700' },
    { name: 'Engineer', color: '#4169E1' },
    { name: 'Manager', color: '#32CD32' },
    { name: 'Athlete', color: '#FF6347' },
  ];

  for (const tag of testTags) {
    const entityId = nanoid();
    entityIdMap.set(`tag_${tag.name}`, entityId);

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
      })
    );
  }
  console.log(`✅ Seeded ${testTags.length} tags\n`);

  console.log('📋 Step 8: Seeding tag relationships...');

  const tagRelations = [
    { contactKey: 'Roger_Federer', tagName: 'VIP' },
    { contactKey: 'Roger_Federer', tagName: 'Athlete' },
    { contactKey: 'Roger_Fedrer', tagName: 'VIP' },
    { contactKey: 'Roger_Fedrer', tagName: 'Athlete' },
    { contactKey: 'John_Doe', tagName: 'Engineer' },
    { contactKey: 'Jane_Smith', tagName: 'Manager' },
  ];

  let tagRelationCount = 0;
  for (const rel of tagRelations) {
    const contactEntityId = entityIdMap.get(rel.contactKey);
    const tagEntityId = entityIdMap.get(`tag_${rel.tagName}`);

    if (contactEntityId && tagEntityId) {
      const relationId = nanoid();
      db.prepare(
        `
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, created_at)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      `
      ).run(relationId, contactEntityId, tagEntityId, 'tagged_with');
      tagRelationCount++;
    }
  }
  console.log(`✅ Seeded ${tagRelationCount} tag relationships\n`);

  console.log('📋 Step 9: Seeding employment relationships...');

  const employments = [
    { contactKey: 'John_Doe', companyName: 'Test Corp' },
    { contactKey: 'Jane_Smith', companyName: 'Test Corp' },
  ];

  let employmentCount = 0;
  for (const emp of employments) {
    const contactEntityId = entityIdMap.get(emp.contactKey);
    const companyEntityId = entityIdMap.get(emp.companyName);

    if (contactEntityId && companyEntityId) {
      const relationId = nanoid();
      db.prepare(
        `
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, created_at)
        VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      `
      ).run(
        relationId,
        contactEntityId,
        companyEntityId,
        'works_at',
        JSON.stringify({
          title: emp.contactKey.includes('John')
            ? 'Software Engineer'
            : 'Product Manager',
        })
      );
      employmentCount++;
    }
  }
  console.log(`✅ Seeded ${employmentCount} employment relationships\n`);

  return { tagCount: testTags.length, tagRelationCount, employmentCount };
}

/**
 * Verify seeded data and print summary
 */
function verifySeededData(
  db: any,
  stats: {
    contactCount: number;
    companyCount: number;
    emailCount: number;
    phoneCount: number;
    tagCount: number;
    tagRelationCount: number;
    employmentCount: number;
  }
): void {
  console.log('📋 Step 10: Verifying seeded data...');

  const entityCounts = db
    .prepare(
      `
    SELECT type, COUNT(*) as count
    FROM entities
    GROUP BY type
  `
    )
    .all() as Array<{ type: string; count: number }>;

  console.log('\n📊 Entity counts:');
  entityCounts.forEach(({ type, count }) => {
    console.log(`  ${type}: ${count}`);
  });

  const relationCount = db
    .prepare('SELECT COUNT(*) as count FROM relations')
    .get() as { count: number };
  console.log(`  Relations: ${relationCount.count}\n`);

  console.log('✅ Test database seeding complete!\n');
  console.log('📊 Summary:');
  console.log(`  - ${stats.contactCount} contacts`);
  console.log(`  - ${stats.companyCount} companies`);
  console.log(`  - ${stats.emailCount} emails`);
  console.log(`  - ${stats.phoneCount} phones`);
  console.log(`  - ${stats.tagCount} tags`);
  console.log(
    `  - ${stats.tagRelationCount + stats.employmentCount} relationships`
  );
  console.log(
    `  - 2 duplicate contacts for dedup testing (Roger Federer/Fedrer)\n`
  );
}

async function seedTestDatabase() {
  console.log('🌱 Starting TEST database seeding...\n');
  console.log(`📁 Database path: ${TEST_DB_PATH}\n`);

  const db = new (Database as any)(TEST_DB_PATH);

  try {
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

    // Phase 1: Verify and clear database
    verifyAndClearDatabase(db);

    // Phase 2: Seed core entities
    const { contactCount, companyCount } = seedCoreEntities(db);

    // Phase 3: Seed contact methods
    const { emailCount, phoneCount } = seedContactMethods(db);

    // Phase 4: Seed relationships
    const { tagCount, tagRelationCount, employmentCount } =
      seedRelationships(db);

    // Phase 5: Verify seeded data
    verifySeededData(db, {
      contactCount,
      companyCount,
      emailCount,
      phoneCount,
      tagCount,
      tagRelationCount,
      employmentCount,
    });
  } catch (error) {
    console.error('❌ Seeding failed:', error);
    throw error;
  } finally {
    db.close();
  }
}

// Run seeding if called directly
if (require.main === module) {
  seedTestDatabase().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}

export { seedTestDatabase };
