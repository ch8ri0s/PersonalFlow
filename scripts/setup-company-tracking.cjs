#!/usr/bin/env node

const { app } = require('electron');

async function setupDatabase() {
  console.log('🔧 Setting up Company Tracking Database...\n');

  try {
    const { default: DatabaseService } = await import('../src/services/DatabaseService.ts');
    const db = await DatabaseService.getInstance();
    console.log('✅ Database connected');

    // Add columns to companies table
    console.log('📊 Setting up companies table...');
    try {
      await db.dbRun(`ALTER TABLE companies ADD COLUMN domain TEXT;`);
      await db.dbRun(`ALTER TABLE companies ADD COLUMN sector TEXT;`);
      await db.dbRun(`ALTER TABLE companies ADD COLUMN confidence_score REAL;`);
      console.log('   ✅ Added new columns');
    } catch (error) {
      console.log('   ℹ️  Columns might already exist');
    }

    // Create indexes
    console.log('🔍 Creating indexes...');
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_companies_domain ON companies(domain);`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_companies_sector ON companies(sector);`);
    await db.dbRun(`CREATE INDEX IF NOT EXISTS idx_companies_industry ON companies(industry);`);
    console.log('   ✅ Created performance indexes');

    // Add columns to people_companies table
    console.log('👥 Setting up people_companies table...');
    try {
      await db.dbRun(`ALTER TABLE people_companies ADD COLUMN confidence_score REAL;`);
      await db.dbRun(`ALTER TABLE people_companies ADD COLUMN detection_method TEXT DEFAULT 'manual';`);
      console.log('   ✅ Added tracking columns');
    } catch (error) {
      console.log('   ℹ️  Tracking columns might already exist');
    }

    console.log('\n🎉 Database setup completed!');
    console.log('💡 You can now run the company tracking features');
    
  } catch (error) {
    console.error('❌ Setup failed:', error.message);
  }

  setTimeout(() => app.quit(), 1000);
}

app.whenReady().then(setupDatabase);
app.on('window-all-closed', () => app.quit());
