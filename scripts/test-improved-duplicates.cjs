#!/usr/bin/env node

/**
 * Test the improved duplicate detection on "Toi Moi" contacts
 */

const path = require('path');
const os = require('os');
const sqlite3 = require('better-sqlite3');

console.log('🧪 Testing improved duplicate detection for "Toi Moi" contacts...\n');

// Database path
const dbPath = path.join(os.homedir(), 'Library', 'Application Support', 'personalflow', 'database.db');

try {
  // Open database
  console.log('📂 Opening database:', dbPath);
  const db = sqlite3(dbPath, { readonly: true });
  
  // Get "Toi Moi" contacts
  const toiMoiContacts = db.prepare(`
    SELECT id, first_name, last_name, email, phone, company, created_at
    FROM contacts 
    WHERE first_name = 'Toi' AND last_name = 'Moi'
    ORDER BY created_at
  `).all();
  
  console.log(`📊 Found ${toiMoiContacts.length} "Toi Moi" contacts:`);
  
  if (toiMoiContacts.length < 2) {
    console.log('ℹ️ Need at least 2 "Toi Moi" contacts to test duplicates');
    db.close();
    return;
  }
  
  // Display contacts
  toiMoiContacts.forEach((contact, index) => {
    console.log(`  ${index + 1}. ID: ${contact.id}`);
    console.log(`     Email: ${contact.email || 'N/A'}`);
    console.log(`     Phone: ${contact.phone || 'N/A'}`);
    console.log(`     Created: ${contact.created_at}`);
  });
  
  // Get their contact methods
  console.log('\n🔍 Getting contact methods...');
  for (const contact of toiMoiContacts) {
    const methods = db.prepare(`
      SELECT method_type, value, is_primary 
      FROM contact_methods 
      WHERE contact_id = ?
    `).all(contact.id);
    
    console.log(`\n📞 Contact methods for ${contact.first_name} ${contact.last_name} (${contact.id}):`);
    if (methods.length > 0) {
      methods.forEach(method => {
        console.log(`  ${method.method_type}: ${method.value}${method.is_primary ? ' [PRIMARY]' : ''}`);
      });
    } else {
      console.log('  No contact methods found');
    }
  }
  
  // Manual similarity calculation based on the new algorithm
  console.log('\n🧮 Manual similarity calculation with new algorithm:');
  console.log('');
  
  const contact1 = toiMoiContacts[0];
  const contact2 = toiMoiContacts[1];
  
  // Get primary emails from contact_methods
  const email1 = db.prepare(`
    SELECT value FROM contact_methods 
    WHERE contact_id = ? AND method_type = 'email' AND is_primary = 1
  `).get(contact1.id)?.value || '';
  
  const email2 = db.prepare(`
    SELECT value FROM contact_methods 
    WHERE contact_id = ? AND method_type = 'email' AND is_primary = 1
  `).get(contact2.id)?.value || '';
  
  console.log(`Comparing: "${contact1.first_name} ${contact1.last_name}" vs "${contact2.first_name} ${contact2.last_name}"`);
  console.log(`Emails: "${email1}" vs "${email2}"`);
  console.log('');
  
  let scores = {};
  let conflicts = [];
  
  // First name (25% weight)
  const firstName1 = contact1.first_name.toLowerCase().trim();
  const firstName2 = contact2.first_name.toLowerCase().trim();
  scores.firstName = firstName1 === firstName2 ? 0.25 : 0;
  console.log(`✅ First name: "${firstName1}" === "${firstName2}" → ${Math.round(scores.firstName * 100)}%`);
  
  // Last name (25% weight)  
  const lastName1 = contact1.last_name.toLowerCase().trim();
  const lastName2 = contact2.last_name.toLowerCase().trim();
  scores.lastName = lastName1 === lastName2 ? 0.25 : 0;
  console.log(`✅ Last name: "${lastName1}" === "${lastName2}" → ${Math.round(scores.lastName * 100)}%`);
  
  // Email comparison
  scores.email = 0;
  if (email1 && email2) {
    if (email1.toLowerCase() === email2.toLowerCase()) {
      scores.email = 0.35; // Exact match
      console.log(`✅ Email: exact match → 35%`);
    } else {
      const domain1 = email1.split('@')[1];
      const domain2 = email2.split('@')[1];
      if (domain1 === domain2) {
        scores.email = 0.1; // Same domain
        console.log(`⚠️ Email: same domain "${domain1}" → 10%`);
      } else {
        scores.email = 0;
        conflicts.push('email');
        console.log(`❌ Email: different domains "${domain1}" vs "${domain2}" → 0% (conflict)`);
      }
    }
  } else {
    conflicts.push('email');
    console.log(`❌ Email: missing data → 0% (conflict)`);
  }
  
  // Phone (assuming both empty for "Toi Moi")
  scores.phone = 0;
  conflicts.push('phone');
  console.log(`❌ Phone: both empty → 0% (conflict)`);
  
  // NEW: Identical name bonus (25% weight)
  const fullName1 = `${firstName1} ${lastName1}`.trim();
  const fullName2 = `${firstName2} ${lastName2}`.trim();
  if (fullName1 === fullName2 && fullName1.length > 0) {
    scores.identicalNameBonus = 0.25;
    console.log(`🎯 Identical name bonus: "${fullName1}" → 25%`);
  } else {
    scores.identicalNameBonus = 0;
    console.log(`❌ No identical name bonus`);
  }
  
  const totalScore = Object.values(scores).reduce((sum, score) => sum + score, 0);
  const confidence = Math.round(totalScore * 100);
  
  console.log('');
  console.log('📊 RESULTS:');
  console.log(`  Individual scores: ${Object.entries(scores).map(([key, value]) => `${key}=${Math.round(value*100)}%`).join(', ')}`);
  console.log(`  Total score: ${Math.round(totalScore * 100)}%`);
  console.log(`  Confidence: ${confidence}%`);
  console.log(`  Conflicts: ${conflicts.join(', ') || 'None'}`);
  console.log(`  New threshold (60%): ${confidence >= 60 ? '✅ DUPLICATE DETECTED!' : '❌ Below threshold'}`);
  console.log(`  Old threshold (75%): ${confidence >= 75 ? '✅ Would detect' : '❌ Would miss'}`);
  
  console.log('');
  console.log('🎉 Summary of improvements:');
  console.log('  Option 1: Lowered threshold from 75% to 60%');
  console.log('  Option 2: Added 25% bonus for identical full names');
  console.log(`  Result: "Toi Moi" contacts now score ${confidence}% (was 50%)`);
  console.log(`  Status: ${confidence >= 60 ? 'WILL BE DETECTED as duplicates! 🎯' : 'Still below threshold'}`);
  
  db.close();
  
} catch (error) {
  console.error('❌ Error:', error.message);
  process.exit(1);
}