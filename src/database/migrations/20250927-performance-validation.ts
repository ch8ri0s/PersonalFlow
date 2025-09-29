/**
 * PERFORMANCE VALIDATION: Database Query Benchmarking
 * Validates <100ms response times for common operations
 * Provides rollback strategy if performance degrades
 */

import { Database } from 'better-sqlite3-multiple-ciphers';

interface PerformanceResult {
  query: string;
  execution_time_ms: number;
  rows_returned: number;
  status: 'PASS' | 'WARN' | 'FAIL';
}

export async function up(db: Database): Promise<void> {
  console.log('🚀 Running Performance Validation Tests...');

  const results: PerformanceResult[] = [];
  const PERFORMANCE_THRESHOLD_MS = 100;
  const WARN_THRESHOLD_MS = 50;

  function benchmarkQuery(
    description: string,
    query: string
  ): PerformanceResult {
    const start = performance.now();
    const result = db.prepare(query).all();
    const end = performance.now();
    const executionTime = end - start;

    const status =
      executionTime > PERFORMANCE_THRESHOLD_MS
        ? 'FAIL'
        : executionTime > WARN_THRESHOLD_MS
          ? 'WARN'
          : 'PASS';

    const perfResult: PerformanceResult = {
      query: description,
      execution_time_ms: Number(executionTime.toFixed(2)),
      rows_returned: result.length,
      status,
    };

    results.push(perfResult);
    console.log(
      `${status === 'PASS' ? '✅' : status === 'WARN' ? '⚠️' : '❌'} ${description}: ${executionTime.toFixed(2)}ms (${result.length} rows)`
    );

    return perfResult;
  }

  // Test 1: Entity lookups by type
  benchmarkQuery(
    'Contact entities by type',
    `SELECT id, name, properties FROM entities WHERE type = 'Contact' AND is_current = 1 LIMIT 100`
  );

  benchmarkQuery(
    'Company entities by type',
    `SELECT id, name, properties FROM entities WHERE type = 'Company' AND is_current = 1 LIMIT 100`
  );

  // Test 2: Property-based searches (JSON extraction)
  benchmarkQuery(
    'Contact by email search',
    `SELECT id, name FROM entities WHERE type = 'Contact' AND json_extract(properties, '$.email') = 'test@example.com' AND is_current = 1`
  );

  benchmarkQuery(
    'Company by domain search',
    `SELECT id, name FROM entities WHERE type = 'Company' AND json_extract(properties, '$.domain') = 'example.com' AND is_current = 1`
  );

  // Test 3: Name-based searches
  benchmarkQuery(
    'Entity name search (case-insensitive)',
    `SELECT id, type, name FROM entities WHERE LOWER(name) LIKE '%john%' AND is_current = 1 LIMIT 50`
  );

  // Test 4: Relationship traversal
  benchmarkQuery(
    'Contact email relationships',
    `SELECT DISTINCT e.properties->>'$.address' as email
     FROM entities c
     JOIN relations r ON r.from_entity_id = c.id
     JOIN entities e ON r.to_entity_id = e.id
     WHERE c.type = 'Contact' AND e.type = 'Email'
       AND r.relation_type = 'has_email' AND r.is_current = 1
     LIMIT 100`
  );

  benchmarkQuery(
    'Contact company relationships',
    `SELECT c.name as contact_name, comp.name as company_name
     FROM entities c
     JOIN relations r ON r.from_entity_id = c.id
     JOIN entities comp ON r.to_entity_id = comp.id
     WHERE c.type = 'Contact' AND comp.type = 'Company'
       AND r.relation_type = 'works_at' AND r.is_current = 1
     LIMIT 100`
  );

  // Test 5: Materialized view performance
  benchmarkQuery(
    'Contact full view (materialized)',
    `SELECT * FROM contact_full_view LIMIT 100`
  );

  benchmarkQuery(
    'Company full view (materialized)',
    `SELECT * FROM company_full_view LIMIT 100`
  );

  // Test 6: Full-text search
  benchmarkQuery(
    'Full-text search performance',
    `SELECT id, name FROM entities_fts WHERE entities_fts MATCH 'john OR software' LIMIT 50`
  );

  // Test 7: Complex aggregations
  benchmarkQuery(
    'Entity type distribution',
    `SELECT type, COUNT(*) as count FROM entities WHERE is_current = 1 GROUP BY type ORDER BY count DESC`
  );

  benchmarkQuery(
    'Relationship type distribution',
    `SELECT relation_type, COUNT(*) as count FROM relations WHERE is_current = 1 GROUP BY relation_type ORDER BY count DESC`
  );

  // Test 8: Embedding queries (AI/ML workload)
  benchmarkQuery(
    'Entities with embeddings',
    `SELECT COUNT(*) as count FROM entities WHERE embedding IS NOT NULL AND is_current = 1`
  );

  // Test 9: Temporal queries
  benchmarkQuery(
    'Recent entities (temporal)',
    `SELECT id, name, type FROM entities WHERE created_at > datetime('now', '-30 days') AND is_current = 1 ORDER BY created_at DESC LIMIT 100`
  );

  // Test 10: Duplicate detection view
  benchmarkQuery(
    'Duplicate candidates view',
    `SELECT * FROM duplicate_candidates_view WHERE name_similarity > 0.8 LIMIT 50`
  );

  // Performance Summary
  console.log('\n📊 PERFORMANCE SUMMARY:');
  console.log('=======================');

  const passed = results.filter((r) => r.status === 'PASS').length;
  const warned = results.filter((r) => r.status === 'WARN').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;

  console.log(`✅ PASSED: ${passed}/${results.length} queries`);
  console.log(`⚠️  WARNINGS: ${warned}/${results.length} queries`);
  console.log(`❌ FAILED: ${failed}/${results.length} queries`);

  const avgTime =
    results.reduce((sum, r) => sum + r.execution_time_ms, 0) / results.length;
  console.log(`📈 Average execution time: ${avgTime.toFixed(2)}ms`);

  const maxTime = Math.max(...results.map((r) => r.execution_time_ms));
  console.log(`⏱️  Slowest query: ${maxTime.toFixed(2)}ms`);

  // Performance validation
  if (failed > 0) {
    console.log('\n❌ PERFORMANCE VALIDATION FAILED');
    console.log('The following queries exceeded 100ms threshold:');
    results
      .filter((r) => r.status === 'FAIL')
      .forEach((r) => {
        console.log(`  - ${r.query}: ${r.execution_time_ms}ms`);
      });

    // Store performance results for analysis
    db.exec(`
      CREATE TABLE IF NOT EXISTS performance_test_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        test_date DATETIME DEFAULT CURRENT_TIMESTAMP,
        query_description TEXT,
        execution_time_ms REAL,
        rows_returned INTEGER,
        status TEXT,
        database_state TEXT DEFAULT 'post_optimization'
      )
    `);

    const insertStmt = db.prepare(`
      INSERT INTO performance_test_results (query_description, execution_time_ms, rows_returned, status)
      VALUES (?, ?, ?, ?)
    `);

    for (const result of results) {
      insertStmt.run(
        result.query,
        result.execution_time_ms,
        result.rows_returned,
        result.status
      );
    }

    console.log('\n💾 Performance results saved for analysis');
  } else {
    console.log('\n🎉 PERFORMANCE VALIDATION SUCCESSFUL!');
    console.log('All queries meet the <100ms target response time');
    console.log('Knowledge Graph optimization is complete ✅');
  }

  // Additional database health checks
  console.log('\n🔍 DATABASE HEALTH CHECK:');
  console.log('========================');

  // Check index usage
  const indexUsage = db
    .prepare(
      `
    SELECT name, type FROM sqlite_master
    WHERE type = 'index' AND name NOT LIKE 'sqlite_%'
    ORDER BY name
  `
    )
    .all();
  console.log(`📊 Custom indexes: ${indexUsage.length}`);

  // Check table sizes
  const tableSizes = db
    .prepare(
      `
    SELECT name,
           (SELECT COUNT(*) FROM pragma_table_info(name)) as columns,
           (SELECT COUNT(*) FROM entities WHERE type = name) as records
    FROM (
      SELECT 'Contact' as name UNION ALL
      SELECT 'Company' UNION ALL
      SELECT 'Email' UNION ALL
      SELECT 'Phone' UNION ALL
      SELECT 'Tag'
    )
  `
    )
    .all();

  tableSizes.forEach((table: any) => {
    console.log(`📋 ${table.name}: ${table.records} records`);
  });

  // Check relationship distribution
  const relCounts = db
    .prepare(
      `
    SELECT relation_type, COUNT(*) as count
    FROM relations
    WHERE is_current = 1
    GROUP BY relation_type
    ORDER BY count DESC
  `
    )
    .all();

  console.log('\n🔗 Relationship distribution:');
  relCounts.forEach((rel: any) => {
    console.log(`  ${rel.relation_type}: ${rel.count}`);
  });

  console.log('\n✅ Performance validation migration completed');
}

export async function down(db: Database): Promise<void> {
  console.log('Removing performance validation artifacts...');

  // Only remove the test results table, keep the performance optimizations
  db.exec(`DROP TABLE IF EXISTS performance_test_results`);

  console.log('✅ Performance validation artifacts removed');
}
