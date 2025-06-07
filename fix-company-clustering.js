#!/usr/bin/env node

/**
 * Fix Company Clustering Issue
 * 
 * This script fixes the issue where all companies are stuck with "Other/General" 
 * classification and aren't being picked up for AI clustering.
 */

console.log('🔧 Fixing Company Clustering Issue...\n');

const fixType = process.argv[2] || 'reset';

if (fixType === 'reset') {
  console.log('📝 Solution 1: Reset companies with "Other/General" to NULL');
  console.log('');
  console.log('Copy and paste this into the DevTools console of the running PersonalFlow app:');
  console.log('');
  console.log('// === Reset companies to NULL for re-clustering ===');
  console.log('async function resetCompaniesForClustering() {');
  console.log('  try {');
  console.log('    console.log("🔄 Resetting companies with Other/General classification...");');
  console.log('    ');
  console.log('    // Get current companies with Other/General');
  console.log('    const beforeStats = await window.api.invoke("company:getStats");');
  console.log('    console.log("📊 Before reset:", beforeStats);');
  console.log('    ');
  console.log('    // We need to use the database service directly since there is no reset API');
  console.log('    // This requires access to the main process database');
  console.log('    console.log("⚠️ This requires adding a reset API endpoint.");');
  console.log('    console.log("Alternative: Use the manual SQL fix below");');
  console.log('    ');
  console.log('  } catch (error) {');
  console.log('    console.error("❌ Reset failed:", error);');
  console.log('  }');
  console.log('}');
  console.log('');
  console.log('resetCompaniesForClustering();');
  console.log('');
  console.log('// === MANUAL SQL FIX (requires database access) ===');
  console.log('// UPDATE companies SET industry = NULL, sector = NULL');
  console.log('// WHERE industry = "Other" AND sector = "General";');
  
} else if (fixType === 'query') {
  console.log('📝 Solution 2: Show the code change needed to fix the clustering query');
  console.log('');
  console.log('The issue is in CompanyTrackingService.ts line ~668 in batchClusterSectors()');
  console.log('');
  console.log('Current query:');
  console.log('```sql');
  console.log('SELECT * FROM companies');
  console.log('WHERE (industry IS NULL OR industry = \'\' OR sector IS NULL OR sector = \'\')');
  console.log('ORDER BY created_at DESC');
  console.log('```');
  console.log('');
  console.log('Should be changed to:');
  console.log('```sql');
  console.log('SELECT * FROM companies');
  console.log('WHERE (industry IS NULL OR industry = \'\' OR industry = \'Other\' OR');
  console.log('       sector IS NULL OR sector = \'\' OR sector = \'General\')');
  console.log('ORDER BY created_at DESC');
  console.log('```');
  console.log('');
  console.log('This will pick up companies that have been set to "Other/General" by the fallback');
  console.log('classification and allow them to be re-clustered with AI.');
  
} else {
  console.log('Usage: node fix-company-clustering.js [reset|query]');
  console.log('');
  console.log('  reset - Show instructions to reset companies to NULL');
  console.log('  query - Show the code change needed to fix the clustering query');
}

console.log('\n🎯 Recommended Solution:');
console.log('1. Modify the clustering query to include "Other/General" companies');
console.log('2. This is a permanent fix that will work for future clustering operations');
console.log('3. Run: node fix-company-clustering.js query'); 