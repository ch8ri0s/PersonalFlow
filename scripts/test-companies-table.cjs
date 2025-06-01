#!/usr/bin/env node

const { app, BrowserWindow } = require('electron');
const path = require('path');

async function testCompaniesTable() {
  console.log('🧪 Testing Companies Table Functionality...\n');

  try {
    const { default: DatabaseService } = await import('../src/services/DatabaseService.ts');
    const { CompanyTrackingService } = await import('../src/services/CompanyTrackingService.ts');
    
    const db = await DatabaseService.getInstance();
    const companyService = new CompanyTrackingService(db);
    
    console.log('✅ Services initialized');

    // Test getting companies stats
    console.log('📊 Testing company stats...');
    const totalCompanies = await db.dbGet('SELECT COUNT(*) as count FROM companies');
    const totalEmployments = await db.dbGet('SELECT COUNT(*) as count FROM people_companies');
    
    console.log(`   📈 Total Companies: ${totalCompanies?.count || 0}`);
    console.log(`   👥 Total Employment Records: ${totalEmployments?.count || 0}`);

    // Test getting all companies with contact counts
    console.log('\n🏢 Testing getAllCompanies query...');
    const companies = await db.dbAll(`
      SELECT 
        c.id,
        c.name,
        c.domain,
        c.industry,
        c.sector,
        c.website,
        c.location,
        c.created_at,
        c.updated_at,
        COUNT(pc.person_id) as contact_count
      FROM companies c
      LEFT JOIN people_companies pc ON c.id = pc.company_id
      GROUP BY c.id, c.name, c.domain, c.industry, c.sector, c.website, c.location, c.created_at, c.updated_at
      ORDER BY contact_count DESC, c.name ASC
      LIMIT 10
    `);
    
    console.log(`   📋 Found ${companies.length} companies (showing first 10):`);
    companies.forEach((company, index) => {
      console.log(`   ${index + 1}. ${company.name} (${company.contact_count} contacts)`);
      if (company.industry) console.log(`      Industry: ${company.industry}`);
      if (company.sector) console.log(`      Sector: ${company.sector}`);
      if (company.website) console.log(`      Website: ${company.website}`);
    });

    console.log('\n✅ Companies table functionality test completed successfully!');
    console.log('\n💡 Next steps:');
    console.log('   1. Run the app with: npm run dev');
    console.log('   2. Navigate to Organizations section');
    console.log('   3. Click on the "Total Companies" card');
    console.log('   4. Verify the table displays correctly');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error('   Stack:', error.stack);
  }

  setTimeout(() => app.quit(), 1000);
}

app.whenReady().then(testCompaniesTable); 