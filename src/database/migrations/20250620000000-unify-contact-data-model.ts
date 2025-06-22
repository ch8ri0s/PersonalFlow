/**
 * Migration: Unify Contact Data Model
 * Created at: 2025-06-20T00:00:00.000Z
 */
import { Database } from 'better-sqlite3';

export async function up(db: Database): Promise<void> {

    // 1. Create the new unified contacts table structure
    await db.exec(`
      CREATE TABLE IF NOT EXISTS contacts_new (
        id TEXT PRIMARY KEY,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        job_title TEXT,
        linkedin TEXT,
        twitter TEXT,
        website TEXT,
        avatar_url TEXT,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 2. Create multi-contact support tables
    await db.exec(`
      CREATE TABLE IF NOT EXISTS contact_emails (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        email TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'work',
        is_primary BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `);

    await db.exec(`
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
    `);

    await db.exec(`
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
    `);

    // 3. Migrate data from existing tables
    // First, check if 'people' table exists and has data
    const peopleTableExists = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name='people'
    `).get();

    const contactsTableExists = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name='contacts'
    `).get();

    // Priority: people table data over contacts table data (newer schema)
    if (peopleTableExists) {
      console.log('Migrating data from people table...');
      
      // Migrate from people table
      await db.exec(`
        INSERT INTO contacts_new (
          id, first_name, last_name, job_title, linkedin, twitter, 
          website, avatar_url, notes, created_at, updated_at
        )
        SELECT 
          id, first_name, last_name, job_title, linkedin, twitter,
          website, avatar_url, notes, created_at, updated_at
        FROM people
      `);

      // Migrate emails from people table
      await db.exec(`
        INSERT INTO contact_emails (id, contact_id, email, type, is_primary)
        SELECT 
          hex(randomblob(16)) as id,
          id as contact_id,
          email,
          'work' as type,
          1 as is_primary
        FROM people 
        WHERE email IS NOT NULL AND email != ''
      `);

      // Migrate phones from people table
      await db.exec(`
        INSERT INTO contact_phones (id, contact_id, phone, type, is_primary)
        SELECT 
          hex(randomblob(16)) as id,
          id as contact_id,
          phone,
          'work' as type,
          1 as is_primary
        FROM people 
        WHERE phone IS NOT NULL AND phone != ''
      `);

    } else if (contactsTableExists) {
      console.log('Migrating data from contacts table...');
      
      // Migrate from contacts table
      await db.exec(`
        INSERT INTO contacts_new (
          id, first_name, last_name, job_title, linkedin, twitter, 
          website, avatar_url, notes, created_at, updated_at
        )
        SELECT 
          id, 
          COALESCE(first_name, '') as first_name,
          COALESCE(last_name, '') as last_name,
          job_title, linkedin, twitter, website, 
          NULL as avatar_url, -- contacts table doesn't have avatar_url
          notes, created_at, updated_at
        FROM contacts
      `);

      // Migrate emails from contacts table
      await db.exec(`
        INSERT INTO contact_emails (id, contact_id, email, type, is_primary)
        SELECT 
          hex(randomblob(16)) as id,
          id as contact_id,
          email,
          'work' as type,
          1 as is_primary
        FROM contacts 
        WHERE email IS NOT NULL AND email != ''
      `);

      // Migrate phones from contacts table
      await db.exec(`
        INSERT INTO contact_phones (id, contact_id, phone, type, is_primary)
        SELECT 
          hex(randomblob(16)) as id,
          id as contact_id,
          phone,
          'work' as type,
          1 as is_primary
        FROM contacts 
        WHERE phone IS NOT NULL AND phone != ''
      `);
    }

    // 4. Update people_companies table to reference contacts instead of people
    const peopleCompaniesExists = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name='people_companies'
    `).get();

    if (peopleCompaniesExists) {
      // Rename person_id to contact_id in people_companies table
      await db.exec(`
        CREATE TABLE people_companies_new (
          id TEXT PRIMARY KEY,
          contact_id TEXT NOT NULL,
          company_id TEXT NOT NULL,
          role TEXT,
          start_date DATE,
          end_date DATE,
          is_primary BOOLEAN DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
          FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
        )
      `);

      await db.exec(`
        INSERT INTO people_companies_new (
          id, contact_id, company_id, role, start_date, end_date, 
          is_primary, created_at
        )
        SELECT 
          id, person_id as contact_id, company_id, role, start_date, 
          end_date, is_primary, created_at
        FROM people_companies
      `);

      await db.exec('DROP TABLE people_companies');
      await db.exec('ALTER TABLE people_companies_new RENAME TO people_companies');
    }

    // 5. Update notes table to reference contacts instead of people
    const notesExists = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name='notes'
    `).get();

    if (notesExists) {
      await db.exec(`
        UPDATE notes 
        SET entity_type = 'contact' 
        WHERE entity_type = 'person'
      `);
    }

    // 6. Update activities table to reference contacts instead of people
    const activitiesExists = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name='activities'
    `).get();

    if (activitiesExists) {
      await db.exec(`
        UPDATE activities 
        SET entity_type = 'contact' 
        WHERE entity_type = 'person'
      `);
    }

    // 7. Update entity_tags table to reference contacts instead of people
    const entityTagsExists = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name='entity_tags'
    `).get();

    if (entityTagsExists) {
      await db.exec(`
        UPDATE entity_tags 
        SET entity_type = 'contact' 
        WHERE entity_type = 'person'
      `);
    }

    // 8. Drop old tables and rename new ones
    if (peopleTableExists) {
      await db.exec('DROP TABLE people');
    }
    
    if (contactsTableExists) {
      await db.exec('DROP TABLE contacts');
    }

    await db.exec('ALTER TABLE contacts_new RENAME TO contacts');

    // 9. Create indexes for performance
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(first_name, last_name);
      CREATE INDEX IF NOT EXISTS idx_contacts_created_at ON contacts(created_at);
      CREATE INDEX IF NOT EXISTS idx_contacts_updated_at ON contacts(updated_at);
      
      CREATE INDEX IF NOT EXISTS idx_contact_emails_contact ON contact_emails(contact_id);
      CREATE INDEX IF NOT EXISTS idx_contact_emails_email ON contact_emails(email);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_primary_email ON contact_emails(contact_id) WHERE is_primary = 1;
      
      CREATE INDEX IF NOT EXISTS idx_contact_phones_contact ON contact_phones(contact_id);
      CREATE INDEX IF NOT EXISTS idx_contact_phones_phone ON contact_phones(phone);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_primary_phone ON contact_phones(contact_id) WHERE is_primary = 1;
      
      CREATE INDEX IF NOT EXISTS idx_contact_meeting_ids_contact ON contact_meeting_ids(contact_id);
      CREATE INDEX IF NOT EXISTS idx_contact_meeting_ids_platform ON contact_meeting_ids(platform);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_primary_meeting_platform ON contact_meeting_ids(contact_id, platform) WHERE is_primary = 1;
      
      CREATE INDEX IF NOT EXISTS idx_people_companies_contact ON people_companies(contact_id);
      CREATE INDEX IF NOT EXISTS idx_people_companies_company ON people_companies(company_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_primary_company ON people_companies(contact_id) WHERE is_primary = 1;
    `);

    console.log('Contact data model unification completed successfully');
}

export async function down(db: Database): Promise<void> {

    // This is a complex migration that would be difficult to reverse
    // We'll create a basic rollback that restores the old structure
    console.log('Rolling back contact data model unification...');

    // 1. Create old people table structure
    await db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        id TEXT PRIMARY KEY,
        first_name TEXT,
        last_name TEXT,
        email TEXT,
        phone TEXT,
        job_title TEXT,
        linkedin TEXT,
        twitter TEXT,
        website TEXT,
        avatar_url TEXT,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 2. Migrate data back from unified contacts table
    await db.exec(`
      INSERT INTO people (
        id, first_name, last_name, job_title, linkedin, twitter,
        website, avatar_url, notes, created_at, updated_at
      )
      SELECT 
        id, first_name, last_name, job_title, linkedin, twitter,
        website, avatar_url, notes, created_at, updated_at
      FROM contacts
    `);

    // 3. Restore email and phone data to people table
    await db.exec(`
      UPDATE people 
      SET email = (
        SELECT email FROM contact_emails 
        WHERE contact_id = people.id AND is_primary = 1
        LIMIT 1
      )
    `);

    await db.exec(`
      UPDATE people 
      SET phone = (
        SELECT phone FROM contact_phones 
        WHERE contact_id = people.id AND is_primary = 1
        LIMIT 1
      )
    `);

    // 4. Restore people_companies table structure
    await db.exec(`
      CREATE TABLE people_companies_old (
        id TEXT PRIMARY KEY,
        person_id TEXT NOT NULL,
        company_id TEXT NOT NULL,
        role TEXT,
        start_date DATE,
        end_date DATE,
        is_primary BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE CASCADE,
        FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
      )
    `);

    await db.exec(`
      INSERT INTO people_companies_old (
        id, person_id, company_id, role, start_date, end_date,
        is_primary, created_at
      )
      SELECT 
        id, contact_id as person_id, company_id, role, start_date,
        end_date, is_primary, created_at
      FROM people_companies
    `);

    // 5. Update references in other tables
    await db.exec(`
      UPDATE notes 
      SET entity_type = 'person' 
      WHERE entity_type = 'contact'
    `);

    await db.exec(`
      UPDATE activities 
      SET entity_type = 'person' 
      WHERE entity_type = 'contact'
    `);

    await db.exec(`
      UPDATE entity_tags 
      SET entity_type = 'person' 
      WHERE entity_type = 'contact'
    `);

    // 6. Drop new tables and restore old ones
    await db.exec('DROP TABLE IF EXISTS contact_emails');
    await db.exec('DROP TABLE IF EXISTS contact_phones');
    await db.exec('DROP TABLE IF EXISTS contact_meeting_ids');
    await db.exec('DROP TABLE IF EXISTS contacts');
    await db.exec('DROP TABLE IF EXISTS people_companies');
    await db.exec('ALTER TABLE people_companies_old RENAME TO people_companies');

    // 7. Create old indexes
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_people_email ON people(email);
      CREATE INDEX IF NOT EXISTS idx_people_companies_person ON people_companies(person_id);
      CREATE INDEX IF NOT EXISTS idx_people_companies_company ON people_companies(company_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_people_primary_company ON people_companies(person_id) WHERE is_primary = 1;
    `);

    console.log('Contact data model rollback completed');
  }
}