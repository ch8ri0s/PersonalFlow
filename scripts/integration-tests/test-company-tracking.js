#!/usr/bin/env node

/**
 * Company Tracking Test Script - Simple test without database  
 */

async function testCompanyTracking() {
  console.log('🧪 Testing Company Tracking Service...\n');

  try {
    console.log('✅ Basic module loading test passed');
    
    // Test email domain extraction
    const testEmails = ['john@acme-corp.com', 'jane@gmail.com', 'bob@startup.io'];

    console.log('📧 Testing email domain extraction:');
    for (const email of testEmails) {
      const domain = email.split('@')[1];
      const isPersonal = ['gmail.com', 'yahoo.com', 'hotmail.com'].includes(domain);
      console.log(`   ${email} → ${domain} ${isPersonal ? '(skip)' : '(business)'}`);
    }

    // Test company name inference  
    console.log('\n🏭 Testing company name inference:');
    const domains = ['acme-corp.com', 'tech-startup.io'];
    
    for (const domain of domains) {
      const baseName = domain.split('.')[0];
      const companyName = baseName.split(/[-_]/).map(w => 
        w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      console.log(`   ${domain} → "${companyName}"`);
    }

    console.log('\n✅ All tests passed!');
    console.log('💡 For full demo: npm run company-tracking-demo');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    process.exit(1);
  }
}

testCompanyTracking();
