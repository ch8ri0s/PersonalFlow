// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for WorkflowExecutionRepository
 *
 * Tests ensureTables() and store() using a mocked DB.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WorkflowExecutionRepository } from '../../../src/repositories/WorkflowExecutionRepository';
import type { WorkflowExecution } from '../../../src/repositories/WorkflowExecutionRepository';

function makeMockDb() {
  const execMock = vi.fn();
  const runMock = vi.fn();
  const prepareMock = vi.fn(() => ({ run: runMock }));

  const dbService = {
    db: {
      exec: execMock,
      prepare: prepareMock,
    },
  } as any;

  return { dbService, execMock, prepareMock, runMock };
}

function makeExecution(
  overrides: Partial<WorkflowExecution> = {}
): WorkflowExecution {
  return {
    id: 'exec-1',
    workflow_name: 'test-workflow',
    status: 'running',
    current_step: 'step-1',
    context: { key: 'value' },
    results: { done: true },
    error: null,
    started_at: new Date('2024-01-01T10:00:00.000Z'),
    completed_at: null,
    user_id: 'user-1',
    ...overrides,
  };
}

describe('WorkflowExecutionRepository', () => {
  describe('ensureTables()', () => {
    it('creates the workflow_executions table', () => {
      const { dbService, execMock } = makeMockDb();
      const repo = new WorkflowExecutionRepository(dbService);

      repo.ensureTables();

      expect(execMock).toHaveBeenCalledTimes(3);
      const firstCall = execMock.mock.calls[0][0] as string;
      expect(firstCall).toContain(
        'CREATE TABLE IF NOT EXISTS workflow_executions'
      );
      expect(firstCall).toContain('id TEXT PRIMARY KEY');
      expect(firstCall).toContain('workflow_name TEXT NOT NULL');
    });

    it('creates status index', () => {
      const { dbService, execMock } = makeMockDb();
      const repo = new WorkflowExecutionRepository(dbService);

      repo.ensureTables();

      const secondCall = execMock.mock.calls[1][0] as string;
      expect(secondCall).toContain('idx_workflow_executions_status');
    });

    it('creates user_id index', () => {
      const { dbService, execMock } = makeMockDb();
      const repo = new WorkflowExecutionRepository(dbService);

      repo.ensureTables();

      const thirdCall = execMock.mock.calls[2][0] as string;
      expect(thirdCall).toContain('idx_workflow_executions_user');
    });
  });

  describe('store()', () => {
    let repo: WorkflowExecutionRepository;
    let prepareMock: ReturnType<typeof vi.fn>;
    let runMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      const mocks = makeMockDb();
      repo = new WorkflowExecutionRepository(mocks.dbService);
      prepareMock = mocks.prepareMock;
      runMock = mocks.runMock;
    });

    it('prepares and runs INSERT OR REPLACE statement', () => {
      const execution = makeExecution();
      repo.store(execution);

      expect(prepareMock).toHaveBeenCalledOnce();
      const sql = prepareMock.mock.calls[0][0] as string;
      expect(sql).toContain('INSERT OR REPLACE INTO workflow_executions');
      expect(runMock).toHaveBeenCalledOnce();
    });

    it('passes correct positional parameters', () => {
      const execution = makeExecution();
      repo.store(execution);

      const args = runMock.mock.calls[0];
      expect(args[0]).toBe('exec-1');
      expect(args[1]).toBe('test-workflow');
      expect(args[2]).toBe('running');
      expect(args[3]).toBe('step-1');
      expect(args[4]).toBe(JSON.stringify({ key: 'value' }));
      expect(args[5]).toBe(JSON.stringify({ done: true }));
      expect(args[6]).toBeNull();
      expect(args[7]).toBe('2024-01-01T10:00:00.000Z');
      expect(args[8]).toBeNull();
      expect(args[9]).toBe('user-1');
    });

    it('serializes context and results as JSON', () => {
      const execution = makeExecution({
        context: { nested: { a: 1 } },
        results: { items: [1, 2, 3] },
      });
      repo.store(execution);

      const args = runMock.mock.calls[0];
      expect(args[4]).toBe(JSON.stringify({ nested: { a: 1 } }));
      expect(args[5]).toBe(JSON.stringify({ items: [1, 2, 3] }));
    });

    it('handles completed_at when set', () => {
      const completedAt = new Date('2024-01-01T11:00:00.000Z');
      const execution = makeExecution({
        status: 'completed',
        completed_at: completedAt,
      });
      repo.store(execution);

      const args = runMock.mock.calls[0];
      expect(args[8]).toBe('2024-01-01T11:00:00.000Z');
    });

    it('handles null current_step', () => {
      const execution = makeExecution({ current_step: null });
      repo.store(execution);

      const args = runMock.mock.calls[0];
      expect(args[3]).toBeNull();
    });

    it('handles null user_id', () => {
      const execution = makeExecution({ user_id: null });
      repo.store(execution);

      const args = runMock.mock.calls[0];
      expect(args[9]).toBeNull();
    });
  });
});
