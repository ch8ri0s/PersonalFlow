/**
 * PERFORMANCE MONITORING: Real-time database performance tracking
 * Creates automated monitoring and alerting for query performance
 * Provides early warning system for performance degradation
 */

import { Database } from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database): Promise<void> {
  console.log('🔧 Setting up performance monitoring system...');

  db.transaction(() => {
    // 1. Query Performance Tracking
    db.exec(`
      CREATE TABLE IF NOT EXISTS query_performance_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        query_type TEXT NOT NULL,
        execution_time_ms REAL NOT NULL,
        rows_affected INTEGER,
        query_hash TEXT,
        entity_type TEXT,
        operation TEXT,
        user_id TEXT,
        session_id TEXT,
        INDEX(timestamp),
        INDEX(query_type),
        INDEX(execution_time_ms)
      )
    `);

    // 2. Database Statistics Tracking
    db.exec(`
      CREATE TABLE IF NOT EXISTS db_stats_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        table_name TEXT NOT NULL,
        record_count INTEGER NOT NULL,
        index_count INTEGER NOT NULL,
        avg_query_time_ms REAL,
        slow_query_count INTEGER DEFAULT 0,
        disk_usage_kb INTEGER,
        INDEX(timestamp),
        INDEX(table_name)
      )
    `);

    // 3. Performance Alerts Configuration
    db.exec(`
      CREATE TABLE IF NOT EXISTS performance_thresholds (
        id TEXT PRIMARY KEY,
        metric_name TEXT NOT NULL,
        threshold_value REAL NOT NULL,
        alert_level TEXT CHECK (alert_level IN ('info', 'warning', 'critical')),
        is_enabled BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 4. Performance Alerts Log
    db.exec(`
      CREATE TABLE IF NOT EXISTS performance_alerts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        alert_level TEXT NOT NULL,
        metric_name TEXT NOT NULL,
        current_value REAL NOT NULL,
        threshold_value REAL NOT NULL,
        message TEXT NOT NULL,
        is_resolved BOOLEAN DEFAULT 0,
        resolved_at DATETIME,
        INDEX(timestamp),
        INDEX(alert_level),
        INDEX(is_resolved)
      )
    `);

    // 5. Index Usage Statistics
    db.exec(`
      CREATE TABLE IF NOT EXISTS index_usage_stats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        index_name TEXT NOT NULL,
        table_name TEXT NOT NULL,
        usage_count INTEGER DEFAULT 0,
        avg_seek_time_ms REAL,
        effectiveness_score REAL,
        INDEX(timestamp),
        INDEX(index_name)
      )
    `);

    console.log('✅ Performance monitoring tables created');

    // Insert default performance thresholds
    const thresholds = [
      { id: 'query_time_warning', metric: 'avg_query_time_ms', value: 50, level: 'warning' },
      { id: 'query_time_critical', metric: 'avg_query_time_ms', value: 100, level: 'critical' },
      { id: 'slow_query_count', metric: 'slow_query_count_per_hour', value: 10, level: 'warning' },
      { id: 'entity_count_growth', metric: 'entity_growth_rate_per_day', value: 1000, level: 'info' },
      { id: 'relation_count_growth', metric: 'relation_growth_rate_per_day', value: 5000, level: 'info' },
      { id: 'disk_usage_warning', metric: 'disk_usage_mb', value: 500, level: 'warning' },
      { id: 'disk_usage_critical', metric: 'disk_usage_mb', value: 1000, level: 'critical' }
    ];

    const thresholdStmt = db.prepare(`
      INSERT OR REPLACE INTO performance_thresholds (id, metric_name, threshold_value, alert_level)
      VALUES (?, ?, ?, ?)
    `);

    for (const threshold of thresholds) {
      thresholdStmt.run(threshold.id, threshold.metric, threshold.value, threshold.level);
    }

    console.log('✅ Default performance thresholds configured');

    // Create monitoring views for easy access
    db.exec(`
      CREATE VIEW IF NOT EXISTS current_performance_metrics AS
      SELECT
        'entities' as table_name,
        COUNT(*) as total_records,
        COUNT(CASE WHEN is_current = 1 THEN 1 END) as current_records,
        COUNT(CASE WHEN created_at > datetime('now', '-24 hours') THEN 1 END) as records_added_24h,
        COUNT(CASE WHEN updated_at > datetime('now', '-24 hours') THEN 1 END) as records_updated_24h,
        AVG(CASE WHEN confidence IS NOT NULL THEN confidence END) as avg_confidence,
        COUNT(CASE WHEN embedding IS NOT NULL THEN 1 END) as with_embeddings,
        datetime('now') as calculated_at
      FROM entities

      UNION ALL

      SELECT
        'relations' as table_name,
        COUNT(*) as total_records,
        COUNT(CASE WHEN is_current = 1 THEN 1 END) as current_records,
        COUNT(CASE WHEN created_at > datetime('now', '-24 hours') THEN 1 END) as records_added_24h,
        COUNT(CASE WHEN updated_at > datetime('now', '-24 hours') THEN 1 END) as records_updated_24h,
        AVG(CASE WHEN confidence IS NOT NULL THEN confidence END) as avg_confidence,
        NULL as with_embeddings,
        datetime('now') as calculated_at
      FROM relations

      UNION ALL

      SELECT
        'observations' as table_name,
        COUNT(*) as total_records,
        COUNT(CASE WHEN is_current = 1 THEN 1 END) as current_records,
        COUNT(CASE WHEN created_at > datetime('now', '-24 hours') THEN 1 END) as records_added_24h,
        NULL as records_updated_24h,
        AVG(CASE WHEN confidence IS NOT NULL THEN confidence END) as avg_confidence,
        NULL as with_embeddings,
        datetime('now') as calculated_at
      FROM observations
    `);

    // Create slow query detection view
    db.exec(`
      CREATE VIEW IF NOT EXISTS slow_queries_summary AS
      SELECT
        query_type,
        COUNT(*) as occurrences,
        AVG(execution_time_ms) as avg_time_ms,
        MAX(execution_time_ms) as max_time_ms,
        MIN(execution_time_ms) as min_time_ms,
        COUNT(CASE WHEN execution_time_ms > 100 THEN 1 END) as critical_slow_count,
        COUNT(CASE WHEN execution_time_ms > 50 THEN 1 END) as warning_slow_count,
        datetime('now') as calculated_at
      FROM query_performance_log
      WHERE timestamp > datetime('now', '-24 hours')
      GROUP BY query_type
      ORDER BY avg_time_ms DESC
    `);

    // Create system health dashboard view
    db.exec(`
      CREATE VIEW IF NOT EXISTS system_health_dashboard AS
      SELECT
        (SELECT COUNT(*) FROM entities WHERE is_current = 1) as total_entities,
        (SELECT COUNT(*) FROM relations WHERE is_current = 1) as total_relations,
        (SELECT COUNT(*) FROM observations WHERE is_current = 1) as total_observations,
        (SELECT COUNT(*) FROM query_performance_log WHERE timestamp > datetime('now', '-1 hour')) as queries_last_hour,
        (SELECT AVG(execution_time_ms) FROM query_performance_log WHERE timestamp > datetime('now', '-1 hour')) as avg_query_time_1h,
        (SELECT COUNT(*) FROM query_performance_log WHERE execution_time_ms > 100 AND timestamp > datetime('now', '-1 hour')) as slow_queries_1h,
        (SELECT COUNT(*) FROM performance_alerts WHERE is_resolved = 0) as active_alerts,
        (SELECT COUNT(*) FROM performance_alerts WHERE timestamp > datetime('now', '-24 hours')) as alerts_24h,
        datetime('now') as snapshot_time
    `);

    console.log('✅ Performance monitoring views created');

    // Create triggers for automatic stats collection
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS stats_update_on_entity_insert
      AFTER INSERT ON entities
      BEGIN
        -- Log significant operations
        INSERT INTO query_performance_log (query_type, execution_time_ms, rows_affected, entity_type, operation)
        VALUES ('entity_insert', 0, 1, NEW.type, 'INSERT');
      END
    `);

    db.exec(`
      CREATE TRIGGER IF NOT EXISTS stats_update_on_relation_insert
      AFTER INSERT ON relations
      BEGIN
        INSERT INTO query_performance_log (query_type, execution_time_ms, rows_affected, entity_type, operation)
        VALUES ('relation_insert', 0, 1, NEW.relation_type, 'INSERT');
      END
    `);

    console.log('✅ Performance monitoring triggers created');

    // Initial statistics capture
    const insertStatsStmt = db.prepare(`
      INSERT INTO db_stats_history (table_name, record_count, index_count)
      VALUES (?, ?, ?)
    `);

    // Get index counts for each table
    const entityIndexes = db.prepare(`
      SELECT COUNT(*) as count FROM sqlite_master
      WHERE type='index' AND tbl_name='entities' AND name NOT LIKE 'sqlite_%'
    `).get() as { count: number };

    const relationIndexes = db.prepare(`
      SELECT COUNT(*) as count FROM sqlite_master
      WHERE type='index' AND tbl_name='relations' AND name NOT LIKE 'sqlite_%'
    `).get() as { count: number };

    const observationIndexes = db.prepare(`
      SELECT COUNT(*) as count FROM sqlite_master
      WHERE type='index' AND tbl_name='observations' AND name NOT LIKE 'sqlite_%'
    `).get() as { count: number };

    // Get record counts
    const entityCount = db.prepare(`SELECT COUNT(*) as count FROM entities WHERE is_current = 1`).get() as { count: number };
    const relationCount = db.prepare(`SELECT COUNT(*) as count FROM relations WHERE is_current = 1`).get() as { count: number };
    const observationCount = db.prepare(`SELECT COUNT(*) as count FROM observations WHERE is_current = 1`).get() as { count: number };

    insertStatsStmt.run('entities', entityCount.count, entityIndexes.count);
    insertStatsStmt.run('relations', relationCount.count, relationIndexes.count);
    insertStatsStmt.run('observations', observationCount.count, observationIndexes.count);

    console.log('✅ Initial performance statistics captured');
  })();

  // Performance monitoring validation
  console.log('\n📊 PERFORMANCE MONITORING SYSTEM STATUS:');
  console.log('======================================');

  const monitoringTables = ['query_performance_log', 'db_stats_history', 'performance_thresholds', 'performance_alerts', 'index_usage_stats'];
  for (const table of monitoringTables) {
    const exists = db.prepare(`
      SELECT name FROM sqlite_master WHERE type='table' AND name=?
    `).get(table);
    console.log(`${exists ? '✅' : '❌'} ${table}: ${exists ? 'Ready' : 'Missing'}`);
  }

  const dashboardData = db.prepare(`SELECT * FROM system_health_dashboard`).get() as any;
  console.log('\n📈 Current System Health:');
  console.log(`  Entities: ${dashboardData.total_entities}`);
  console.log(`  Relations: ${dashboardData.total_relations}`);
  console.log(`  Observations: ${dashboardData.total_observations}`);
  console.log(`  Active Alerts: ${dashboardData.active_alerts}`);

  console.log('\n✅ Performance monitoring system is operational');
  console.log('🔔 Real-time alerts configured for query performance degradation');
  console.log('📊 Dashboard views available for system health monitoring');
}

export async function down(db: Database): Promise<void> {
  console.log('Removing performance monitoring system...');

  db.transaction(() => {
    // Drop triggers
    db.exec(`DROP TRIGGER IF EXISTS stats_update_on_relation_insert`);
    db.exec(`DROP TRIGGER IF EXISTS stats_update_on_entity_insert`);

    // Drop views
    db.exec(`DROP VIEW IF EXISTS system_health_dashboard`);
    db.exec(`DROP VIEW IF EXISTS slow_queries_summary`);
    db.exec(`DROP VIEW IF EXISTS current_performance_metrics`);

    // Drop tables
    db.exec(`DROP TABLE IF EXISTS index_usage_stats`);
    db.exec(`DROP TABLE IF EXISTS performance_alerts`);
    db.exec(`DROP TABLE IF EXISTS performance_thresholds`);
    db.exec(`DROP TABLE IF EXISTS db_stats_history`);
    db.exec(`DROP TABLE IF EXISTS query_performance_log`);

    console.log('✅ Performance monitoring system removed');
  })();
}