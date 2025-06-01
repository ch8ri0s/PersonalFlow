const { app } = require('electron');
const path = require('path');
const fs = require('fs');

/**
 * Company Tracking Demo - Setup verification
 */

async function runDemo() {
  console.log('🏢 COMPANY TRACKING AI AGENT DEMO\n');
  
  try {
    console.log('✅ Checking company tracking setup...');
    
    // Check if the service files exist
    const serviceFiles = [
      '../src/services/CompanyTrackingService.ts',
      '../agent_configs/company_tracking.yaml',
      '../agent_configs/sector_clustering.yaml',
      '../src/database/migrations/20241227000000-enhance-company-tracking.ts'
    ];
    
    console.log('📁 Service files:');
    let allFilesExist = true;
    for (const file of serviceFiles) {
      const fullPath = path.join(__dirname, file);
      if (fs.existsSync(fullPath)) {
        console.log(`   ✅ ${file}`);
      } else {
        console.log(`   ❌ ${file} - NOT FOUND`);
        allFilesExist = false;
      }
    }

    if (allFilesExist) {
      console.log('\n🔧 Company Tracking Service is ready!');
      console.log('💡 To use the full functionality:');
      console.log('   1. Run: npm run migration:up');
      console.log('   2. Start the app: npm run dev');
      console.log('   3. Use the Company Tracking interface in the UI');
    } else {
      console.log('\n❌ Some files are missing. Please check the setup.');
    }
    
    console.log('\n✅ Demo completed!');
    
  } catch (error) {
    console.error('❌ Demo failed:', error);
  }
  
  setTimeout(() => app.quit(), 1000);
}

app.whenReady().then(runDemo);
app.on('window-all-closed', () => app.quit());
