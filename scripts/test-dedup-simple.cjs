#!/usr/bin/env node

/**
 * Simple deduplication test that directly tests the logic
 * without initializing the full Electron environment
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

// Colors for console output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function log(message, color = colors.reset) {
  console.log(`${color}${message}${colors.reset}`);
}

function logSection(title) {
  console.log('\n' + '='.repeat(60));
  log(title, colors.bright + colors.cyan);
  console.log('='.repeat(60));
}

// Simple Levenshtein distance for string similarity
function levenshteinDistance(str1, str2) {
  const matrix = [];
  
  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }
  
  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  
  return matrix[str2.length][str1.length];
}

// Simple fuzzy matching
function fuzzyMatch(str1, str2, threshold = 0.7) {
  const s1 = str1.toLowerCase().trim();
  const s2 = str2.toLowerCase().trim();
  
  if (s1 === s2) return 1.0;
  
  const maxLen = Math.max(s1.length, s2.length);
  if (maxLen === 0) return 1.0;
  
  const distance = levenshteinDistance(s1, s2);
  const similarity = (maxLen - distance) / maxLen;
  
  return similarity;
}

// Contact similarity calculation
function calculateContactSimilarity(contact1, contact2) {
  let totalScore = 0;
  let weights = 0;
  
  // Name matching (highest weight)
  if (contact1.first_name && contact2.first_name) {
    const firstNameSim = fuzzyMatch(contact1.first_name, contact2.first_name);
    totalScore += firstNameSim * 30;
    weights += 30;
  }
  
  if (contact1.last_name && contact2.last_name) {
    const lastNameSim = fuzzyMatch(contact1.last_name, contact2.last_name);
    totalScore += lastNameSim * 30;
    weights += 30;
  }
  
  // Email matching (high weight for exact match)
  if (contact1.email && contact2.email) {
    const emailSim = contact1.email.toLowerCase() === contact2.email.toLowerCase() ? 1.0 : 0;
    totalScore += emailSim * 25;
    weights += 25;
  }
  
  // Company matching
  if (contact1.company && contact2.company) {
    const companySim = fuzzyMatch(contact1.company, contact2.company);
    totalScore += companySim * 10;
    weights += 10;
  }
  
  // Phone matching
  if (contact1.phone && contact2.phone) {
    const phone1 = contact1.phone.replace(/\D/g, '');
    const phone2 = contact2.phone.replace(/\D/g, '');
    const phoneSim = phone1 === phone2 ? 1.0 : 0;
    totalScore += phoneSim * 5;
    weights += 5;
  }
  
  return weights > 0 ? (totalScore / weights) * 100 : 0;
}

async function runTest() {
  try {
    logSection('Simple Deduplication Test');
    
    // Load test data
    const testDataPath = path.join(__dirname, '../tests/fixtures/deduplication-test-cases.json');
    const testData = JSON.parse(fs.readFileSync(testDataPath, 'utf-8'));
    log(`✓ Loaded ${testData.testCases.length} test cases`, colors.green);
    
    // Create in-memory database
    log('\nCreating in-memory database...', colors.cyan);
    const db = new Database(':memory:');
    
    // Create contacts table
    db.exec(`
      CREATE TABLE contacts (
        id TEXT PRIMARY KEY,
        first_name TEXT,
        last_name TEXT,
        email TEXT,
        phone TEXT,
        company TEXT,
        job_title TEXT,
        linkedin TEXT,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    
    // Insert test contacts
    const insertStmt = db.prepare(`
      INSERT INTO contacts (id, first_name, last_name, email, phone, company, job_title, linkedin)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    for (const contact of testData.existingContacts) {
      insertStmt.run(
        contact.id,
        contact.first_name,
        contact.last_name,
        contact.email,
        contact.phone,
        contact.company,
        contact.job_title,
        contact.linkedin
      );
    }
    
    log(`✓ Inserted ${testData.existingContacts.length} test contacts`, colors.green);
    
    // Run deduplication tests
    logSection('Running Deduplication Tests');
    
    let passed = 0;
    let failed = 0;
    
    for (const testCase of testData.testCases) {
      log(`\nTest: ${testCase.name}`, colors.bright);
      log(`  Testing: ${testCase.contact.first_name} ${testCase.contact.last_name}`, colors.cyan);
      
      // Find potential duplicates
      const allContacts = db.prepare('SELECT * FROM contacts').all();
      const duplicates = [];
      
      for (const existingContact of allContacts) {
        const similarity = calculateContactSimilarity(testCase.contact, existingContact);
        
        if (similarity >= 65) { // 65% threshold
          duplicates.push({
            ...existingContact,
            similarity: Math.round(similarity)
          });
        }
      }
      
      // Sort by similarity
      duplicates.sort((a, b) => b.similarity - a.similarity);
      
      // Check results
      const expectedCount = testCase.expectedDuplicates.length;
      const foundCount = duplicates.length;
      
      if (expectedCount === 0 && foundCount === 0) {
        log(`  ✓ PASSED - No duplicates found (as expected)`, colors.green);
        passed++;
      } else if (foundCount > 0) {
        log(`  ✓ Found ${foundCount} duplicate(s):`, colors.green);
        duplicates.forEach(dup => {
          log(`    - ${dup.first_name} ${dup.last_name} (${dup.email || 'no email'}): ${dup.similarity}%`, colors.cyan);
        });
        
        // Check if we found the expected duplicates
        const expectedIds = testCase.expectedDuplicates.map(d => d.id);
        const foundIds = duplicates.map(d => d.id);
        const foundExpected = expectedIds.some(id => foundIds.includes(id));
        
        if (foundExpected) {
          log(`  ✓ PASSED - Found expected duplicates`, colors.green);
          passed++;
        } else {
          log(`  ⚠ PARTIAL - Found duplicates but not the expected ones`, colors.yellow);
          log(`    Expected: ${expectedIds.join(', ')}`, colors.yellow);
          log(`    Found: ${foundIds.join(', ')}`, colors.yellow);
          failed++;
        }
      } else {
        log(`  ✗ FAILED - No duplicates found (expected ${expectedCount})`, colors.red);
        failed++;
      }
    }
    
    // Summary
    logSection('Test Summary');
    const total = passed + failed;
    const passRate = ((passed / total) * 100).toFixed(1);
    
    log(`Total Tests: ${total}`, colors.bright);
    log(`Passed: ${passed}`, colors.green);
    log(`Failed: ${failed}`, failed > 0 ? colors.red : colors.green);
    log(`Pass Rate: ${passRate}%`, passRate >= 70 ? colors.green : colors.yellow);
    
    // Close database
    db.close();
    
    process.exit(failed > 0 ? 1 : 0);
    
  } catch (error) {
    log(`\nFatal error: ${error.message}`, colors.red);
    console.error(error);
    process.exit(1);
  }
}

// Run the test
runTest();