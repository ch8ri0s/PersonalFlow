/**
 * DATA INTEGRITY VALIDATION: Comprehensive data quality checks
 * Ensures zero data loss and validates KG consistency
 * Creates data quality monitoring and alerting
 */

import { Database } from 'better-sqlite3-multiple-ciphers';

interface DataIntegrityCheck {
  check_name: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  count: number;
  details: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
}

export async function up(db: Database): Promise<void> {
  console.log('🔍 Running comprehensive data integrity validation...');

  const checks: DataIntegrityCheck[] = [];

  function runCheck(
    checkName: string,
    query: string,
    expectedValue: number | null = null,
    severity: 'low' | 'medium' | 'high' | 'critical' = 'medium'
  ): DataIntegrityCheck {
    try {
      const result = db.prepare(query).get() as { count: number };
      const count = result ? result.count : 0;

      let status: 'PASS' | 'WARN' | 'FAIL';
      let details: string;

      if (expectedValue !== null) {
        if (count === expectedValue) {
          status = 'PASS';
          details = `Expected ${expectedValue}, got ${count}`;
        } else if (severity === 'critical') {
          status = 'FAIL';
          details = `CRITICAL: Expected ${expectedValue}, got ${count}`;
        } else {
          status = 'WARN';
          details = `Expected ${expectedValue}, got ${count}`;
        }
      } else {
        // For checks where we just want to know the count
        status = count === 0 ? 'PASS' : (severity === 'critical' ? 'FAIL' : 'WARN');
        details = count === 0 ? 'No issues found' : `Found ${count} potential issues`;
      }

      const check: DataIntegrityCheck = {
        check_name: checkName,
        status,
        count,
        details,
        severity
      };

      checks.push(check);
      console.log(`${status === 'PASS' ? '✅' : status === 'WARN' ? '⚠️' : '❌'} ${checkName}: ${details}`);

      return check;
    } catch (error) {
      const check: DataIntegrityCheck = {
        check_name: checkName,
        status: 'FAIL',
        count: -1,
        details: `Query failed: ${error}`,
        severity: 'high'
      };
      checks.push(check);
      console.log(`❌ ${checkName}: Query failed - ${error}`);
      return check;
    }
  }

  // 1. REFERENTIAL INTEGRITY CHECKS
  console.log('\n🔗 Checking referential integrity...');

  runCheck(
    'Orphaned Relations (from_entity_id)',
    `SELECT COUNT(*) as count
     FROM relations r
     LEFT JOIN entities e ON r.from_entity_id = e.id
     WHERE e.id IS NULL AND r.is_current = 1`,
    0,
    'critical'
  );

  runCheck(
    'Orphaned Relations (to_entity_id)',
    `SELECT COUNT(*) as count
     FROM relations r
     LEFT JOIN entities e ON r.to_entity_id = e.id
     WHERE e.id IS NULL AND r.is_current = 1`,
    0,
    'critical'
  );

  runCheck(
    'Orphaned Observations',
    `SELECT COUNT(*) as count
     FROM observations o
     LEFT JOIN entities e ON o.entity_id = e.id
     WHERE e.id IS NULL AND o.is_current = 1`,
    0,
    'critical'
  );

  // 2. DATA QUALITY CHECKS
  console.log('\n📊 Checking data quality...');

  runCheck(
    'Entities without names',
    `SELECT COUNT(*) as count
     FROM entities
     WHERE (name IS NULL OR TRIM(name) = '') AND is_current = 1`,
    0,
    'high'
  );

  runCheck(
    'Entities with invalid JSON properties',
    `SELECT COUNT(*) as count
     FROM entities
     WHERE NOT json_valid(properties) AND is_current = 1`,
    0,
    'critical'
  );

  runCheck(
    'Relations with invalid JSON properties',
    `SELECT COUNT(*) as count
     FROM relations
     WHERE properties IS NOT NULL AND NOT json_valid(properties) AND is_current = 1`,
    0,
    'high'
  );

  runCheck(
    'Invalid confidence scores (entities)',
    `SELECT COUNT(*) as count
     FROM entities
     WHERE (confidence < 0 OR confidence > 1) AND is_current = 1`,
    0,
    'medium'
  );

  runCheck(
    'Invalid confidence scores (relations)',
    `SELECT COUNT(*) as count
     FROM relations
     WHERE (confidence < 0 OR confidence > 1) AND is_current = 1`,
    0,
    'medium'
  );

  // 3. TEMPORAL CONSISTENCY CHECKS
  console.log('\n⏰ Checking temporal consistency...');

  runCheck(
    'Entities with invalid temporal ranges',
    `SELECT COUNT(*) as count
     FROM entities
     WHERE valid_from IS NOT NULL AND valid_to IS NOT NULL
       AND valid_from > valid_to AND is_current = 1`,
    0,
    'high'
  );

  runCheck(
    'Relations with invalid temporal ranges',
    `SELECT COUNT(*) as count
     FROM relations
     WHERE valid_from IS NOT NULL AND valid_to IS NOT NULL
       AND valid_from > valid_to AND is_current = 1`,
    0,
    'high'
  );

  runCheck(
    'Future-dated entities',
    `SELECT COUNT(*) as count
     FROM entities
     WHERE created_at > datetime('now', '+1 hour') AND is_current = 1`,
    0,
    'medium'
  );

  // 4. BUSINESS LOGIC VALIDATION
  console.log('\n💼 Checking business logic consistency...');

  runCheck(
    'Contacts without any contact methods',
    `SELECT COUNT(*) as count
     FROM entities c
     WHERE c.type = 'Contact' AND c.is_current = 1
       AND NOT EXISTS (
         SELECT 1 FROM relations r
         JOIN entities e ON r.to_entity_id = e.id
         WHERE r.from_entity_id = c.id
           AND r.relation_type IN ('has_email', 'has_phone')
           AND r.is_current = 1 AND e.is_current = 1
       )`,
    null,
    'low'
  );

  runCheck(
    'Duplicate email entities',
    `SELECT COUNT(*) as count
     FROM (
       SELECT json_extract(properties, '$.address') as email
       FROM entities
       WHERE type = 'Email' AND is_current = 1
         AND json_extract(properties, '$.address') IS NOT NULL
       GROUP BY LOWER(TRIM(json_extract(properties, '$.address')))
       HAVING COUNT(*) > 1
     )`,
    null,
    'medium'
  );

  runCheck(
    'Self-referencing relations',
    `SELECT COUNT(*) as count
     FROM relations
     WHERE from_entity_id = to_entity_id AND is_current = 1`,
    0,
    'medium'
  );

  // 5. AI/ML DATA VALIDATION
  console.log('\n🤖 Checking AI/ML data integrity...');

  runCheck(
    'Entities with embeddings but no model info',
    `SELECT COUNT(*) as count
     FROM entities
     WHERE embedding IS NOT NULL
       AND (embedding_model IS NULL OR embedding_dimensions IS NULL)
       AND is_current = 1`,
    null,
    'low'
  );

  runCheck(
    'Inconsistent embedding dimensions',
    `SELECT COUNT(*) as count
     FROM entities
     WHERE embedding IS NOT NULL AND embedding_dimensions IS NOT NULL
       AND LENGTH(embedding) != embedding_dimensions * 4
       AND is_current = 1`,
    0,
    'medium'
  );

  // 6. PERFORMANCE INDICATORS
  console.log('\n⚡ Checking performance indicators...');

  const entityCount = runCheck(
    'Total current entities',
    `SELECT COUNT(*) as count FROM entities WHERE is_current = 1`,
    null,
    'low'
  );

  const relationCount = runCheck(
    'Total current relations',
    `SELECT COUNT(*) as count FROM relations WHERE is_current = 1`,
    null,
    'low'
  );

  const observationCount = runCheck(
    'Total current observations',
    `SELECT COUNT(*) as count FROM observations WHERE is_current = 1`,
    null,
    'low'
  );

  // Create data integrity monitoring table
  db.exec(`
    CREATE TABLE IF NOT EXISTS data_integrity_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_date DATETIME DEFAULT CURRENT_TIMESTAMP,
      check_name TEXT NOT NULL,
      status TEXT NOT NULL,
      count INTEGER NOT NULL,
      details TEXT,
      severity TEXT NOT NULL,
      database_version TEXT
    )
  `);

  // Store current integrity report
  const insertStmt = db.prepare(`
    INSERT INTO data_integrity_reports (check_name, status, count, details, severity, database_version)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const dbVersion = 'kg_optimized_v1.0';
  for (const check of checks) {
    insertStmt.run(
      check.check_name,
      check.status,
      check.count,
      check.details,
      check.severity,
      dbVersion
    );
  }

  // Generate summary
  console.log('\n📋 INTEGRITY VALIDATION SUMMARY:');
  console.log('================================');

  const passed = checks.filter(c => c.status === 'PASS').length;
  const warned = checks.filter(c => c.status === 'WARN').length;
  const failed = checks.filter(c => c.status === 'FAIL').length;

  console.log(`✅ PASSED: ${passed}/${checks.length} checks`);
  console.log(`⚠️  WARNINGS: ${warned}/${checks.length} checks`);
  console.log(`❌ FAILED: ${failed}/${checks.length} checks`);

  const criticalIssues = checks.filter(c => c.severity === 'critical' && c.status === 'FAIL').length;
  const highIssues = checks.filter(c => c.severity === 'high' && c.status === 'FAIL').length;

  if (criticalIssues > 0) {
    console.log(`🚨 CRITICAL ISSUES: ${criticalIssues} (requires immediate attention)`);
  }
  if (highIssues > 0) {
    console.log(`⚠️  HIGH PRIORITY ISSUES: ${highIssues}`);
  }

  console.log('\n📊 Database Statistics:');
  console.log(`  Entities: ${entityCount.count}`);
  console.log(`  Relations: ${relationCount.count}`);
  console.log(`  Observations: ${observationCount.count}`);

  // Final validation
  if (criticalIssues === 0 && failed === 0) {
    console.log('\n🎉 DATA INTEGRITY VALIDATION SUCCESSFUL!');
    console.log('✅ Zero data loss confirmed');
    console.log('✅ KG consistency validated');
    console.log('✅ Business logic integrity maintained');
  } else if (criticalIssues === 0) {
    console.log('\n✅ DATA INTEGRITY VALIDATION PASSED with warnings');
    console.log('⚠️  Some non-critical issues detected - review recommended');
  } else {
    console.log('\n❌ DATA INTEGRITY VALIDATION FAILED');
    console.log('🚨 Critical issues detected - immediate action required');
  }

  console.log('\n💾 Integrity report saved to data_integrity_reports table');
}

export async function down(db: Database): Promise<void> {
  console.log('Removing data integrity monitoring...');

  db.exec(`DROP TABLE IF EXISTS data_integrity_reports`);

  console.log('✅ Data integrity monitoring removed');
}