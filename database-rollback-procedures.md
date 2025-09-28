# Database Rollback Procedures and Safety Measures

## 🚨 Emergency Rollback Guide

### Pre-Rollback Checklist
1. **Backup Current State**
   ```bash
   # Create full database backup
   cp personalflow.db personalflow_backup_$(date +%Y%m%d_%H%M%S).db

   # Export current schema
   sqlite3 personalflow.db ".schema" > schema_backup_$(date +%Y%m%d_%H%M%S).sql
   ```

2. **Document Current Issues**
   - Query performance metrics
   - Error logs
   - Data integrity issues
   - User impact assessment

### Rollback Scenarios

#### Scenario 1: Performance Degradation
**Symptoms:** Queries taking >100ms, UI freezing, slow response times

**Solution:**
```bash
# 1. Remove advanced indexes if causing issues
npm run migration:down 20250927-advanced-indexing

# 2. If still slow, remove materialized views
npm run migration:down 20250927-materialized-views-performance

# 3. Keep basic KG structure but optimize
npm run migration:down 20250924120000-kg-performance-indexes
npm run migration:up 20250924120000-kg-performance-indexes
```

#### Scenario 2: Data Integrity Issues
**Symptoms:** Orphaned relations, invalid JSON, referential integrity violations

**Solution:**
```bash
# 1. Run integrity validation
npm run migration:up 20250927-data-integrity-validation

# 2. If critical issues found, restore from known good backup
sqlite3 personalflow.db ".restore personalflow_backup_YYYYMMDD_HHMMSS.db"

# 3. Re-run migrations from last known good state
npm run migration:pending
```

#### Scenario 3: Complete System Failure
**Symptoms:** Database corruption, application won't start, migration failures

**Solution:**
```bash
# 1. Stop all processes
pkill -f personalflow

# 2. Restore from backup
mv personalflow.db personalflow_corrupted_$(date +%Y%m%d_%H%M%S).db
cp personalflow_backup_YYYYMMDD_HHMMSS.db personalflow.db

# 3. Verify integrity
sqlite3 personalflow.db "PRAGMA integrity_check;"

# 4. Restart with basic KG schema only
npm run migration:down-to 20250924100434-knowledge-graph-schema
```

### Safe Migration Strategy

#### Phase 1: Preparation
```bash
# 1. Create baseline backup
./scripts/create-backup.sh baseline

# 2. Run integrity check
npm run migration:up 20250927-data-integrity-validation

# 3. Record current performance
npm run migration:up 20250927-performance-validation
```

#### Phase 2: Incremental Optimization
```bash
# Apply optimizations one by one with validation

# Step 1: Materialized views
npm run migration:up 20250927-materialized-views-performance
npm run test:performance  # Custom performance test

# Step 2: Advanced indexing (if views pass)
npm run migration:up 20250927-advanced-indexing
npm run test:performance

# Step 3: Monitoring (always safe)
npm run migration:up 20250927-performance-monitoring
```

#### Phase 3: Validation and Monitoring
```bash
# Full system validation
npm run migration:up 20250927-data-integrity-validation
npm run migration:up 20250927-performance-validation

# Monitor for 24 hours before considering stable
npm run performance:monitor --duration=24h
```

### Recovery Commands

#### Database Repair
```sql
-- SQLite integrity check and repair
PRAGMA integrity_check;
PRAGMA quick_check;

-- Rebuild indexes if corrupted
REINDEX;

-- Rebuild FTS if corrupted
DROP TABLE IF EXISTS entities_fts;
-- Re-run FTS creation from migration
```

#### Performance Recovery
```sql
-- Emergency performance recovery
DROP INDEX IF EXISTS idx_entities_contact_summary;
DROP INDEX IF EXISTS idx_entities_company_summary;
DROP INDEX IF EXISTS idx_entities_duplicate_name;

-- Keep only essential indexes
ANALYZE entities;
ANALYZE relations;
ANALYZE observations;
```

#### Data Recovery
```sql
-- Recover from soft deletes if needed
UPDATE entities SET is_current = 1
WHERE valid_to IS NULL AND is_current = 0;

UPDATE relations SET is_current = 1
WHERE valid_to IS NULL AND is_current = 0;

-- Fix orphaned relations
DELETE FROM relations
WHERE from_entity_id NOT IN (SELECT id FROM entities WHERE is_current = 1)
   OR to_entity_id NOT IN (SELECT id FROM entities WHERE is_current = 1);
```

### Monitoring and Alerts

#### Performance Monitoring
```bash
# Real-time performance monitoring
watch -n 5 'sqlite3 personalflow.db "SELECT * FROM system_health_dashboard;"'

# Query performance tracking
sqlite3 personalflow.db "SELECT * FROM slow_queries_summary WHERE avg_time_ms > 50;"

# Alert on slow queries
sqlite3 personalflow.db "SELECT COUNT(*) FROM query_performance_log WHERE execution_time_ms > 100 AND timestamp > datetime('now', '-1 hour');"
```

#### Data Integrity Monitoring
```bash
# Daily integrity check
sqlite3 personalflow.db "SELECT * FROM data_integrity_reports WHERE report_date > datetime('now', '-1 day') AND status = 'FAIL';"

# Check for orphaned data
sqlite3 personalflow.db "SELECT 'Orphaned Relations' as issue, COUNT(*) as count FROM relations r LEFT JOIN entities e1 ON r.from_entity_id = e1.id LEFT JOIN entities e2 ON r.to_entity_id = e2.id WHERE e1.id IS NULL OR e2.id IS NULL;"
```

### Testing Procedures

#### Pre-Migration Testing
```bash
# 1. Backup current state
./scripts/create-backup.sh pre_optimization

# 2. Run performance baseline
npm run test:performance:baseline

# 3. Run integrity check
npm run test:integrity:baseline

# 4. Export test data
npm run test:export-sample-data
```

#### Post-Migration Testing
```bash
# 1. Performance validation
npm run test:performance:compare  # Compare to baseline

# 2. Functionality testing
npm run test:integration          # All integration tests
npm run test:services            # Service layer tests

# 3. Data integrity validation
npm run test:integrity:validate

# 4. UI responsiveness testing
npm run test:ui:performance
```

### Emergency Contacts and Escalation

#### Level 1: Performance Issues
- Monitor query_performance_log
- Check system_health_dashboard
- Apply index optimizations

#### Level 2: Data Integrity Issues
- Run data_integrity_validation
- Check for orphaned records
- Consider partial rollback

#### Level 3: System Failure
- Full database restore
- Contact development team
- Escalate to system administrator

### Best Practices

1. **Always Backup Before Changes**
2. **Test in Development First**
3. **Apply Changes Incrementally**
4. **Monitor Performance Continuously**
5. **Document All Changes**
6. **Keep Rollback Procedures Updated**
7. **Practice Disaster Recovery**

### Automated Recovery Scripts

Create these scripts for common scenarios:

```bash
# scripts/emergency-rollback.sh
# scripts/performance-recovery.sh
# scripts/data-integrity-fix.sh
# scripts/create-backup.sh
# scripts/restore-from-backup.sh
```

This ensures rapid recovery in emergency situations while maintaining data integrity and system availability.