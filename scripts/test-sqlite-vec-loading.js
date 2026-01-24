/**
 * Test script to verify sqlite-vec extension loading
 * Run with: node scripts/test-sqlite-vec-loading.js
 */

const { MainDatabaseService } = require('../dist-electron/main/db/MainDatabaseService');
const path = require('path');
const os = require('os');
const fs = require('fs');

async function testVectorSearch() {
  console.log('Testing sqlite-vec extension loading...\n');

  // Use a temporary database for testing
  const testDbPath = path.join(os.tmpdir(), 'test-sqlite-vec.db');

  // Clean up if exists
  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }

  const db = new MainDatabaseService(testDbPath);

  try {
    // Initialize database (this loads sqlite-vec)
    await db.initialize();

    console.log('✓ Database initialized');
    console.log('✓ Vector search enabled:', db.isVectorSearchEnabled());

    // Test vec_version() function
    if (db.isVectorSearchEnabled()) {
      const result = await db.query('SELECT vec_version() as version');
      console.log('✓ sqlite-vec version:', result[0].version);

      // Test vector distance calculation
      const embedding1 = Buffer.from(new Float32Array([1, 0, 0, 0]).buffer);
      const embedding2 = Buffer.from(new Float32Array([0.9, 0.1, 0, 0]).buffer);

      const distanceResult = await db.query(
        'SELECT vec_distance_l2(?, ?) as distance',
        [embedding1, embedding2]
      );

      console.log('✓ Vector distance test:', distanceResult[0].distance);
      console.log('\n✅ All tests passed! sqlite-vec is working correctly.');
    } else {
      console.log('\n❌ Vector search is not enabled');
      process.exit(1);
    }

    // Cleanup
    await db.close();
    fs.unlinkSync(testDbPath);

  } catch (error) {
    console.error('\n❌ Test failed:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

testVectorSearch();
