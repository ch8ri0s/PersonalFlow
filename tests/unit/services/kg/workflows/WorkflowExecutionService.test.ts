// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for WorkflowExecutionService.
 *
 * The service is a generic step orchestrator. These tests exercise the
 * branching that a workflow author depends on: step dispatch, conditional
 * skipping, required-vs-optional failure handling, context-variable
 * substitution, and the condition operator table. Persistence and the
 * repository are mocked — we assert on the orchestration result, not SQLite.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const storeMock = vi.fn();
const ensureTablesMock = vi.fn();

vi.mock('../../../../../src/repositories/WorkflowExecutionRepository', () => ({
  // Must be a real constructor: the service does `new
  // WorkflowExecutionRepository(db)`, and a plain arrow implementation is
  // not `new`-able under this vitest version.
  WorkflowExecutionRepository: class {
    store = storeMock;
    ensureTables = ensureTablesMock;
  },
}));

vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { WorkflowExecutionService } from '../../../../../src/services/kg/workflows/WorkflowExecutionService';

function buildService() {
  const entityService = { createEntity: vi.fn() };
  const relationshipService = { createRelation: vi.fn() };
  const searchService = { searchByName: vi.fn() };
  const db = { isConnected: () => true };
  const service = new WorkflowExecutionService(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    db as any,
    entityService,
    relationshipService,
    searchService,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    {} as any
  );
  return { service, entityService, relationshipService, searchService };
}

describe('WorkflowExecutionService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('executeWorkflow — happy path', () => {
    it('completes a validate step and records its result', async () => {
      const { service } = buildService();
      const res = await service.executeWorkflow({
        name: 'wf',
        steps: [
          {
            id: 's1',
            type: 'validate',
            parameters: {
              data: { email: 'a@b.com' },
              schema: { required: ['email'] },
            },
          },
        ],
      });

      expect(res.success).toBe(true);
      const result = res.data!;
      expect(result.status).toBe('completed');
      expect(result.steps_completed).toBe(1);
      expect(result.total_steps).toBe(1);
      expect(result.results.s1).toEqual({ valid: true, errors: [] });
      expect(result.errors).toEqual([]);
    });

    it('reports validation errors from a validate step without failing the workflow', async () => {
      const { service } = buildService();
      const res = await service.executeWorkflow({
        name: 'wf',
        steps: [
          {
            id: 's1',
            type: 'validate',
            parameters: { data: {}, schema: { required: ['email'] } },
          },
        ],
      });

      const result = res.data!;
      // validate returns {valid:false} but does not THROW, so the step completes
      expect(result.status).toBe('completed');
      expect(result.results.s1.valid).toBe(false);
      expect(result.results.s1.errors).toContain(
        'Required field missing: email'
      );
    });

    it('removes the execution from the running set once finished', async () => {
      const { service } = buildService();
      await service.executeWorkflow({
        name: 'wf',
        steps: [{ id: 's1', type: 'notify', parameters: { message: 'hi' } }],
      });
      expect(service.getRunningWorkflows()).toEqual([]);
    });
  });

  describe('context variable substitution across steps', () => {
    it('feeds an earlier step result into a later notify message', async () => {
      const { service, entityService } = buildService();
      entityService.createEntity.mockResolvedValue({
        success: true,
        data: { id: 'e1', name: 'Alice' },
      });

      const res = await service.executeWorkflow({
        name: 'wf',
        steps: [
          {
            id: 'create',
            type: 'create_entity',
            parameters: { entity_type: 'Contact', data: { name: 'Alice' } },
          },
          {
            id: 'ping',
            type: 'notify',
            parameters: {
              message: 'Hello {{create.name}}',
              recipient: 'x',
              channel: 'log',
            },
          },
        ],
      });

      const result = res.data!;
      expect(result.status).toBe('completed');
      expect(result.results.ping.message).toBe('Hello Alice');
    });
  });

  describe('conditional skipping', () => {
    it('skips a step whose conditions are not met and completes with 0 steps', async () => {
      const { service } = buildService();
      const res = await service.executeWorkflow({
        name: 'wf',
        steps: [
          {
            id: 's1',
            type: 'notify',
            parameters: { message: 'hi' },
            conditions: [{ field: 'missing_key', operator: 'exists' }],
          },
        ],
      });

      const result = res.data!;
      expect(result.status).toBe('completed');
      expect(result.steps_completed).toBe(0);
      expect(result.results.s1).toBeUndefined();
    });
  });

  describe('failure handling', () => {
    it('marks the workflow failed and stops on a required step error', async () => {
      const { service } = buildService();
      const res = await service.executeWorkflow({
        name: 'wf',
        steps: [
          { id: 'bad', type: 'unknown_type' as never, required: true },
          {
            id: 'after',
            type: 'notify',
            parameters: { message: 'never runs' },
          },
        ],
      });

      const result = res.data!;
      expect(result.status).toBe('failed');
      expect(result.errors[0].step_id).toBe('bad');
      // the step after the failed required step must not run
      expect(result.results.after).toBeUndefined();
      expect(result.steps_completed).toBe(0);
    });

    it('records a partial status when a non-required step fails but others succeed', async () => {
      const { service } = buildService();
      const res = await service.executeWorkflow({
        name: 'wf',
        steps: [
          { id: 'bad', type: 'unknown_type' as never, required: false },
          { id: 'ok', type: 'notify', parameters: { message: 'runs' } },
        ],
      });

      const result = res.data!;
      expect(result.status).toBe('partial');
      expect(result.errors).toHaveLength(1);
      expect(result.results.ok).toBeDefined();
      expect(result.steps_completed).toBe(1);
    });

    it('propagates an entity-service failure as a required-step error', async () => {
      const { service, entityService } = buildService();
      entityService.createEntity.mockResolvedValue({
        success: false,
        error: 'db offline',
      });

      const res = await service.executeWorkflow({
        name: 'wf',
        steps: [
          {
            id: 'create',
            type: 'create_entity',
            required: true,
            parameters: { entity_type: 'Contact', data: {} },
          },
        ],
      });

      const result = res.data!;
      expect(result.status).toBe('failed');
      expect(result.errors[0].error).toContain('db offline');
    });
  });

  describe('cancelWorkflow', () => {
    it('fails for an unknown execution id', async () => {
      const { service } = buildService();
      const res = await service.cancelWorkflow('does-not-exist');
      expect(res.success).toBe(false);
      expect(res.error).toContain('not found');
    });
  });

  describe('private condition + substitution helpers', () => {
    it('evaluateCondition covers each operator and unknown -> false', () => {
      const { service } = buildService();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const s = service as any;
      expect(
        s.evaluateCondition({ field: 'f', operator: 'equals', value: 5 }, 5)
      ).toBe(true);
      expect(
        s.evaluateCondition({ field: 'f', operator: 'not_equals', value: 5 }, 6)
      ).toBe(true);
      expect(
        s.evaluateCondition(
          { field: 'f', operator: 'contains', value: 'oo' },
          'foobar'
        )
      ).toBe(true);
      expect(
        s.evaluateCondition(
          { field: 'f', operator: 'contains', value: 'x' },
          123
        )
      ).toBe(false);
      expect(
        s.evaluateCondition({ field: 'f', operator: 'exists' }, null)
      ).toBe(false);
      expect(
        s.evaluateCondition(
          { field: 'f', operator: 'greater_than', value: 3 },
          5
        )
      ).toBe(true);
      expect(
        s.evaluateCondition({ field: 'f', operator: 'less_than', value: 3 }, 5)
      ).toBe(false);
      expect(
        s.evaluateCondition(
          { field: 'f', operator: 'regex_match', value: '^ab' },
          'abc'
        )
      ).toBe(true);
      expect(
        s.evaluateCondition({ field: 'f', operator: 'nonsense', value: 1 }, 1)
      ).toBe(false);
    });

    it('getContextValue resolves dotted paths and missing keys', () => {
      const { service } = buildService();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const s = service as any;
      const ctx = { a: { b: { c: 42 } } };
      expect(s.getContextValue('a.b.c', ctx)).toBe(42);
      expect(s.getContextValue('a.x.y', ctx)).toBeUndefined();
    });

    it('substituteContextVariables walks strings, arrays and objects, leaving unresolved tokens intact', () => {
      const { service } = buildService();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const s = service as any;
      const ctx = { user: { name: 'Bob' } };
      expect(s.substituteContextVariables('Hi {{user.name}}', ctx)).toBe(
        'Hi Bob'
      );
      expect(s.substituteContextVariables('{{missing.path}}', ctx)).toBe(
        '{{missing.path}}'
      );
      expect(
        s.substituteContextVariables(
          { greeting: 'Hi {{user.name}}', tags: ['{{user.name}}', 'static'] },
          ctx
        )
      ).toEqual({ greeting: 'Hi Bob', tags: ['Bob', 'static'] });
    });
  });
});
