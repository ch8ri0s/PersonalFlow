import { DatabaseService } from '../../services/database';

export async function up(db: DatabaseService): Promise<void> {
  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS relationship_analyses (
      id TEXT PRIMARY KEY NOT NULL,
      contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      relationship_score REAL NOT NULL CHECK (relationship_score >= 0 AND relationship_score <= 1),
      relationship_label TEXT NOT NULL CHECK (relationship_label IN ('Strong', 'Moderate', 'Weak', 'Inactive')),
      last_contacted TEXT,
      next_action TEXT,
      analysis_date TEXT NOT NULL,
      communication_stats TEXT NOT NULL, -- JSON storing CommunicationStats
      insights TEXT NOT NULL, -- JSON storing Insights
      raw_analysis_data TEXT, -- JSON storing raw LLM analysis
      llm_confidence REAL DEFAULT 0.9,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    -- Create indexes for performance
    CREATE INDEX IF NOT EXISTS idx_relationship_analyses_contact_id
      ON relationship_analyses(contact_id);

    CREATE INDEX IF NOT EXISTS idx_relationship_analyses_score
      ON relationship_analyses(relationship_score DESC);

    CREATE INDEX IF NOT EXISTS idx_relationship_analyses_label
      ON relationship_analyses(relationship_label);

    CREATE INDEX IF NOT EXISTS idx_relationship_analyses_created_at
      ON relationship_analyses(created_at DESC);

    -- Create composite index for dashboard queries
    CREATE INDEX IF NOT EXISTS idx_relationship_analyses_dashboard
      ON relationship_analyses(relationship_label, created_at DESC);
  `);
}

export async function down(db: DatabaseService): Promise<void> {
  await db.dbRun(`
    DROP INDEX IF EXISTS idx_relationship_analyses_dashboard;
    DROP INDEX IF EXISTS idx_relationship_analyses_created_at;
    DROP INDEX IF EXISTS idx_relationship_analyses_label;
    DROP INDEX IF EXISTS idx_relationship_analyses_score;
    DROP INDEX IF EXISTS idx_relationship_analyses_contact_id;
    DROP TABLE IF EXISTS relationship_analyses;
  `);
}