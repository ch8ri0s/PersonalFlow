/**
 * Relations Seeder
 *
 * Seeds relationships between entities
 */

const { v4: uuidv4 } = require('uuid');

/**
 * Seed relations between contacts and companies
 */
function seedRelations(db, contacts, companies) {
  console.log('🔗 Seeding relations...');

  const insertRelation = db.prepare(`
    INSERT INTO relations (
      id, from_entity_id, to_entity_id, relation_type, properties,
      created_at, updated_at, is_current
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = new Date().toISOString();
  let relationCount = 0;

  // Map contacts to companies based on company name
  const companyMap = new Map(companies.map(c => [c.name, c.id]));

  for (const contact of contacts) {
    const companyId = companyMap.get(contact.company);

    if (companyId) {
      // Contact works at Company
      insertRelation.run(
        uuidv4(),
        contact.id,
        companyId,
        'works_at',
        JSON.stringify({ job_title: contact.job_title }),
        now,
        now,
        1 // is_current
      );
      relationCount++;
    }

    // Create email entity and link to contact
    const emailId = uuidv4();
    db.prepare(`
      INSERT INTO entities (
        id, type, name, properties, confidence, source,
        created_at, updated_at, is_current
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      emailId,
      'Email',
      contact.email,
      JSON.stringify({ address: contact.email, type: 'work' }),
      1.0,
      'seed',
      now,
      now,
      1 // is_current
    );

    insertRelation.run(
      uuidv4(),
      contact.id,
      emailId,
      'has_email',
      JSON.stringify({ is_primary: true }),
      now,
      now,
      1 // is_current
    );
    relationCount++;

    // Create phone entity and link to contact
    if (contact.phone) {
      const phoneId = uuidv4();
      db.prepare(`
        INSERT INTO entities (
          id, type, name, properties, confidence, source,
          created_at, updated_at, is_current
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        phoneId,
        'Phone',
        contact.phone,
        JSON.stringify({ number: contact.phone, type: 'work' }),
        1.0,
        'seed',
        now,
        now,
        1 // is_current
      );

      insertRelation.run(
        uuidv4(),
        contact.id,
        phoneId,
        'has_phone',
        JSON.stringify({ is_primary: true }),
        now,
        now,
        1 // is_current
      );
      relationCount++;
    }
  }

  console.log(`  ✓ Created ${relationCount} relations`);

  return relationCount;
}

module.exports = { seedRelations };
