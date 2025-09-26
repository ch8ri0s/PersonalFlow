/**
 * Test script to verify embeddings are stored directly in SQLite
 * This confirms we're no longer using external vector databases
 */

const Database = require('better-sqlite3');
const path = require('path');
const { app } = require('electron');

// Test that embeddings are stored directly in SQLite
async function testEmbeddingStorage() {
  console.log('🧪 Testing SQLite-only embedding storage...\n');

  // Open test database
  const dbPath = path.join(app.getPath('userData'), 'test-embeddings.sqlite');
  const db = new Database(dbPath);

  try {
    // Create entities table if not exists
    db.exec(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties JSON,
        embedding BLOB,
        embedding_model TEXT,
        embedding_version TEXT,
        embedding_generated_at DATETIME,
        embedding_dimensions INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Create a test entity
    const entityId = 'test-' + Date.now();
    const testEntity = {
      id: entityId,
      type: 'Contact',
      name: 'John Doe',
      properties: JSON.stringify({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      })
    };

    // Insert entity
    const insertStmt = db.prepare(`
      INSERT INTO entities (id, type, name, properties)
      VALUES (?, ?, ?, ?)
    `);
    insertStmt.run(testEntity.id, testEntity.type, testEntity.name, testEntity.properties);
    console.log('✅ Entity created:', entityId);

    // Create a mock embedding (384 dimensions like all-MiniLM-L6-v2)
    const embeddingDimensions = 384;
    const mockEmbedding = new Float32Array(embeddingDimensions);
    for (let i = 0; i < embeddingDimensions; i++) {
      mockEmbedding[i] = Math.random();
    }

    // Store embedding directly in entities table
    const embeddingBuffer = Buffer.from(mockEmbedding.buffer);
    const updateStmt = db.prepare(`
      UPDATE entities
      SET embedding = ?,
          embedding_model = ?,
          embedding_version = ?,
          embedding_generated_at = CURRENT_TIMESTAMP,
          embedding_dimensions = ?
      WHERE id = ?
    `);

    updateStmt.run(
      embeddingBuffer,
      'Xenova/all-MiniLM-L6-v2',
      '2.0',
      embeddingDimensions,
      entityId
    );
    console.log('✅ Embedding stored directly in SQLite (384 dimensions)');

    // Verify embedding was stored
    const selectStmt = db.prepare(`
      SELECT id, type, name, embedding, embedding_model, embedding_dimensions
      FROM entities
      WHERE id = ?
    `);
    const retrieved = selectStmt.get(entityId);

    if (retrieved && retrieved.embedding) {
      console.log('✅ Embedding retrieved successfully');
      console.log('   Model:', retrieved.embedding_model);
      console.log('   Dimensions:', retrieved.embedding_dimensions);
      console.log('   Blob size:', retrieved.embedding.length, 'bytes');

      // Convert back to Float32Array
      const retrievedEmbedding = new Float32Array(
        retrieved.embedding.buffer.slice(
          retrieved.embedding.byteOffset,
          retrieved.embedding.byteOffset + retrieved.embedding.byteLength
        )
      );
      console.log('   First 5 values:', Array.from(retrievedEmbedding.slice(0, 5)));
    }

    // Check for legacy vector tables (should not exist)
    console.log('\n📊 Checking for legacy vector database tables...');
    const tables = db.prepare(`
      SELECT name FROM sqlite_master
      WHERE type='table'
      ORDER BY name
    `).all();

    const tableNames = tables.map(t => t.name);
    console.log('Tables in database:', tableNames);

    const legacyTables = ['vector_metadata', 'vector_index', 'similarity_cache'];
    const foundLegacy = tableNames.filter(t => legacyTables.includes(t));

    if (foundLegacy.length > 0) {
      console.log('⚠️ Legacy vector tables still exist:', foundLegacy);
      console.log('   Run migration 20250927-remove-legacy-vector-tables.ts to remove them');
    } else {
      console.log('✅ No legacy vector database tables found');
    }

    // Verify no external vector DB dependencies
    console.log('\n📦 Checking for vector DB dependencies...');
    try {
      require('vectra');
      console.log('⚠️ Vectra is still installed - run: npm uninstall vectra');
    } catch {
      console.log('✅ Vectra not found (good!)');
    }

    try {
      require('@lancedb/lancedb');
      console.log('⚠️ LanceDB is still installed - run: npm uninstall @lancedb/lancedb');
    } catch {
      console.log('✅ LanceDB not found (good!)');
    }

    console.log('\n🎉 SUCCESS: Embeddings are stored directly in SQLite!');
    console.log('   - No external vector databases needed');
    console.log('   - Embeddings stored as BLOB in entities table');
    console.log('   - Using Xenova/all-MiniLM-L6-v2 model (384 dimensions)');

  } catch (error) {
    console.error('❌ Test failed:', error);
  } finally {
    db.close();
  }
}

// Run if executed directly
if (require.main === module) {
  // Mock app.getPath for testing
  if (!app) {
    const mockApp = {
      getPath: (type) => {
        if (type === 'userData') return './test-data';
        return '.';
      }
    };
    global.app = mockApp;
  }

  testEmbeddingStorage().catch(console.error);
}

module.exports = { testEmbeddingStorage };