#!/usr/bin/env node

/**
 * Direct test to check for "Toi Moi" duplicates in the database
 * This bypasses Jest and directly queries the database
 */

const path = require('path');
const os = require('os');
const sqlite3 = require('better-sqlite3');

console.log('🔍 Checking for "Toi Moi" duplicates in database...\n');

// Database path
const dbPath = path.join(os.homedir(), 'Library', 'Application Support', 'personalflow', 'database.db');

try {
  // Open database
  console.log('📂 Opening database:', dbPath);
  const db = sqlite3(dbPath, { readonly: true });
  
  // First, let's see all contacts with "Toi" or "Moi" in their name
  console.log('\n🔍 Searching for contacts containing "Toi" or "Moi"...');
  
  const searchQuery = `
    SELECT id, first_name, last_name, email, phone, company, created_at, updated_at
    FROM contacts 
    WHERE first_name LIKE '%Toi%' OR first_name LIKE '%Moi%' 
       OR last_name LIKE '%Toi%' OR last_name LIKE '%Moi%'
    ORDER BY first_name, last_name
  `;
  
  const matchingContacts = db.prepare(searchQuery).all();
  
  console.log(`📊 Found ${matchingContacts.length} contacts with "Toi" or "Moi" in their name:`);
  
  if (matchingContacts.length === 0) {
    console.log('ℹ️ No contacts found with "Toi" or "Moi" in their name');
    db.close();
    return;
  }
  
  // Display all matching contacts
  matchingContacts.forEach((contact, index) => {
    console.log(`\n  ${index + 1}. Contact ID: ${contact.id}`);
    console.log(`     Name: ${contact.first_name} ${contact.last_name}`);
    console.log(`     Email: ${contact.email || 'N/A'}`);
    console.log(`     Phone: ${contact.phone || 'N/A'}`);
    console.log(`     Company: ${contact.company || 'N/A'}`);
    console.log(`     Created: ${contact.created_at}`);
    console.log(`     Updated: ${contact.updated_at}`);
  });
  
  // If we have multiple contacts, check for potential duplicates
  if (matchingContacts.length > 1) {
    console.log('\n🔍 Analyzing potential duplicates...');
    
    // Simple duplicate detection logic
    for (let i = 0; i < matchingContacts.length; i++) {
      for (let j = i + 1; j < matchingContacts.length; j++) {
        const contact1 = matchingContacts[i];
        const contact2 = matchingContacts[j];
        
        console.log(`\n🔍 Comparing:`);
        console.log(`  Contact A: ${contact1.first_name} ${contact1.last_name} (${contact1.email || 'no email'})`);
        console.log(`  Contact B: ${contact2.first_name} ${contact2.last_name} (${contact2.email || 'no email'})`);
        
        // Check for exact name match
        const nameMatch = contact1.first_name === contact2.first_name && contact1.last_name === contact2.last_name;
        
        // Check for email match
        const emailMatch = contact1.email && contact2.email && contact1.email === contact2.email;
        
        // Check for phone match (normalize by removing spaces, dashes, etc.)
        const normalizePhone = (phone) => phone ? phone.replace(/[\\s\\-\\(\\)\\+]/g, '') : '';
        const phoneMatch = contact1.phone && contact2.phone && 
                          normalizePhone(contact1.phone) === normalizePhone(contact2.phone);
        
        // Calculate similarity
        let similarityFactors = [];
        if (nameMatch) similarityFactors.push('identical names');
        if (emailMatch) similarityFactors.push('identical emails');
        if (phoneMatch) similarityFactors.push('identical phones');
        
        // Check for similar names (case insensitive)
        const firstName1 = contact1.first_name?.toLowerCase() || '';
        const lastName1 = contact1.last_name?.toLowerCase() || '';
        const firstName2 = contact2.first_name?.toLowerCase() || '';
        const lastName2 = contact2.last_name?.toLowerCase() || '';
        
        if (!nameMatch && firstName1 === firstName2 && lastName1 === lastName2) {
          similarityFactors.push('names match (case insensitive)');
        }
        
        if (similarityFactors.length > 0) {
          console.log(`  🚨 POTENTIAL DUPLICATE: ${similarityFactors.join(', ')}`);
        } else {
          console.log(`  ✅ No obvious duplicate indicators`);
        }
      }
    }
  }
  
  // Let's also check the contact_methods table for additional contact information
  console.log('\n🔍 Checking contact methods for these contacts...');
  
  for (const contact of matchingContacts) {
    const contactMethods = db.prepare(`
      SELECT method_type, subtype, value, is_primary 
      FROM contact_methods 
      WHERE contact_id = ?
      ORDER BY method_type, is_primary DESC
    `).all(contact.id);
    
    if (contactMethods.length > 0) {
      console.log(`\n📞 Contact methods for ${contact.first_name} ${contact.last_name}:`);
      contactMethods.forEach(method => {
        console.log(`  ${method.method_type}${method.subtype ? ` (${method.subtype})` : ''}: ${method.value}${method.is_primary ? ' [PRIMARY]' : ''}`);
      });
    }
  }
  
  // Final summary
  console.log('\n📋 Summary:');
  console.log(`- Found ${matchingContacts.length} contacts with "Toi" or "Moi" in their name`);
  
  if (matchingContacts.length >= 2) {
    console.log(`- These contacts should be flagged by duplicate detection if they are indeed duplicates`);
    console.log(`- The ContactIntelligenceService should detect similarities based on name, email, and phone matching`);
  }
  
  db.close();
  console.log('\n✅ Analysis complete!');
  
} catch (error) {
  console.error('❌ Error:', error.message);
  console.error('Stack:', error.stack);
  process.exit(1);
}