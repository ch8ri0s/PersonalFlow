/**
 * Test script for Company Sector Clustering
 * 
 * This script examines the companies data and tests the AI clustering functionality
 * to verify if sector clustering is generating expected results.
 */

console.log('🧪 Testing Company Sector Clustering...\n');

async function testCompanyClustering() {
  try {
    console.log('🔗 This test requires the PersonalFlow app to be running');
    console.log('📝 To test company clustering, open DevTools in the running app and paste:');
    console.log('');
    
    console.log('// === 1. Check current companies data ===');
    console.log('const companiesStats = await window.api.invoke("company:getStats");');
    console.log('console.log("📊 Company Stats:", companiesStats);');
    console.log('');
    
    console.log('const allCompanies = await window.api.invoke("company:getAllCompanies");');
    console.log('console.log("🏢 All Companies:", allCompanies);');
    console.log('');
    
    console.log('// === 2. Examine company data for clustering ===');
    console.log('allCompanies.forEach((company, index) => {');
    console.log('  console.log(`${index + 1}. ${company.name}:`);');
    console.log('  console.log(`   Domain: ${company.domain || "N/A"}`);');
    console.log('  console.log(`   Industry: ${company.industry || "N/A"}`);');
    console.log('  console.log(`   Sector: ${company.sector || "N/A"}`);');
    console.log('  console.log(`   Website: ${company.website || "N/A"}`);');
    console.log('  console.log("---");');
    console.log('});');
    console.log('');
    
    console.log('// === 3. Test AI clustering for a specific company ===');
    console.log('// Pick a company ID from the list above');
    console.log('const testCompanyId = allCompanies[0]?.id; // Use first company');
    console.log('if (testCompanyId) {');
    console.log('  console.log("🤖 Testing AI clustering for company:", testCompanyId);');
    console.log('  try {');
    console.log('    const clusterResult = await window.api.invoke("company:clusterSector", testCompanyId);');
    console.log('    console.log("✅ Clustering result:", clusterResult);');
    console.log('  } catch (error) {');
    console.log('    console.error("❌ Clustering failed:", error);');
    console.log('  }');
    console.log('}');
    console.log('');
    
    console.log('// === 4. Test Reset Functionality (NEW) ===');
    console.log('// This resets companies with "Other/General" back to NULL for re-clustering');
    console.log('try {');
    console.log('  const resetResult = await window.api.invoke("company:resetClassification");');
    console.log('  console.log("🔄 Reset result:", resetResult);');
    console.log('  ');
    console.log('  if (resetResult.companiesReset > 0) {');
    console.log('    console.log(`✅ ${resetResult.companiesReset} companies reset for re-clustering`);');
    console.log('  }');
    console.log('} catch (error) {');
    console.log('  console.error("❌ Reset failed:", error);');
    console.log('}');
    console.log('');
    
    console.log('// === 5. Run improved batch clustering ===');
    console.log('// The clustering query now includes "Other/General" companies');
    console.log('console.log("🔄 Starting improved batch clustering...");');
    console.log('try {');
    console.log('  const batchResult = await window.api.invoke("company:clusterSectors");');
    console.log('  console.log("✅ Batch clustering completed:", batchResult);');
    console.log('  ');
    console.log('  if (batchResult.processed > 0) {');
    console.log('    console.log(`📊 Processed ${batchResult.processed} companies`);');
    console.log('    console.log(`🎯 Successfully clustered ${batchResult.clustered} companies`);');
    console.log('  }');
    console.log('  ');
    console.log('  // Check results after clustering');
    console.log('  const updatedStats = await window.api.invoke("company:getStats");');
    console.log('  console.log("📊 Updated Company Stats:", updatedStats);');
    console.log('} catch (error) {');
    console.log('  console.error("❌ Batch clustering failed:", error);');
    console.log('}');
    console.log('');
    
    console.log('// === 6. Verify clustering quality ===');
    console.log('const finalCompanies = await window.api.invoke("company:getAllCompanies");');
    console.log('const clusteringQuality = {');
    console.log('  total: finalCompanies.length,');
    console.log('  withIndustry: finalCompanies.filter(c => c.industry && c.industry !== "Other").length,');
    console.log('  withSector: finalCompanies.filter(c => c.sector && c.sector !== "General").length,');
    console.log('  uncategorized: finalCompanies.filter(c => !c.industry || c.industry === "Other").length');
    console.log('};');
    console.log('console.log("🎯 Clustering Quality Assessment:", clusteringQuality);');
    console.log('');
    
    console.log('// === Expected Results (UPDATED) ===');
    console.log('// With the improved clustering system:');
    console.log('// - Companies with recognizable domains should be properly categorized');
    console.log('// - Technology companies should be in "Technology" industry'); 
    console.log('// - Financial companies should be in "Financial Services" industry');
    console.log('// - The reset functionality allows re-clustering "Other/General" companies');
    console.log('// - The improved query includes companies previously stuck as "Other/General"');
    console.log('// - AI clustering should now process all companies, not just NULL/empty ones');
    console.log('');
    console.log('// === Troubleshooting ===');
    console.log('// If companies are still "Other/General":');
    console.log('// 1. Check AI service configuration in Settings');
    console.log('// 2. Verify company names/domains are recognizable');
    console.log('// 3. Use reset functionality to clear previous classifications');
    console.log('// 4. Run clustering multiple times if needed');
    
  } catch (error) {
    console.error('❌ Test setup failed:', error);
  }
}

// Run the test
testCompanyClustering().then(() => {
  console.log('\n✅ Test instructions generated!');
  console.log('💡 Copy and paste the code above into the DevTools console of the running PersonalFlow app.');
}).catch(console.error); 