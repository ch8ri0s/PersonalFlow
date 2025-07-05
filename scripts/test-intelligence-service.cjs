#!/usr/bin/env node

/**
 * Test ContactIntelligenceService with actual database
 */

const path = require('path');
const os = require('os');
const sqlite3 = require('better-sqlite3');

console.log('🔍 Testing ContactIntelligenceService with actual database...\n');

// Test the similarity algorithm directly
function calculateContactSimilarity(contact1, contact2) {
  const scores = {};
  const conflicts = [];
  
  // First name similarity (25% weight)
  const firstName1 = (contact1.first_name || '').toLowerCase().trim();
  const firstName2 = (contact2.first_name || '').toLowerCase().trim();
  if (firstName1 && firstName2) {
    scores.firstName = firstName1 === firstName2 ? 0.25 : 0;
  } else {
    scores.firstName = 0;
    if (firstName1 !== firstName2) {
      conflicts.push('first_name');
    }
  }

  // Last name similarity (25% weight)
  const lastName1 = (contact1.last_name || '').toLowerCase().trim();
  const lastName2 = (contact2.last_name || '').toLowerCase().trim();
  if (lastName1 && lastName2) {
    scores.lastName = lastName1 === lastName2 ? 0.25 : 0;
  } else {
    scores.lastName = 0;
    if (lastName1 !== lastName2) {
      conflicts.push('last_name');
    }
  }

  // Email similarity (exact match gets high weight)
  if (contact1.email && contact2.email) {
    if (contact1.email.toLowerCase() === contact2.email.toLowerCase()) {
      scores.email = 0.35; // 35% weight for exact email match
    } else {
      const domain1 = contact1.email.split('@')[1];
      const domain2 = contact2.email.split('@')[1];
      if (domain1 === domain2) {
        scores.email = 0.1; // 10% weight for same domain
      } else {
        scores.email = 0;
        conflicts.push('email');
      }
    }
  } else {
    scores.email = 0;
    if (contact1.email !== contact2.email) {
      conflicts.push('email');
    }
  }

  // Phone similarity (exact match gets high weight)
  if (contact1.phone && contact2.phone) {
    const phone1 = normalizePhone(contact1.phone);
    const phone2 = normalizePhone(contact2.phone);
    if (phone1 === phone2) {
      scores.phone = 0.15; // 15% weight for exact phone match
    } else {
      scores.phone = 0;
      conflicts.push('phone');
    }
  } else {
    scores.phone = 0;
    if (contact1.phone !== contact2.phone) {
      conflicts.push('phone');
    }
  }

  // Company similarity (10% weight)
  const company1 = (contact1.company || '').toLowerCase().trim();
  const company2 = (contact2.company || '').toLowerCase().trim();
  if (company1 && company2) {
    if (company1 === company2) {
      scores.company = 0.1; // 10% weight for exact company match
    } else {
      scores.company = 0;
      conflicts.push('company');
    }
  } else {
    scores.company = 0;
    if (company1 !== company2) {
      conflicts.push('company');
    }
  }

  // Bonus for identical full names (Option 2)
  const fullName1 = `${firstName1} ${lastName1}`.trim();
  const fullName2 = `${firstName2} ${lastName2}`.trim();
  if (fullName1 && fullName2 && fullName1 === fullName2 && fullName1.length > 0) {
    scores.identicalNameBonus = 0.25; // 25% bonus for identical full names
  }

  const totalScore = Object.values(scores).reduce((sum, score) => sum + score, 0);
  const confidence = Math.min(100, Math.round(totalScore * 100)); // Cap at 100%

  return { confidence, conflicts, scores };
}

function normalizePhone(phone) {
  // Remove all non-digits
  let normalized = phone.replace(/\D/g, '');
  
  // Remove leading country codes (1 for US/Canada, 001 international prefix for US)
  if (normalized.startsWith('001')) {
    normalized = normalized.substring(3);
  } else if (normalized.startsWith('1') && normalized.length === 11) {
    normalized = normalized.substring(1);
  }
  
  return normalized;
}

async function testDuplicateDetection() {
  const dbPath = path.join(os.homedir(), 'Library', 'Application Support', 'personalflow', 'database.db');
  
  try {
    console.log('📂 Opening database:', dbPath);
    const db = sqlite3(dbPath, { readonly: true });
    
    // Get all contacts
    const contacts = db.prepare(`
      SELECT 
        c.id, 
        c.first_name, 
        c.last_name, 
        c.company,
        c.created_at,
        c.updated_at
      FROM contacts c
      ORDER BY c.created_at
    `).all();
    
    console.log(`📊 Found ${contacts.length} contacts in database`);
    
    // Get contact methods for each contact
    const contactsWithMethods = contacts.map(contact => {
      const methods = db.prepare(`
        SELECT method_type, value, is_primary 
        FROM contact_methods 
        WHERE contact_id = ?
      `).all(contact.id);
      
      // Add primary email and phone to contact object
      const primaryEmail = methods.find(m => m.method_type === 'email' && m.is_primary)?.value || null;
      const primaryPhone = methods.find(m => m.method_type === 'phone' && m.is_primary)?.value || null;
      
      return {
        ...contact,
        email: primaryEmail,
        phone: primaryPhone
      };
    });
    
    console.log(`📊 Contacts with methods: ${contactsWithMethods.length}`);
    
    // Find "Toi Moi" contacts
    const toiMoiContacts = contactsWithMethods.filter(contact => 
      contact.first_name === 'Toi' && contact.last_name === 'Moi'
    );
    
    console.log(`🎯 Found ${toiMoiContacts.length} "Toi Moi" contacts:`);
    toiMoiContacts.forEach((contact, index) => {
      console.log(`  ${index + 1}. ID: ${contact.id}`);
      console.log(`     Email: ${contact.email || 'N/A'}`);
      console.log(`     Phone: ${contact.phone || 'N/A'}`);
      console.log(`     Created: ${contact.created_at}`);
    });
    
    if (toiMoiContacts.length >= 2) {
      console.log('\n🧮 Testing similarity calculation:');
      const contact1 = toiMoiContacts[0];
      const contact2 = toiMoiContacts[1];
      
      const similarity = calculateContactSimilarity(contact1, contact2);
      
      console.log(`\n📊 Similarity Results:`);
      console.log(`  Contact 1: ${contact1.first_name} ${contact1.last_name} (${contact1.email || 'no email'})`);
      console.log(`  Contact 2: ${contact2.first_name} ${contact2.last_name} (${contact2.email || 'no email'})`);
      console.log(`  Confidence: ${similarity.confidence}%`);
      console.log(`  Conflicts: ${similarity.conflicts.join(', ') || 'None'}`);
      console.log(`  Scores: ${Object.entries(similarity.scores).map(([key, value]) => `${key}=${Math.round(value*100)}%`).join(', ')}`);
      console.log(`  Threshold (60%): ${similarity.confidence >= 60 ? '✅ DUPLICATE DETECTED!' : '❌ Below threshold'}`);
    }
    
    // Test on all contacts to find duplicates
    console.log('\n🔍 Running duplicate detection on all contacts...');
    const duplicates = [];
    const processedPairs = new Set();
    
    for (let i = 0; i < contactsWithMethods.length; i++) {
      for (let j = i + 1; j < contactsWithMethods.length; j++) {
        const contact1 = contactsWithMethods[i];
        const contact2 = contactsWithMethods[j];
        
        const pairId = [contact1.id, contact2.id].sort().join('___');
        if (processedPairs.has(pairId)) continue;
        processedPairs.add(pairId);
        
        const similarity = calculateContactSimilarity(contact1, contact2);
        
        if (similarity.confidence >= 60) {
          duplicates.push({
            id: `dup-${pairId}`,
            name: `${contact1.first_name} ${contact1.last_name}`,
            email: contact1.email || 'No email',
            company: contact1.company || '',
            confidence: similarity.confidence,
            conflictFields: similarity.conflicts,
            contact1,
            contact2
          });
        }
      }
    }
    
    console.log(`\n📊 Found ${duplicates.length} duplicate pairs:`);
    duplicates.forEach((duplicate, index) => {
      console.log(`\n  ${index + 1}. ${duplicate.name} (${duplicate.confidence}%)`);
      console.log(`     Contact 1: ${duplicate.contact1.first_name} ${duplicate.contact1.last_name} (${duplicate.contact1.email || 'no email'})`);
      console.log(`     Contact 2: ${duplicate.contact2.first_name} ${duplicate.contact2.last_name} (${duplicate.contact2.email || 'no email'})`);
      console.log(`     Conflicts: ${duplicate.conflictFields.join(', ') || 'None'}`);
    });
    
    // Check if "Toi Moi" duplicates are detected
    const toiMoiDuplicates = duplicates.filter(d => d.name.includes('Toi Moi'));
    console.log(`\n🎯 "Toi Moi" duplicates detected: ${toiMoiDuplicates.length}`);
    
    if (toiMoiDuplicates.length > 0) {
      console.log('✅ SUCCESS: "Toi Moi" contacts are now being detected as duplicates!');
    } else {
      console.log('❌ ISSUE: "Toi Moi" contacts are still not being detected as duplicates');
    }
    
    db.close();
    
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

testDuplicateDetection();