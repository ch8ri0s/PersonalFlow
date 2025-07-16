/**
 * Migration: Add Gmail blacklist and feedback tables
 * 
 * This migration adds tables to support Gmail contact suggestion management:
 * - gmail_rejected_suggestions: Track rejected/blacklisted suggestions
 * - gmail_user_feedback: Track user feedback on suggestions
 */

import { Database } from 'better-sqlite3';
import { logger } from '../../utils/logger';

export async function up(db: Database): Promise<void> {
  logger.info('Running migration: add-gmail-blacklist-feedback');

  try {
    // Create the gmail_rejected_suggestions table
    db.exec(`
      CREATE TABLE gmail_rejected_suggestions (
        id TEXT PRIMARY KEY,                      -- UUID v4
        suggestion_id TEXT NOT NULL,              -- Gmail suggestion identifier
        email TEXT NOT NULL,                      -- Contact email address
        name TEXT,                                -- Contact name
        rejection_reason TEXT,                    -- Reason for rejection (optional)
        rejected_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        user_id TEXT,                             -- User who rejected (for multi-user support)
        can_undo BOOLEAN DEFAULT 1,               -- Whether rejection can be undone
        undo_expires_at DATETIME,                 -- When undo option expires
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(suggestion_id, user_id)           -- Prevent duplicate rejections
      )
    `);

    // Create the gmail_user_feedback table
    db.exec(`
      CREATE TABLE gmail_user_feedback (
        id TEXT PRIMARY KEY,                      -- UUID v4
        suggestion_id TEXT NOT NULL,              -- Gmail suggestion identifier
        email TEXT NOT NULL,                      -- Contact email for reference
        feedback_type TEXT NOT NULL CHECK(feedback_type IN ('thumbs_up', 'thumbs_down', 'helpful', 'not_helpful')),
        feedback_context TEXT,                    -- Context: 'suggestion_quality', 'contact_added', etc.
        additional_notes TEXT,                    -- Optional user notes
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        user_id TEXT,                             -- User who provided feedback
        suggestion_relevance_score REAL,         -- LLM relevance score at time of feedback
        actual_contact_added BOOLEAN DEFAULT 0   -- Whether contact was actually added
      )
    `);

    // Create indexes for efficient querying
    
    // Rejected suggestions indexes
    db.exec(`
      CREATE INDEX idx_gmail_rejected_email ON gmail_rejected_suggestions(email)
    `);
    
    db.exec(`
      CREATE INDEX idx_gmail_rejected_user ON gmail_rejected_suggestions(user_id)
    `);
    
    db.exec(`
      CREATE INDEX idx_gmail_rejected_created ON gmail_rejected_suggestions(created_at)
    `);
    
    db.exec(`
      CREATE INDEX idx_gmail_rejected_undo ON gmail_rejected_suggestions(can_undo, undo_expires_at)
    `);

    // User feedback indexes
    db.exec(`
      CREATE INDEX idx_gmail_feedback_email ON gmail_user_feedback(email)
    `);
    
    db.exec(`
      CREATE INDEX idx_gmail_feedback_type ON gmail_user_feedback(feedback_type)
    `);
    
    db.exec(`
      CREATE INDEX idx_gmail_feedback_user ON gmail_user_feedback(user_id)
    `);
    
    db.exec(`
      CREATE INDEX idx_gmail_feedback_created ON gmail_user_feedback(created_at)
    `);

    logger.info('Successfully created Gmail blacklist and feedback tables with indexes');
  } catch (error) {
    logger.error('Error in migration add-gmail-blacklist-feedback:', { error });
    throw error;
  }
}

export async function down(db: Database): Promise<void> {
  logger.info('Rolling back migration: add-gmail-blacklist-feedback');

  try {
    // Drop indexes first
    db.exec('DROP INDEX IF EXISTS idx_gmail_feedback_created');
    db.exec('DROP INDEX IF EXISTS idx_gmail_feedback_user');
    db.exec('DROP INDEX IF EXISTS idx_gmail_feedback_type');
    db.exec('DROP INDEX IF EXISTS idx_gmail_feedback_email');
    
    db.exec('DROP INDEX IF EXISTS idx_gmail_rejected_undo');
    db.exec('DROP INDEX IF EXISTS idx_gmail_rejected_created');
    db.exec('DROP INDEX IF EXISTS idx_gmail_rejected_user');
    db.exec('DROP INDEX IF EXISTS idx_gmail_rejected_email');

    // Drop the tables
    db.exec('DROP TABLE IF EXISTS gmail_user_feedback');
    db.exec('DROP TABLE IF EXISTS gmail_rejected_suggestions');

    logger.info('Successfully rolled back Gmail blacklist and feedback tables');
  } catch (error) {
    logger.error('Error rolling back migration add-gmail-blacklist-feedback:', { error });
    throw error;
  }
}