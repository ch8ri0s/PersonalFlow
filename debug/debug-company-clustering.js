// Copy and paste this into the DevTools console of the running PersonalFlow app
// to debug why company sector clustering is not working properly

console.log('🔍 Debugging Company Sector Clustering...\n');

async function debugCompanyClustering() {
  try {
    // === 1. Check current companies data ===
    console.log('📊 === STEP 1: Current Company Data ===');
    const companiesStats = await window.api.invoke("company:getStats");
    console.log("Company Stats:", companiesStats);
    
    const allCompanies = await window.api.invoke("company:getAllCompanies");
    console.log("All Companies Count:", allCompanies.length);
    
    // Display each company's current data
    allCompanies.forEach((company, index) => {
      console.log(`${index + 1}. ${company.name}:`);
      console.log(`   ID: ${company.id}`);
      console.log(`   Domain: ${company.domain || "N/A"}`);
      console.log(`   Website: ${company.website || "N/A"}`);
      console.log(`   Industry: ${company.industry || "NONE"}`);
      console.log(`   Sector: ${company.sector || "NONE"}`);
      console.log(`   Confidence: ${company.confidence_score || "N/A"}`);
      console.log('   ---');
    });
    
    console.log('\n');
    
    // === 2. Check AI Service Availability ===
    console.log('🤖 === STEP 2: AI Service Availability ===');
    try {
      // Try to check if AI services are available via the main process
      const services = await window.api.invoke('debug:getServiceStatus') || {};
      console.log('AI Service Status:', services.aiService ? '✅ Available' : '❌ Not Available');
      console.log('Transformers Service Status:', services.transformersService ? '✅ Available' : '❌ Not Available');
    } catch (error) {
      console.log('⚠️ Could not check service status:', error.message);
      console.log('This is expected if debug:getServiceStatus handler is not implemented');
    }
    
    console.log('\n');
    
    // === 3. Test Individual Company Clustering ===
    console.log('🎯 === STEP 3: Testing Individual Company Clustering ===');
    
    if (allCompanies.length > 0) {
      const testCompany = allCompanies[0];
      console.log(`Testing clustering for: ${testCompany.name} (${testCompany.domain || testCompany.website})`);
      
      try {
        const clusterResult = await window.api.invoke("company:clusterSector", testCompany.id);
        console.log("✅ Individual clustering result:", clusterResult);
      } catch (error) {
        console.error("❌ Individual clustering failed:", error);
        console.log("This suggests the clustering method itself is broken");
      }
    }
    
    console.log('\n');
    
    // === 4. Test Batch Clustering ===
    console.log('⚡ === STEP 4: Running Batch Clustering ===');
    console.log('This will attempt to re-cluster all companies...');
    
    try {
      const batchResult = await window.api.invoke("company:clusterSectors");
      console.log("✅ Batch clustering completed:", batchResult);
      
      if (batchResult.processed === 0) {
        console.log("⚠️ No companies were processed. This might mean:");
        console.log("   - All companies already have industry/sector assigned");
        console.log("   - The query is filtering out all companies");
      }
      
      if (batchResult.clustered === 0 && batchResult.processed > 0) {
        console.log("⚠️ Companies were processed but none were clustered. This suggests:");
        console.log("   - AI services are not working");
        console.log("   - Clustering logic is failing");
        console.log("   - All companies are falling back to rule-based classification");
      }
      
      if (batchResult.errors && batchResult.errors.length > 0) {
        console.log("❌ Clustering errors:");
        batchResult.errors.forEach(error => console.log(`   - ${error}`));
      }
      
    } catch (error) {
      console.error("❌ Batch clustering failed completely:", error);
    }
    
    console.log('\n');
    
    // === 5. Check Results After Clustering ===
    console.log('📈 === STEP 5: Results After Clustering ===');
    
    const updatedStats = await window.api.invoke("company:getStats");
    console.log("Updated Company Stats:", updatedStats);
    
    const finalCompanies = await window.api.invoke("company:getAllCompanies");
    
    // Analyze clustering quality
    const clusteringAnalysis = {
      total: finalCompanies.length,
      withIndustry: finalCompanies.filter(c => c.industry && c.industry !== "Other").length,
      withSector: finalCompanies.filter(c => c.sector && c.sector !== "General").length,
      stillOther: finalCompanies.filter(c => !c.industry || c.industry === "Other").length,
      byIndustry: {}
    };
    
    // Group by industry
    finalCompanies.forEach(company => {
      const industry = company.industry || "None";
      if (!clusteringAnalysis.byIndustry[industry]) {
        clusteringAnalysis.byIndustry[industry] = 0;
      }
      clusteringAnalysis.byIndustry[industry]++;
    });
    
    console.log("🎯 Clustering Quality Analysis:", clusteringAnalysis);
    
    console.log('\n');
    
    // === 6. Test Reset Functionality (NEW) ===
    console.log('🔄 === STEP 6: Test Reset Functionality ===');
    console.log('This will reset companies with "Other/General" classification back to NULL');
    console.log('so they can be picked up for AI clustering again.');
    console.log('');
    console.log('// Reset companies for re-clustering');
    console.log('try {');
    console.log('  const resetResult = await window.api.invoke("company:resetClassification");');
    console.log('  console.log("✅ Reset completed:", resetResult);');
    console.log('  ');
    console.log('  if (resetResult.companiesReset > 0) {');
    console.log('    console.log(`🔄 ${resetResult.companiesReset} companies reset to NULL for re-clustering`);');
    console.log('    ');
    console.log('    // Now try clustering again');
    console.log('    console.log("🤖 Running AI clustering after reset...");');
    console.log('    const newClusterResult = await window.api.invoke("company:clusterSectors");');
    console.log('    console.log("✅ New clustering result:", newClusterResult);');
    console.log('    ');
    console.log('    // Check final results');
    console.log('    const finalStats = await window.api.invoke("company:getStats");');
    console.log('    console.log("📊 Final stats after reset+clustering:", finalStats);');
    console.log('  } else {');
    console.log('    console.log("ℹ️ No companies needed resetting");');
    console.log('  }');
    console.log('} catch (error) {');
    console.log('  console.error("❌ Reset functionality failed:", error);');
    console.log('}');
    console.log('');

    console.log('\n');
    
    // === 6. Recommendations (updated) ===
    console.log('💡 === STEP 7: Recommendations (UPDATED) ===');
    
    if (clusteringAnalysis.stillOther === clusteringAnalysis.total) {
      console.log("❌ ALL companies are still categorized as 'Other'. Possible solutions:");
      console.log("   1. 🔄 Use the reset functionality: window.api.invoke('company:resetClassification')");
      console.log("   2. 🤖 AI services (OpenAI/Claude) are not configured - check Settings");
      console.log("   3. 🧠 Local Transformers service is not working properly");
      console.log("   4. 📝 Company names/domains are too generic to classify");
      console.log("   5. ✅ The clustering query has been updated to include 'Other/General' companies");
    } else if (clusteringAnalysis.withIndustry > 0) {
      console.log(`✅ Some companies were successfully classified (${clusteringAnalysis.withIndustry}/${clusteringAnalysis.total})`);
      console.log("The clustering is working but may need tuning for better results.");
      console.log("💡 Try the reset functionality to re-cluster remaining 'Other' companies.");
    }
    
    if (allCompanies.some(c => c.domain && !c.domain.includes('.'))) {
      console.log("⚠️ Some companies have invalid domains - this affects clustering quality");
    }
    
    console.log('\n🎯 Quick Solutions:');
    console.log('1. Reset and re-cluster: window.api.invoke("company:resetClassification").then(() => window.api.invoke("company:clusterSectors"))');
    console.log('2. Configure AI services in Settings for better classification');
    console.log('3. The clustering query has been improved to process "Other/General" companies');
    
    console.log('\n=== DEBUG COMPLETE ===');
    
  } catch (error) {
    console.error('❌ Debug script failed:', error);
  }
}

// Auto-run the debug
debugCompanyClustering(); 