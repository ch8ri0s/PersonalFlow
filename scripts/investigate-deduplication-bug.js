#!/usr/bin/env node

/**
 * Simple script to investigate the deduplication bug
 * This script will directly query the production database and test deduplication
 */

const Database = require('better-sqlite3');
const path = require('path');
const os = require('os');

// Production database path
const PRODUCTION_DB_PATH = path.join(
  os.homedir(),
  'Library/Application Support/personalflow/database.db'
);

const ROGER_FEDRER_TEST = {
  firstName: 'Roger',
  lastName: 'Fedrer', // Intentional typo
  email: 'roger.fedrer@test.com'
};

console.log('🔍 DEDUPLICATION BUG INVESTIGATION');
console.log('==================================\n');

async function investigateDatabase() {
  let database;

  try {
    console.log('📁 Database path:', PRODUCTION_DB_PATH);
    database = new Database(PRODUCTION_DB_PATH, { readonly: true });

    console.log('✅ Successfully connected to production database\n');

    // 1. Check if database has any contacts
    console.log('1️⃣ Checking database contents...');
    const contactCount = database.prepare('SELECT COUNT(*) as count FROM contacts').get();
    console.log(`   Total contacts: ${contactCount.count}`);

    if (contactCount.count === 0) {
      console.log('❌ No contacts found in database - this explains the bug!');
      return;
    }

    // 2. Look for Roger-related contacts
    console.log('\n2️⃣ Looking for Roger/Federer contacts...');
    const rogerContacts = database.prepare(`
      SELECT id, first_name, last_name, display_name
      FROM contacts
      WHERE first_name LIKE '%roger%'
         OR last_name LIKE '%roger%'
         OR first_name LIKE '%federer%'
         OR last_name LIKE '%federer%'
    `).all();

    console.log(`   Found ${rogerContacts.length} Roger/Federer contacts:`);
    rogerContacts.forEach(contact => {
      console.log(`   - ID: ${contact.id}, Name: ${contact.first_name} ${contact.last_name}, Display: ${contact.display_name}`);
    });

    if (rogerContacts.length === 0) {
      console.log('⚠️  No Roger Federer contacts found - creating one for testing...');

      // Create a test Roger Federer contact (read-only mode prevents this)
      console.log('   (Cannot create in read-only mode - need to add via app first)');
      return;
    }

    // 3. Test manual fuzzy matching
    console.log('\n3️⃣ Testing manual fuzzy matching...');
    const allContacts = database.prepare('SELECT first_name, last_name FROM contacts').all();

    const testName = `${ROGER_FEDRER_TEST.firstName} ${ROGER_FEDRER_TEST.lastName}`;
    console.log(`   Testing "${testName}" against existing contacts:`);

    const matches = [];
    for (const contact of allContacts) {
      const existingName = `${contact.first_name} ${contact.last_name}`;
      const similarity = calculateLevenshteinSimilarity(testName.toLowerCase(), existingName.toLowerCase());

      if (similarity > 0.7) {
        matches.push({
          name: existingName,
          similarity: similarity
        });
      }
    }

    console.log(`   Found ${matches.length} potential matches:`);
    matches.forEach(match => {
      console.log(`   - "${match.name}" (similarity: ${(match.similarity * 100).toFixed(1)}%)`);
    });

    if (matches.length === 0) {
      console.log('❌ No fuzzy matches found - this confirms the bug!');
    }

    // 4. Test specific Roger Federer vs Roger Fedrer
    console.log('\n4️⃣ Testing specific case: "Roger Fedrer" vs "Roger Federer"...');
    const similarity = calculateLevenshteinSimilarity('roger fedrer', 'roger federer');
    console.log(`   Similarity: ${(similarity * 100).toFixed(1)}%`);

    if (similarity > 0.8) {
      console.log('✅ High similarity detected - algorithm should work');
    } else {
      console.log('❌ Low similarity - algorithm threshold might be too high');
    }

  } catch (error) {
    console.error('❌ Error investigating database:', error.message);
    if (error.code === 'SQLITE_CANTOPEN') {
      console.log('💡 Database file might not exist yet. Try creating a contact first.');
    }
  } finally {
    if (database) {
      database.close();
    }
  }
}

// Simple Levenshtein distance calculation
function calculateLevenshteinSimilarity(str1, str2) {
  const matrix = Array(str2.length + 1).fill(null).map(() =>
    Array(str1.length + 1).fill(null)
  );

  for (let i = 0; i <= str1.length; i += 1) {
    matrix[0][i] = i;
  }

  for (let j = 0; j <= str2.length; j += 1) {
    matrix[j][0] = j;
  }

  for (let j = 1; j <= str2.length; j += 1) {
    for (let i = 1; i <= str1.length; i += 1) {
      const indicator = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[j][i] = Math.min(
        matrix[j][i - 1] + 1,     // deletion
        matrix[j - 1][i] + 1,     // insertion
        matrix[j - 1][i - 1] + indicator // substitution
      );
    }
  }

  const distance = matrix[str2.length][str1.length];
  const maxLength = Math.max(str1.length, str2.length);
  return 1 - (distance / maxLength);
}

// Run the investigation
investigateDatabase().then(() => {
  console.log('\n🔍 Investigation complete');
}).catch(error => {
  console.error('Fatal error:', error);
});