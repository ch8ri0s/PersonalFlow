/**
 * Production database state investigation
 * Tests the actual production database and IPC handlers
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Database from 'better-sqlite3';
import path from 'path';
import os from 'os';
import { DatabaseService } from '../../../src/services/core/DatabaseService';
import { EntityService } from '../services/kg/EntityServiceFacade';
import { ContactDeduplicationService } from '../../../src/services/contact/ContactDeduplicationService';

// Production database path
const PRODUCTION_DB_PATH = path.join(
  os.homedir(),
  'Library/Application Support/personalflow/database.db'
);

const ROGER_FEDRER_TEST_DATA = {
  firstName: 'Roger',
  lastName: 'Fedrer', // Intentional typo to test deduplication
  email: 'roger.fedrer@test.com',
  phone: '+41791234999',
  title: 'Tennis Player',
  companyName: 'Test ATP',
  notes: 'Test contact for deduplication',
  tags: ['test'],
};

describe('Production Database Investigation', () => {
  let database: Database.Database;
  let databaseService: DatabaseService;
  let contactService: ContactService;
  let deduplicationService: ContactDeduplicationService;

  beforeAll(async () => {
    console.log('\n=== PRODUCTION DATABASE INVESTIGATION ===');
    console.log('Database path:', PRODUCTION_DB_PATH);

    try {
      database = new Database(PRODUCTION_DB_PATH, { readonly: false });
      databaseService = new DatabaseService(database);
      contactService = new EntityService(databaseService);
      deduplicationService = new ContactDeduplicationService(contactService);

      console.log('✅ Successfully connected to production database');
    } catch (error) {
      console.error('❌ Failed to connect to production database:', error);
      throw error;
    }
  });

  describe('Database State Analysis', () => {
    it('should analyze existing contacts in production database', async () => {
      console.log('\n--- Analyzing existing contacts ---');

      const allContactsResult = await contactService.getAll();
      expect(allContactsResult.success).toBe(true);

      const contacts = allContactsResult.data;
      console.log(`Total contacts in database: ${contacts.length}`);

      // Look for any Roger contacts
      const rogerContacts = contacts.filter(
        (contact) =>
          contact.firstName?.toLowerCase().includes('roger') ||
          contact.lastName?.toLowerCase().includes('roger') ||
          contact.firstName?.toLowerCase().includes('federer') ||
          contact.lastName?.toLowerCase().includes('federer')
      );

      console.log('Roger/Federer contacts found:', rogerContacts.length);
      rogerContacts.forEach((contact) => {
        console.log('- Contact:', {
          id: contact.id,
          firstName: contact.firstName,
          lastName: contact.lastName,
          email: contact.email,
          phone: contact.phone,
        });
      });

      // Show first 5 contacts for context
      console.log('\nFirst 5 contacts for context:');
      contacts.slice(0, 5).forEach((contact) => {
        console.log('- Contact:', {
          id: contact.id,
          firstName: contact.firstName,
          lastName: contact.lastName,
          email: contact.email,
        });
      });
    });

    it('should test deduplication against existing production data', async () => {
      console.log('\n--- Testing deduplication against production data ---');

      const deduplicationResult = await deduplicationService.findDuplicates(
        ROGER_FEDRER_TEST_DATA
      );

      console.log('Deduplication test input:', ROGER_FEDRER_TEST_DATA);
      console.log('Deduplication result success:', deduplicationResult.success);

      if (deduplicationResult.success) {
        console.log(
          'Duplicates found:',
          deduplicationResult.data.duplicates.length
        );

        deduplicationResult.data.duplicates.forEach((duplicate, index) => {
          console.log(`Duplicate ${index + 1}:`, {
            id: duplicate.contact.id,
            firstName: duplicate.contact.firstName,
            lastName: duplicate.contact.lastName,
            confidence: duplicate.confidence,
            reason: duplicate.reason,
          });
        });

        if (deduplicationResult.data.duplicates.length === 0) {
          console.log('⚠️  No duplicates found - this might indicate the bug');
        }
      } else {
        console.error('❌ Deduplication failed:', deduplicationResult.error);
      }
    });

    it('should manually test fuzzy matching algorithms', async () => {
      console.log('\n--- Manual fuzzy matching test ---');

      // Get all contacts and manually test fuzzy matching
      const allContactsResult = await contactService.getAll();
      const contacts = allContactsResult.data;

      // Test against each contact manually
      const testResults = [];

      for (const contact of contacts) {
        // Simple fuzzy matching test
        const nameMatch = calculateNameSimilarity(
          `${ROGER_FEDRER_TEST_DATA.firstName} ${ROGER_FEDRER_TEST_DATA.lastName}`,
          `${contact.firstName} ${contact.lastName}`
        );

        if (nameMatch > 0.7) {
          testResults.push({
            contact: {
              id: contact.id,
              firstName: contact.firstName,
              lastName: contact.lastName,
            },
            similarity: nameMatch,
          });
        }
      }

      console.log('Manual fuzzy matching results:', testResults);

      if (testResults.length === 0) {
        console.log(
          '⚠️  Manual fuzzy matching found no matches - investigating further'
        );

        // Test with exact "Roger Federer" if exists
        const exactMatch = contacts.find(
          (c) =>
            c.firstName?.toLowerCase() === 'roger' &&
            c.lastName?.toLowerCase() === 'federer'
        );

        if (exactMatch) {
          console.log('Found exact Roger Federer:', exactMatch);
          const similarity = calculateNameSimilarity(
            'Roger Fedrer',
            'Roger Federer'
          );
          console.log('Roger Fedrer vs Roger Federer similarity:', similarity);
        }
      }
    });
  });

  afterAll(() => {
    if (database) {
      console.log('Closing database connection');
      database.close();
    }
  });
});

// Helper function for manual similarity calculation
function calculateNameSimilarity(name1: string, name2: string): number {
  // Simple Levenshtein distance implementation
  const a = name1.toLowerCase();
  const b = name2.toLowerCase();

  const matrix = Array(b.length + 1)
    .fill(null)
    .map(() => Array(a.length + 1).fill(null));

  for (let i = 0; i <= a.length; i += 1) {
    matrix[0][i] = i;
  }

  for (let j = 0; j <= b.length; j += 1) {
    matrix[j][0] = j;
  }

  for (let j = 1; j <= b.length; j += 1) {
    for (let i = 1; i <= a.length; i += 1) {
      const indicator = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[j][i] = Math.min(
        matrix[j][i - 1] + 1, // deletion
        matrix[j - 1][i] + 1, // insertion
        matrix[j - 1][i - 1] + indicator // substitution
      );
    }
  }

  const distance = matrix[b.length][a.length];
  const maxLength = Math.max(a.length, b.length);
  return 1 - distance / maxLength;
}
