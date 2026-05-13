/**
 * Test Data Population for Deduplication Edge Cases
 *
 * This script populates a test database with comprehensive edge case data
 * for testing deduplication logic in PersonalFlow CRM.
 *
 * Usage:
 *   import { populateDedupTestData } from './populate-dedup-test-data';
 *   const data = await populateDedupTestData(db);
 *
 * @module tests/helpers/populate-dedup-test-data
 */

import type { TestDatabase } from './test-database';
import { EntityFactory } from './entity-factory';
import { RelationshipFactory } from './relationship-factory';
import { seedEntities, seedRelations } from './test-database';
import type { Entity } from '../../src/types/kg/entity.types';
import type { Relation } from '../../src/services/kg/RelationshipService.types';
import * as Database from 'better-sqlite3';

/**
 * Test data categories for deduplication edge cases
 */
export interface DedupTestData {
  // Same email, different names
  sameEmailDifferentNames: Entity[];

  // Same name, different emails
  sameNameDifferentEmails: Entity[];

  // Similar names (typos, variations)
  similarNames: Entity[];

  // Same phone, different names
  samePhoneDifferentNames: Entity[];

  // Partial data matches
  partialMatches: Entity[];

  // Empty/null field edge cases
  emptyFields: Entity[];

  // Case sensitivity edge cases
  caseSensitivity: Entity[];

  // Special characters in names
  specialCharacters: Entity[];

  // Different order of first/last names
  nameOrder: Entity[];

  // Nicknames vs full names
  nicknameVariations: Entity[];

  // All created entities
  allEntities: Entity[];

  // All relationships
  allRelations: Relation[];
}

/**
 * Populate database with comprehensive deduplication test data
 */
export async function populateDedupTestData(
  db: TestDatabase | Database.Database
): Promise<DedupTestData> {
  const result: DedupTestData = {
    sameEmailDifferentNames: [],
    sameNameDifferentEmails: [],
    similarNames: [],
    samePhoneDifferentNames: [],
    partialMatches: [],
    emptyFields: [],
    caseSensitivity: [],
    specialCharacters: [],
    nameOrder: [],
    nicknameVariations: [],
    allEntities: [],
    allRelations: [],
  };

  // Clear existing data
  if ('clear' in db && typeof db.clear === 'function') {
    await db.clear();
  } else {
    // Direct database - clear tables
    (db as Database.Database).exec('DELETE FROM observations');
    (db as Database.Database).exec('DELETE FROM relations');
    (db as Database.Database).exec('DELETE FROM entities');
  }

  // Category 1: Same email, different names
  result.sameEmailDifferentNames = await seedEntities(db, [
    EntityFactory.createContact({
      overrides: {
        first_name: 'John',
        last_name: 'Smith',
        email: 'john.smith@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Jonathan',
        last_name: 'Smith',
        email: 'john.smith@example.com', // Same email
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'J.',
        last_name: 'Smith',
        email: 'john.smith@example.com', // Same email
      },
    }),
  ]);

  // Category 2: Same name, different emails
  result.sameNameDifferentEmails = await seedEntities(db, [
    EntityFactory.createContact({
      overrides: {
        first_name: 'Sarah',
        last_name: 'Johnson',
        email: 'sarah.johnson@company1.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Sarah',
        last_name: 'Johnson',
        email: 'sarah.johnson@company2.com', // Different email
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Sarah',
        last_name: 'Johnson',
        email: 'sjohnson@personal.com', // Different email format
      },
    }),
  ]);

  // Category 3: Similar names (typos, variations)
  result.similarNames = await seedEntities(db, [
    EntityFactory.createContact({
      overrides: {
        first_name: 'Michael',
        last_name: 'Thompson',
        email: 'michael.thompson@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Micheal', // Typo
        last_name: 'Thompson',
        email: 'micheal.thompson@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Mike',
        last_name: 'Thompson',
        email: 'mike.thompson@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Michael',
        last_name: 'Thomson', // Typo
        email: 'michael.thomson@example.com',
      },
    }),
  ]);

  // Category 4: Same phone, different names
  const sharedPhone = '+1-555-123-4567';
  result.samePhoneDifferentNames = await seedEntities(db, [
    EntityFactory.createContact({
      overrides: {
        first_name: 'David',
        last_name: 'Brown',
        email: 'david.brown@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Dave',
        last_name: 'Brown',
        email: 'dave.brown@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'D.',
        last_name: 'Brown',
        email: 'd.brown@example.com',
      },
    }),
  ]);

  // Create phone entities and relationships
  const phoneEntity = await seedEntities(db, [
    EntityFactory.createPhone({
      overrides: {
        number: sharedPhone,
        type: 'mobile',
        is_primary: true,
      },
    }),
  ]);

  for (const contact of result.samePhoneDifferentNames) {
    result.allRelations.push(
      ...(await seedRelations(db, [
        RelationshipFactory.createHasPhone(contact.id, phoneEntity[0].id),
      ]))
    );
  }

  // Category 5: Partial data matches
  result.partialMatches = await seedEntities(db, [
    EntityFactory.createContact({
      overrides: {
        first_name: 'Emily',
        last_name: 'Davis',
        email: 'emily.davis@example.com',
        title: 'Software Engineer',
        company: 'TechCorp',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Emily',
        last_name: 'Davis',
        // No email
        title: 'Software Engineer',
        company: 'TechCorp',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Emily',
        last_name: 'Davis',
        email: 'emily.davis@example.com',
        // No title or company
      },
    }),
  ]);

  // Category 6: Empty/null field edge cases
  result.emptyFields = await seedEntities(db, [
    EntityFactory.createContact({
      overrides: {
        first_name: 'Robert',
        last_name: 'Wilson',
        email: '', // Empty email
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Robert',
        last_name: 'Wilson',
        // No email property
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: '',
        last_name: 'Wilson',
        email: 'wilson@example.com',
      },
    }),
  ]);

  // Category 7: Case sensitivity edge cases
  result.caseSensitivity = await seedEntities(db, [
    EntityFactory.createContact({
      overrides: {
        first_name: 'jennifer',
        last_name: 'anderson',
        email: 'jennifer.anderson@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Jennifer',
        last_name: 'Anderson',
        email: 'Jennifer.Anderson@example.com', // Different case
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'JENNIFER',
        last_name: 'ANDERSON',
        email: 'JENNIFER.ANDERSON@EXAMPLE.COM', // All caps
      },
    }),
  ]);

  // Category 8: Special characters in names
  result.specialCharacters = await seedEntities(db, [
    EntityFactory.createContact({
      overrides: {
        first_name: "O'Brien",
        last_name: 'McCarthy',
        email: 'obrien@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'OBrien', // No apostrophe
        last_name: 'McCarthy',
        email: 'obrien@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Jean-Pierre',
        last_name: 'Dubois',
        email: 'jeanpierre@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Jean Pierre', // Space instead of hyphen
        last_name: 'Dubois',
        email: 'jeanpierre@example.com',
      },
    }),
  ]);

  // Category 9: Different order of first/last names
  result.nameOrder = await seedEntities(db, [
    EntityFactory.createContact({
      overrides: {
        first_name: 'Maria',
        last_name: 'Garcia',
        email: 'maria.garcia@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Garcia',
        last_name: 'Maria',
        email: 'garcia.maria@example.com', // Names swapped
      },
    }),
  ]);

  // Category 10: Nicknames vs full names
  result.nicknameVariations = await seedEntities(db, [
    EntityFactory.createContact({
      overrides: {
        first_name: 'William',
        last_name: 'Taylor',
        email: 'william.taylor@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Bill',
        last_name: 'Taylor',
        email: 'bill.taylor@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Will',
        last_name: 'Taylor',
        email: 'will.taylor@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Elizabeth',
        last_name: 'Martinez',
        email: 'elizabeth.martinez@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Liz',
        last_name: 'Martinez',
        email: 'liz.martinez@example.com',
      },
    }),
    EntityFactory.createContact({
      overrides: {
        first_name: 'Beth',
        last_name: 'Martinez',
        email: 'beth.martinez@example.com',
      },
    }),
  ]);

  // Aggregate all entities
  result.allEntities = [
    ...result.sameEmailDifferentNames,
    ...result.sameNameDifferentEmails,
    ...result.similarNames,
    ...result.samePhoneDifferentNames,
    ...result.partialMatches,
    ...result.emptyFields,
    ...result.caseSensitivity,
    ...result.specialCharacters,
    ...result.nameOrder,
    ...result.nicknameVariations,
    ...phoneEntity,
  ];

  return result;
}

/**
 * Quick statistics about populated test data
 */
export function getDedupTestDataStats(
  data: DedupTestData
): Record<string, number> {
  return {
    'Same Email, Different Names': data.sameEmailDifferentNames.length,
    'Same Name, Different Emails': data.sameNameDifferentEmails.length,
    'Similar Names (Typos)': data.similarNames.length,
    'Same Phone, Different Names': data.samePhoneDifferentNames.length,
    'Partial Matches': data.partialMatches.length,
    'Empty Fields': data.emptyFields.length,
    'Case Sensitivity': data.caseSensitivity.length,
    'Special Characters': data.specialCharacters.length,
    'Name Order Variations': data.nameOrder.length,
    'Nickname Variations': data.nicknameVariations.length,
    'Total Entities': data.allEntities.length,
    'Total Relations': data.allRelations.length,
  };
}

/**
 * Print test data statistics to console
 */
export function printDedupTestDataStats(data: DedupTestData): void {
  const stats = getDedupTestDataStats(data);
  console.log('\n=== Deduplication Test Data Statistics ===');
  Object.entries(stats).forEach(([key, value]) => {
    console.log(`${key}: ${value}`);
  });
  console.log('==========================================\n');
}
