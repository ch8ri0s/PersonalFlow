// SPDX-License-Identifier: EUPL-1.2
/**
 * Workflow Execution Repository
 *
 * Owns persistence for the workflow_executions table.
 * Extracted from AIWorkflowService (formerly WorkflowService) to enforce repository boundary.
 *
 * Epic A4.1
 */

import type BetterSqlite3 from 'better-sqlite3';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';

export interface WorkflowExecution {
  id: string;
  workflow_name: string;
  status: string;
  current_step: string | null;
  context: Record<string, any>;
  results: Record<string, any>;
  error: string | null;
  started_at: Date;
  completed_at: Date | null;
  user_id: string | null;
}

export class WorkflowExecutionRepository {
  private db: BetterSqlite3.Database;

  constructor(dbService: IDatabaseAccess) {
    this.db = dbService.db;
  }

  ensureTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS workflow_executions (
        id TEXT PRIMARY KEY,
        workflow_name TEXT NOT NULL,
        status TEXT NOT NULL,
        current_step TEXT,
        context JSON,
        results JSON,
        error TEXT,
        started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        completed_at DATETIME,
        user_id TEXT
      )
    `);

    this.db.exec(
      'CREATE INDEX IF NOT EXISTS idx_workflow_executions_status ON workflow_executions(status)'
    );

    this.db.exec(
      'CREATE INDEX IF NOT EXISTS idx_workflow_executions_user ON workflow_executions(user_id)'
    );
  }

  store(execution: WorkflowExecution): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO workflow_executions (
        id, workflow_name, status, current_step, context, results,
        error, started_at, completed_at, user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      execution.id,
      execution.workflow_name,
      execution.status,
      execution.current_step,
      JSON.stringify(execution.context),
      JSON.stringify(execution.results),
      execution.error,
      execution.started_at.toISOString(),
      execution.completed_at?.toISOString() ?? null,
      execution.user_id
    );
  }
}
