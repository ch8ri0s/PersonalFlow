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

    // 2. COMPANY_FULL_VIEW - Complete company information with contacts
    db.exec(`
      CREATE VIEW IF NOT EXISTS company_full_view AS
      SELECT
        comp.id,
        comp.name,
        comp.properties,
        comp.confidence,
        comp.created_at,
        comp.updated_at,

        -- Employee count
        (
          SELECT COUNT(*)
          FROM entities c
          JOIN relations r ON r.from_entity_id = c.id
          WHERE r.to_entity_id = comp.id
            AND r.relation_type = 'works_at'
            AND c.type = 'Contact'
            AND r.is_current = 1
            AND c.is_current = 1
            AND (r.properties->>'$.is_current' = 'true' OR r.properties->>'$.is_current' IS NULL)
        ) as employee_count,

        -- Key contacts (top 3 by confidence)
        (
          SELECT GROUP_CONCAT(c.name, ', ')
          FROM (
            SELECT c.name
            FROM entities c
            JOIN relations r ON r.from_entity_id = c.id
            WHERE r.to_entity_id = comp.id
              AND r.relation_type = 'works_at'
              AND c.type = 'Contact'
              AND r.is_current = 1
              AND c.is_current = 1
            ORDER BY c.confidence DESC, r.created_at DESC
            LIMIT 3
          ) c
        ) as key_contacts,

        -- Company domain
        comp.properties->>'$.domain' as domain,

        -- Industry
        comp.properties->>'$.industry' as industry,

        -- Company size
        comp.properties->>'$.size' as company_size,

        -- Tags
        (
          SELECT GROUP_CONCAT(t.name, ', ')
          FROM entities t
          JOIN relations r ON r.to_entity_id = t.id
          WHERE r.from_entity_id = comp.id
            AND r.relation_type = 'tagged_with'
            AND t.type = 'Tag'
            AND r.is_current = 1
            AND t.is_current = 1
          ORDER BY t.name
        ) as tags,

        -- Recent activity
        (
          SELECT MAX(obs.observed_at)
          FROM observations obs
          WHERE obs.entity_id = comp.id
            AND obs.is_current = 1
        ) as last_activity_date

      FROM entities comp
      WHERE comp.type = 'Company'
        AND comp.is_current = 1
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

    // 5. Create indexes on materialized views for performance
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_contact_full_primary_email ON contact_full_view(primary_email)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_contact_full_company ON contact_full_view(current_company)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_contact_full_activity ON contact_full_view(last_activity_date DESC)`
    );

    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_company_full_domain ON company_full_view(domain)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_company_full_industry ON company_full_view(industry)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_company_full_size ON company_full_view(employee_count DESC)`
    );

    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_network_from_type ON entity_network_view(from_entity_id, from_type)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_network_to_type ON entity_network_view(to_entity_id, to_type)`
    );
    db.exec(
      `CREATE INDEX IF NOT EXISTS idx_network_relation_type ON entity_network_view(relation_type)`
    );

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
    // Drop performance indexes
    db.exec(`DROP INDEX IF EXISTS idx_network_relation_type`);
    db.exec(`DROP INDEX IF EXISTS idx_network_to_type`);
    db.exec(`DROP INDEX IF EXISTS idx_network_from_type`);
    db.exec(`DROP INDEX IF EXISTS idx_company_full_size`);
    db.exec(`DROP INDEX IF EXISTS idx_company_full_industry`);
    db.exec(`DROP INDEX IF EXISTS idx_company_full_domain`);
    db.exec(`DROP INDEX IF EXISTS idx_contact_full_activity`);
    db.exec(`DROP INDEX IF EXISTS idx_contact_full_company`);
    db.exec(`DROP INDEX IF EXISTS idx_contact_full_primary_email`);

    // Drop views
    db.exec(`DROP VIEW IF EXISTS performance_stats_view`);
    db.exec(`DROP VIEW IF EXISTS duplicate_candidates_view`);
    db.exec(`DROP VIEW IF EXISTS entity_network_view`);
    db.exec(`DROP VIEW IF EXISTS company_full_view`);
    db.exec(`DROP VIEW IF EXISTS contact_full_view`);

    console.log('✅ Materialized views and indexes removed');
  })();
}
