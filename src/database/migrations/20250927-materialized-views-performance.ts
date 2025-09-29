/**
 * PERFORMANCE OPTIMIZATION: Materialized Views for Knowledge Graph
 * Creates high-performance views for common UI patterns
 * Target: <100ms query response times
 */

import { Database } from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database): Promise<void> {
  console.log('Creating materialized views for KG performance optimization...');

  db.transaction(() => {
    // 1. CONTACT_FULL_VIEW - Complete contact information with methods and companies
    db.exec(`
      CREATE VIEW IF NOT EXISTS contact_full_view AS
      SELECT
        c.id,
        c.name,
        c.properties,
        c.confidence,
        c.created_at,
        c.updated_at,

        -- Primary email (most confident)
        (
          SELECT e.properties->>'$.address'
          FROM entities e
          JOIN relations r ON r.to_entity_id = e.id
          WHERE r.from_entity_id = c.id
            AND r.relation_type = 'has_email'
            AND e.type = 'Email'
            AND r.is_current = 1
            AND e.is_current = 1
          ORDER BY r.confidence DESC
          LIMIT 1
        ) as primary_email,

        -- Primary phone (most confident)
        (
          SELECT p.properties->>'$.number'
          FROM entities p
          JOIN relations r ON r.to_entity_id = p.id
          WHERE r.from_entity_id = c.id
            AND r.relation_type = 'has_phone'
            AND p.type = 'Phone'
            AND r.is_current = 1
            AND p.is_current = 1
          ORDER BY r.confidence DESC
          LIMIT 1
        ) as primary_phone,

        -- Current company
        (
          SELECT comp.name
          FROM entities comp
          JOIN relations r ON r.to_entity_id = comp.id
          WHERE r.from_entity_id = c.id
            AND r.relation_type = 'works_at'
            AND comp.type = 'Company'
            AND r.is_current = 1
            AND comp.is_current = 1
            AND (r.properties->>'$.is_current' = 'true' OR r.properties->>'$.is_current' IS NULL)
          ORDER BY r.created_at DESC
          LIMIT 1
        ) as current_company,

        -- Current position
        (
          SELECT r.properties->>'$.position'
          FROM entities comp
          JOIN relations r ON r.to_entity_id = comp.id
          WHERE r.from_entity_id = c.id
            AND r.relation_type = 'works_at'
            AND comp.type = 'Company'
            AND r.is_current = 1
            AND comp.is_current = 1
            AND (r.properties->>'$.is_current' = 'true' OR r.properties->>'$.is_current' IS NULL)
          ORDER BY r.created_at DESC
          LIMIT 1
        ) as current_position,

        -- Tags (comma-separated)
        (
          SELECT GROUP_CONCAT(t.name, ', ')
          FROM entities t
          JOIN relations r ON r.to_entity_id = t.id
          WHERE r.from_entity_id = c.id
            AND r.relation_type = 'tagged_with'
            AND t.type = 'Tag'
            AND r.is_current = 1
            AND t.is_current = 1
          ORDER BY t.name
        ) as tags,

        -- Email count
        (
          SELECT COUNT(*)
          FROM entities e
          JOIN relations r ON r.to_entity_id = e.id
          WHERE r.from_entity_id = c.id
            AND r.relation_type = 'has_email'
            AND e.type = 'Email'
            AND r.is_current = 1
            AND e.is_current = 1
        ) as email_count,

        -- Phone count
        (
          SELECT COUNT(*)
          FROM entities p
          JOIN relations r ON r.to_entity_id = p.id
          WHERE r.from_entity_id = c.id
            AND r.relation_type = 'has_phone'
            AND p.type = 'Phone'
            AND r.is_current = 1
            AND p.is_current = 1
        ) as phone_count,

        -- Recent activity date
        (
          SELECT MAX(obs.observed_at)
          FROM observations obs
          WHERE obs.entity_id = c.id
            AND obs.is_current = 1
        ) as last_activity_date,

        -- AI confidence score (for deduplication)
        c.confidence as ai_confidence

      FROM entities c
      WHERE c.type = 'Contact'
        AND c.is_current = 1
    `);

    // 2. COMPANY_LIST_CACHE - Cached table for company data (replaces expensive view)
    db.exec(`
      CREATE TABLE IF NOT EXISTS company_list_cache (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        domain TEXT,
        industry TEXT,
        location TEXT,
        size TEXT,
        founded_year INTEGER,
        linkedin_url TEXT,
        website_url TEXT,

        -- Aggregated data
        contact_count INTEGER DEFAULT 0,
        employee_contact_count INTEGER DEFAULT 0,
        meeting_count INTEGER DEFAULT 0,
        last_interaction_date DATETIME,

        -- Metadata
        confidence REAL DEFAULT 1.0,
        created_at DATETIME NOT NULL,
        cached_at DATETIME DEFAULT CURRENT_TIMESTAMP,

        FOREIGN KEY (id) REFERENCES entities(id) ON DELETE CASCADE
      )
    `);

    // Indexes for company cache
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_company_cache_name ON company_list_cache(name)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_company_cache_domain ON company_list_cache(domain)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_company_cache_industry ON company_list_cache(industry)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_company_cache_size ON company_list_cache(size)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_company_cache_employee_count ON company_list_cache(employee_contact_count DESC)`
    );

    // Triggers to maintain company cache
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS refresh_company_cache_on_entity
      AFTER UPDATE ON entities
      WHEN NEW.type = 'Company' AND NEW.is_current = 1
      BEGIN
        INSERT OR REPLACE INTO company_list_cache (
          id, name, domain, industry, location, size, founded_year,
          linkedin_url, website_url, confidence, created_at, cached_at
        )
        SELECT
          NEW.id,
          NEW.name,
          NEW.properties->>'$.domain',
          NEW.properties->>'$.industry',
          NEW.properties->>'$.location',
          NEW.properties->>'$.size',
          CAST(NEW.properties->>'$.founded_year' AS INTEGER),
          NEW.properties->>'$.linkedin_url',
          NEW.properties->>'$.website_url',
          NEW.confidence,
          NEW.created_at,
          CURRENT_TIMESTAMP;
      END
    `);

    db.exec(`
      CREATE TRIGGER IF NOT EXISTS refresh_company_cache_on_insert
      AFTER INSERT ON entities
      WHEN NEW.type = 'Company' AND NEW.is_current = 1
      BEGIN
        INSERT OR REPLACE INTO company_list_cache (
          id, name, domain, industry, location, size, founded_year,
          linkedin_url, website_url, confidence, created_at, cached_at
        )
        SELECT
          NEW.id,
          NEW.name,
          NEW.properties->>'$.domain',
          NEW.properties->>'$.industry',
          NEW.properties->>'$.location',
          NEW.properties->>'$.size',
          CAST(NEW.properties->>'$.founded_year' AS INTEGER),
          NEW.properties->>'$.linkedin_url',
          NEW.properties->>'$.website_url',
          NEW.confidence,
          NEW.created_at,
          CURRENT_TIMESTAMP;
      END
    `);

    db.exec(`
      CREATE TRIGGER IF NOT EXISTS refresh_company_cache_on_employee_change
      AFTER INSERT ON relations
      WHEN NEW.relation_type = 'works_at' AND NEW.is_current = 1
      BEGIN
        UPDATE company_list_cache
        SET
          employee_contact_count = (
            SELECT COUNT(*)
            FROM entities c
            JOIN relations r ON r.from_entity_id = c.id
            WHERE r.to_entity_id = NEW.to_entity_id
              AND r.relation_type = 'works_at'
              AND c.type = 'Contact'
              AND r.is_current = 1
              AND c.is_current = 1
          ),
          cached_at = CURRENT_TIMESTAMP
        WHERE id = NEW.to_entity_id;
      END
    `);

    db.exec(`
      CREATE TRIGGER IF NOT EXISTS refresh_company_cache_on_employee_remove
      AFTER UPDATE ON relations
      WHEN OLD.relation_type = 'works_at' AND OLD.is_current = 1 AND NEW.is_current = 0
      BEGIN
        UPDATE company_list_cache
        SET
          employee_contact_count = (
            SELECT COUNT(*)
            FROM entities c
            JOIN relations r ON r.from_entity_id = c.id
            WHERE r.to_entity_id = OLD.to_entity_id
              AND r.relation_type = 'works_at'
              AND c.type = 'Contact'
              AND r.is_current = 1
              AND c.is_current = 1
          ),
          cached_at = CURRENT_TIMESTAMP
        WHERE id = OLD.to_entity_id;
      END
    `);

    // Initial population of company cache
    db.exec(`
      INSERT OR REPLACE INTO company_list_cache (
        id, name, domain, industry, location, size, founded_year,
        linkedin_url, website_url, confidence, created_at, cached_at
      )
      SELECT
        comp.id,
        comp.name,
        comp.properties->>'$.domain',
        comp.properties->>'$.industry',
        comp.properties->>'$.location',
        comp.properties->>'$.size',
        CAST(comp.properties->>'$.founded_year' AS INTEGER),
        comp.properties->>'$.linkedin_url',
        comp.properties->>'$.website_url',
        comp.confidence,
        comp.created_at,
        CURRENT_TIMESTAMP
      FROM entities comp
      WHERE comp.type = 'Company' AND comp.is_current = 1
    `);

    // Update employee counts for all companies
    db.exec(`
      UPDATE company_list_cache
      SET employee_contact_count = (
        SELECT COUNT(*)
        FROM entities c
        JOIN relations r ON r.from_entity_id = c.id
        WHERE r.to_entity_id = company_list_cache.id
          AND r.relation_type = 'works_at'
          AND c.type = 'Contact'
          AND r.is_current = 1
          AND c.is_current = 1
      )
    `);

    // 3. ENTITY_NETWORK_VIEW - Relationship network for graph traversal
    db.exec(`
      CREATE VIEW IF NOT EXISTS entity_network_view AS
      SELECT
        r.id,
        r.from_entity_id,
        r.to_entity_id,
        r.relation_type,
        r.properties,
        r.strength,
        r.confidence,

        -- From entity details
        e1.type as from_type,
        e1.name as from_name,

        -- To entity details
        e2.type as to_type,
        e2.name as to_name,

        -- Bidirectional support
        CASE
          WHEN r.relation_type IN ('has_email', 'has_phone', 'tagged_with', 'works_at') THEN 'outbound'
          ELSE 'bidirectional'
        END as direction,

        r.created_at,
        r.valid_from,
        r.valid_to

      FROM relations r
      JOIN entities e1 ON r.from_entity_id = e1.id
      JOIN entities e2 ON r.to_entity_id = e2.id
      WHERE r.is_current = 1
        AND e1.is_current = 1
        AND e2.is_current = 1
    `);

    // 4. DUPLICATE_DETECTION_VIEW - For AI-powered deduplication
    db.exec(`
      CREATE VIEW IF NOT EXISTS duplicate_candidates_view AS
      SELECT
        e1.id as entity1_id,
        e1.name as entity1_name,
        e1.type as entity1_type,
        e1.properties as entity1_properties,

        e2.id as entity2_id,
        e2.name as entity2_name,
        e2.type as entity2_type,
        e2.properties as entity2_properties,

        -- Similarity indicators
        CASE
          WHEN LOWER(e1.name) = LOWER(e2.name) THEN 1.0
          WHEN LOWER(e1.name) LIKE '%' || LOWER(e2.name) || '%'
            OR LOWER(e2.name) LIKE '%' || LOWER(e1.name) || '%' THEN 0.8
          ELSE 0.0
        END as name_similarity,

        -- Email match for contacts
        CASE
          WHEN e1.type = 'Contact' AND e2.type = 'Contact' THEN
            CASE
              WHEN e1.properties->>'$.email' = e2.properties->>'$.email'
                AND e1.properties->>'$.email' IS NOT NULL THEN 1.0
              ELSE 0.0
            END
          ELSE NULL
        END as email_similarity,

        -- Domain match for companies
        CASE
          WHEN e1.type = 'Company' AND e2.type = 'Company' THEN
            CASE
              WHEN e1.properties->>'$.domain' = e2.properties->>'$.domain'
                AND e1.properties->>'$.domain' IS NOT NULL THEN 1.0
              ELSE 0.0
            END
          ELSE NULL
        END as domain_similarity

      FROM entities e1
      JOIN entities e2 ON e1.type = e2.type AND e1.id < e2.id
      WHERE e1.is_current = 1
        AND e2.is_current = 1
        AND e1.type IN ('Contact', 'Company', 'Email', 'Phone')
      HAVING name_similarity > 0.7
        OR email_similarity > 0.9
        OR domain_similarity > 0.9
    `);

    // 5. Note: Views cannot be indexed in SQLite
    // Company cache table indexes already created above
    // Contact full view remains as virtual view (less frequently used)

    // Note: Cannot create indexes on views in SQLite
    // Views use underlying table indexes from entities and relations tables

    // 6. Performance monitoring views
    db.exec(`
      CREATE VIEW IF NOT EXISTS performance_stats_view AS
      SELECT
        'entities' as table_name,
        COUNT(*) as total_records,
        COUNT(CASE WHEN is_current = 1 THEN 1 END) as current_records,
        COUNT(CASE WHEN embedding IS NOT NULL THEN 1 END) as with_embeddings,
        COUNT(DISTINCT type) as entity_types,
        MIN(created_at) as oldest_record,
        MAX(updated_at) as latest_update
      FROM entities

      UNION ALL

      SELECT
        'relations' as table_name,
        COUNT(*) as total_records,
        COUNT(CASE WHEN is_current = 1 THEN 1 END) as current_records,
        NULL as with_embeddings,
        COUNT(DISTINCT relation_type) as entity_types,
        MIN(created_at) as oldest_record,
        MAX(updated_at) as latest_update
      FROM relations

      UNION ALL

      SELECT
        'observations' as table_name,
        COUNT(*) as total_records,
        COUNT(CASE WHEN is_current = 1 THEN 1 END) as current_records,
        NULL as with_embeddings,
        COUNT(DISTINCT type) as entity_types,
        MIN(observed_at) as oldest_record,
        MAX(created_at) as latest_update
      FROM observations
    `);

    console.log('✅ Materialized views created successfully');
    console.log('✅ Performance indexes added');
    console.log('✅ Target: <100ms query response times');
  })();

  // Analyze tables to update query planner statistics
  db.exec(`ANALYZE entities`);
  db.exec(`ANALYZE relations`);
  db.exec(`ANALYZE observations`);

  console.log('✅ Database statistics updated for optimal query planning');
}

export async function down(db: Database): Promise<void> {
  console.log('Removing materialized views and performance optimizations...');

  db.transaction(() => {
    // Note: No view indexes to drop (SQLite doesn't support them)

    // Drop company cache triggers
    db.exec(`DROP TRIGGER IF EXISTS refresh_company_cache_on_employee_remove`);
    db.exec(`DROP TRIGGER IF EXISTS refresh_company_cache_on_employee_change`);
    db.exec(`DROP TRIGGER IF EXISTS refresh_company_cache_on_insert`);
    db.exec(`DROP TRIGGER IF EXISTS refresh_company_cache_on_entity`);

    // Drop company cache indexes
    db.exec(`DROP INDEX IF EXISTS idx_company_cache_employee_count`);
    db.exec(`DROP INDEX IF EXISTS idx_company_cache_size`);
    db.exec(`DROP INDEX IF EXISTS idx_company_cache_industry`);
    db.exec(`DROP INDEX IF EXISTS idx_company_cache_domain`);
    db.exec(`DROP INDEX IF EXISTS idx_company_cache_name`);

    // Drop tables
    db.exec(`DROP TABLE IF EXISTS company_list_cache`);

    // Drop views
    db.exec(`DROP VIEW IF EXISTS performance_stats_view`);
    db.exec(`DROP VIEW IF EXISTS duplicate_candidates_view`);
    db.exec(`DROP VIEW IF EXISTS entity_network_view`);
    db.exec(`DROP VIEW IF EXISTS contact_full_view`);

    console.log('✅ Cached tables, views and indexes removed');
  })();
}
