/**
 * Suggestion IPC Handlers Unit Tests
 * Tests for AI suggestion approval workflow IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  registerSuggestionHandlers,
  applyEmploymentConflict,
} from '../../../src/electron/handlers/migrated/suggestionHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

// Mock SuggestionApprovalService
const mockSuggestionInstance = {
  querySuggestions: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getSuggestion: vi.fn().mockResolvedValue({ success: true, data: null }),
  approveSuggestion: vi.fn().mockResolvedValue({ success: true }),
  mergeIntoExisting: vi.fn().mockResolvedValue({ success: true }),
  dismissSuggestion: vi.fn().mockResolvedValue({ success: true }),
  deferSuggestion: vi.fn().mockResolvedValue({ success: true }),
  bulkApprove: vi.fn().mockResolvedValue({ success: true }),
  bulkDismiss: vi.fn().mockResolvedValue({ success: true }),
  getSuggestionCounts: vi.fn().mockResolvedValue({ success: true, data: {} }),
  getAuditHistory: vi.fn().mockResolvedValue({ success: true, data: [] }),
  isEmailBlocked: vi.fn().mockResolvedValue(false),
  getBlockedEmails: vi.fn().mockResolvedValue([]),
  removeFromBlocklist: vi.fn().mockResolvedValue(true),
};

/** Every dependency bag the mocked service was constructed with. */
const { constructedDeps } = vi.hoisted(() => ({
  constructedDeps: [] as Array<Record<string, unknown>>,
}));

vi.mock('../../../src/services/kg/workflows/SuggestionApprovalService', () => {
  return {
    SuggestionApprovalService: function (
      _db: unknown,
      deps: Record<string, unknown>
    ) {
      constructedDeps.push(deps);
      return mockSuggestionInstance;
    },
  };
});

describe('Suggestion IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());

    mockServices = {
      db: {} as any,
      kgEntityService: {
        createEntity: vi.fn(),
        getEntity: vi.fn(),
      },
      kgRelationshipService: {
        createRelation: vi.fn(),
      },
    } as any;

    registerSuggestionHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'suggestion:list',
        'suggestion:get',
        'suggestion:approve',
        'suggestion:mergeIntoExisting',
        'suggestion:dismiss',
        'suggestion:defer',
        'suggestion:bulkApprove',
        'suggestion:bulkDismiss',
        'suggestion:counts',
        'suggestion:auditHistory',
        'suggestion:isEmailBlocked',
        'suggestion:blockedEmails',
        'suggestion:unblockEmail',
      ]);
    });
  });

  describe('suggestion:list Handler', () => {
    it('should list suggestions with default options', async () => {
      const handler = registeredHandlers.get('suggestion:list');
      const result = await handler.handler({});

      expect(mockSuggestionInstance.querySuggestions).toHaveBeenCalledWith({
        status: 'pending',
        suggestionType: undefined,
        minConfidence: undefined,
        maxConfidence: undefined,
        limit: 50,
        offset: 0,
        orderBy: 'confidence',
        orderDirection: 'DESC',
      });
      expect(result).toEqual({ success: true, data: [] });
    });

    it('should propagate a failed service result back to the caller', async () => {
      mockSuggestionInstance.querySuggestions.mockResolvedValueOnce({
        success: false,
        error: 'Database locked',
      });

      const handler = registeredHandlers.get('suggestion:list');
      const result = await handler.handler({});

      // The handler must pass service failures through unchanged — it must
      // not swallow the error or rewrite the success flag.
      expect(result).toEqual({ success: false, error: 'Database locked' });
    });

    // Story 77.1: the Inbox's From assistants filter.
    it('keeps source_context_prefix "agent:" and passes it to querySuggestions', async () => {
      const config = registeredHandlers.get('suggestion:list');
      const parsed = config.schema.safeParse({
        source_context_prefix: 'agent:',
        type: 'contact',
      });
      expect(parsed.success).toBe(true);
      expect(parsed.data.source_context_prefix).toBe('agent:');
      expect(
        config.schema.safeParse({ source_context_prefix: 'gmail' }).success
      ).toBe(false);

      await config.handler(parsed.data);
      expect(mockSuggestionInstance.querySuggestions).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceContextPrefix: 'agent:',
          suggestionType: 'contact',
        })
      );
    });

    it('rejects an invalid order_by via the registered Zod schema (never reaches the service)', () => {
      // The real IPCHandlerFactory runs `config.schema.safeParse(params)` and
      // returns a validation error BEFORE invoking `config.handler`
      // (ipcHandlerFactory.ts). So rejecting here — against the exact schema
      // object this handler registered — proves an invalid order_by can never
      // reach querySuggestions (and thus never an ORDER BY clause) in
      // production.
      const config = registeredHandlers.get('suggestion:list');
      const invalid = config.schema.safeParse({
        order_by: 'DROP TABLE ai_suggestions',
      });
      expect(invalid.success).toBe(false);

      // Sanity: the same schema still admits a legal enum value, so the
      // rejection above is the enum doing its job, not a broken schema.
      const valid = config.schema.safeParse({ order_by: 'created_at' });
      expect(valid.success).toBe(true);
    });

    it('should list suggestions with custom filters (snake_case params)', async () => {
      const handler = registeredHandlers.get('suggestion:list');
      await handler.handler({
        status: 'approved',
        type: 'contact_creation',
        min_confidence: 0.8,
        max_confidence: 1.0,
        limit: 10,
        offset: 5,
        order_by: 'created_at',
        order_direction: 'ASC',
      });

      expect(mockSuggestionInstance.querySuggestions).toHaveBeenCalledWith({
        status: 'approved',
        suggestionType: 'contact_creation',
        minConfidence: 0.8,
        maxConfidence: 1.0,
        limit: 10,
        offset: 5,
        orderBy: 'created_at',
        orderDirection: 'ASC',
      });
    });
  });

  describe('suggestion:get Handler', () => {
    it('should get a single suggestion', async () => {
      const handler = registeredHandlers.get('suggestion:get');
      await handler.handler({ id: 'suggestion-123' });
      expect(mockSuggestionInstance.getSuggestion).toHaveBeenCalledWith(
        'suggestion-123'
      );
    });
  });

  describe('suggestion:approve Handler', () => {
    it('should approve a suggestion with user context', async () => {
      const handler = registeredHandlers.get('suggestion:approve');
      await handler.handler({ id: 'suggestion-123' }, undefined, {
        userId: 'user-1',
      });
      expect(mockSuggestionInstance.approveSuggestion).toHaveBeenCalledWith(
        'suggestion-123',
        'user-1'
      );
    });

    it('should use "system" user when no userId in context', async () => {
      const handler = registeredHandlers.get('suggestion:approve');
      await handler.handler({ id: 'suggestion-123' }, undefined, {
        userId: undefined,
      });
      expect(mockSuggestionInstance.approveSuggestion).toHaveBeenCalledWith(
        'suggestion-123',
        'system'
      );
    });
  });

  // Story 77.2: production wiring of the company lookup and merge applier.
  describe('Story 77.2 dependency wiring', () => {
    async function constructWith(services: Record<string, unknown>) {
      vi.resetModules();
      const fresh =
        await import('../../../src/electron/handlers/migrated/suggestionHandlers');
      const { factory: f, registeredHandlers: handlers } = makeMockFactory();
      fresh.registerSuggestionHandlers(f, services as any);
      constructedDeps.length = 0;
      await handlers.get('suggestion:counts').handler({});
      return constructedDeps.at(-1)!;
    }

    const base = {
      db: {} as any,
      kgEntityService: { createEntity: vi.fn(), getEntity: vi.fn() },
      kgRelationshipService: { createRelation: vi.fn() },
    };

    it('wires companySearch and proposalMergeApplier when kgSearchService is present', async () => {
      const kgSearchService = {
        findByEmail: vi.fn(),
        findCompanyByDomain: vi.fn(),
        fullTextSearch: vi.fn(),
      };
      const deps = await constructWith({ ...base, kgSearchService });
      expect(deps.companySearch).toBe(kgSearchService);
      expect(typeof deps.proposalMergeApplier).toBe('function');
    });

    it('leaves both undefined without kgSearchService', async () => {
      const deps = await constructWith(base);
      expect(deps.companySearch).toBeUndefined();
      expect(deps.proposalMergeApplier).toBeUndefined();
    });

    // Story 77.4: an add-contact approval's tags, note and email re-check.
    it('wires noteWriter, tagNormalizer and emailOwnership', async () => {
      const kgContactWorkflowService = { addNote: vi.fn() };
      const kgSearchService = {
        findByEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
        findCompanyByDomain: vi.fn(),
        fullTextSearch: vi.fn(),
      };
      const deps = (await constructWith({
        ...base,
        kgContactWorkflowService,
        kgSearchService,
      })) as Record<string, any>;
      expect(deps.noteWriter).toBe(kgContactWorkflowService);
      expect(deps.tagNormalizer).toBeDefined();
      expect(typeof deps.tagNormalizer.normalizeEntityTags).toBe('function');
      expect(deps.emailOwnership).toBeDefined();
      await deps.emailOwnership.findByEmail('a@x.example');
      expect(kgSearchService.findByEmail).toHaveBeenCalledWith('a@x.example');
    });

    it('leaves tagNormalizer undefined without kgRelationshipService', async () => {
      const deps = await constructWith({
        ...base,
        kgRelationshipService: undefined,
      });
      expect(deps.tagNormalizer).toBeUndefined();
      expect(deps.emailOwnership).toBeUndefined();
    });
  });

  // Story 77.2: "Merge into existing" — console only.
  describe('suggestion:mergeIntoExisting Handler', () => {
    it('forwards the ticked fields with the reviewer', async () => {
      const handler = registeredHandlers.get('suggestion:mergeIntoExisting');
      await handler.handler(
        {
          suggestion_id: 's-1',
          target_entity_id: 'c-1',
          fields: { email: true },
        },
        undefined,
        { userId: 'user-1' }
      );
      expect(mockSuggestionInstance.mergeIntoExisting).toHaveBeenCalledWith(
        {
          suggestion_id: 's-1',
          target_entity_id: 'c-1',
          fields: { email: true },
        },
        'user-1'
      );
    });

    it('validates the input: uuids and a strict field set', async () => {
      const { suggestionMergeIntoExistingSchema } =
        await import('../../../src/electron/validation/suggestionSchemas');
      const id = '6f1c2b2e-1d3a-4c5b-9e8f-0a1b2c3d4e5f';
      expect(
        suggestionMergeIntoExistingSchema.safeParse({
          suggestion_id: id,
          target_entity_id: id,
          fields: { name: true, email: false },
        }).success
      ).toBe(true);
      expect(
        suggestionMergeIntoExistingSchema.safeParse({
          suggestion_id: id,
          target_entity_id: id,
          fields: { phone: true },
        }).success
      ).toBe(false);
      expect(
        suggestionMergeIntoExistingSchema.safeParse({
          suggestion_id: 'nope',
          target_entity_id: id,
          fields: {},
        }).success
      ).toBe(false);
    });
  });

  describe('suggestion:dismiss Handler', () => {
    it('should dismiss a suggestion', async () => {
      const handler = registeredHandlers.get('suggestion:dismiss');
      await handler.handler({ id: 'suggestion-123' }, undefined, {
        userId: 'user-1',
      });
      expect(mockSuggestionInstance.dismissSuggestion).toHaveBeenCalledWith(
        'suggestion-123',
        'user-1'
      );
    });
  });

  describe('suggestion:defer Handler', () => {
    it('should defer a suggestion', async () => {
      const handler = registeredHandlers.get('suggestion:defer');
      await handler.handler({ id: 'suggestion-123' }, undefined, {
        userId: 'user-1',
      });
      expect(mockSuggestionInstance.deferSuggestion).toHaveBeenCalledWith(
        'suggestion-123',
        'user-1'
      );
    });
  });

  describe('suggestion:bulkApprove Handler', () => {
    it('should bulk approve suggestions with user id', async () => {
      const handler = registeredHandlers.get('suggestion:bulkApprove');
      await handler.handler({ ids: ['s-1', 's-2', 's-3'] }, undefined, {
        userId: 'user-1',
      });
      expect(mockSuggestionInstance.bulkApprove).toHaveBeenCalledWith(
        ['s-1', 's-2', 's-3'],
        'user-1'
      );
    });
  });

  describe('suggestion:bulkDismiss Handler', () => {
    it('should bulk dismiss suggestions with user id', async () => {
      const handler = registeredHandlers.get('suggestion:bulkDismiss');
      await handler.handler({ ids: ['s-1', 's-2'] }, undefined, {
        userId: 'user-1',
      });
      expect(mockSuggestionInstance.bulkDismiss).toHaveBeenCalledWith(
        ['s-1', 's-2'],
        'user-1'
      );
    });
  });

  describe('suggestion:counts Handler', () => {
    it('should delegate to getSuggestionCounts with no args', async () => {
      const handler = registeredHandlers.get('suggestion:counts');
      await handler.handler();
      expect(mockSuggestionInstance.getSuggestionCounts).toHaveBeenCalledWith();
    });
  });

  describe('suggestion:auditHistory Handler', () => {
    it('should fetch audit history by suggestion id', async () => {
      const handler = registeredHandlers.get('suggestion:auditHistory');
      await handler.handler({ id: 'suggestion-123' });
      expect(mockSuggestionInstance.getAuditHistory).toHaveBeenCalledWith(
        'suggestion-123'
      );
    });
  });

  describe('suggestion:isEmailBlocked Handler', () => {
    it('should check if email is blocked', async () => {
      const handler = registeredHandlers.get('suggestion:isEmailBlocked');
      const result = await handler.handler({ email: 'blocked@example.com' });
      expect(mockSuggestionInstance.isEmailBlocked).toHaveBeenCalledWith(
        'blocked@example.com'
      );
      expect(result).toEqual({ success: true, data: false });
    });
  });

  describe('suggestion:blockedEmails Handler', () => {
    it('should return blocked emails list', async () => {
      const handler = registeredHandlers.get('suggestion:blockedEmails');
      const result = await handler.handler();
      expect(mockSuggestionInstance.getBlockedEmails).toHaveBeenCalledWith();
      expect(result).toEqual({ success: true, data: [] });
    });
  });

  describe('suggestion:unblockEmail Handler', () => {
    it('should remove email from blocklist', async () => {
      const handler = registeredHandlers.get('suggestion:unblockEmail');
      await handler.handler({ email: 'unblock@example.com' });
      expect(mockSuggestionInstance.removeFromBlocklist).toHaveBeenCalledWith(
        'unblock@example.com'
      );
    });
  });
});

describe('applyEmploymentConflict (Story 56.3 accept path)', () => {
  it('review #2/#3: reads ended stints for dedup (includeEnded) and stamps the payload confidence on the created works_at', async () => {
    const queryRelations = vi.fn().mockResolvedValue({ data: [] });
    const createWorksAtRelation = vi.fn().mockResolvedValue({ id: 'rel-1' });
    const observationRepo = { create: vi.fn() };

    const result = await applyEmploymentConflict(
      {
        kind: 'employment_conflict',
        contact_id: 'jane',
        extracted_company_id: 'co-globex',
        extracted_company_name: 'Globex',
        extracted_title: 'Engineer',
        period_start: '2021',
        period_end: '2021',
        source: 'linkedin_enrichment',
        confidence: 0.83,
      },
      {
        companyRelationManager: { createWorksAtRelation },
        relationService: { queryRelations },
        observationRepo,
      }
    );

    expect(result.success).toBe(true);
    // Dedup read must include lifecycle-ended stints (is_current column 0) so an
    // already-ended stint at this company is not duplicated on approval.
    expect(queryRelations).toHaveBeenCalledWith(
      expect.objectContaining({
        from_entity_id: 'jane',
        relation_type: 'works_at',
        includeEnded: true,
      })
    );
    // The created relation carries the extraction confidence, not undefined.
    expect(createWorksAtRelation).toHaveBeenCalledTimes(1);
    expect(createWorksAtRelation.mock.calls[0][2].confidence).toBe(0.83);
  });

  it('dedupes against an ended stint at the same company + overlapping period (no duplicate create)', async () => {
    // An ended stint returned by the includeEnded read (its JSON dates survive
    // the endRelation column flip) must dedupe the approved conflict.
    const queryRelations = vi.fn().mockResolvedValue({
      data: [
        {
          to_entity_id: 'co-globex',
          properties: { start_date: '2021-01-01', end_date: '2021-12-31' },
        },
      ],
    });
    const createWorksAtRelation = vi.fn().mockResolvedValue({ id: 'rel-1' });

    const result = await applyEmploymentConflict(
      {
        kind: 'employment_conflict',
        contact_id: 'jane',
        extracted_company_id: 'co-globex',
        period_start: '2021',
        period_end: '2021',
      },
      {
        companyRelationManager: { createWorksAtRelation },
        relationService: { queryRelations },
        observationRepo: { create: vi.fn() },
      }
    );

    expect(result.success).toBe(true);
    expect(createWorksAtRelation).not.toHaveBeenCalled();
  });

  it('review #3: reads the valid_to COLUMN for an ended stint with no JSON end_date — a later, non-overlapping stint is NOT deduped', async () => {
    // Ended via endRelation: properties carries NO end_date; the real tenure end
    // lives only in the valid_to column (2020-12-31). A conflict for a LATER,
    // non-overlapping period (2022–2023) must be CREATED. BEFORE the fix the
    // stint read as open-ended (+infinity) and this genuine new stint was
    // silently swallowed as a duplicate.
    const queryRelations = vi.fn().mockResolvedValue({
      data: [
        {
          to_entity_id: 'co-globex',
          properties: { start_date: '2018-01-01', is_current: true },
          valid_to: '2020-12-31',
        },
      ],
    });
    const createWorksAtRelation = vi.fn().mockResolvedValue({ id: 'rel-2' });

    const result = await applyEmploymentConflict(
      {
        kind: 'employment_conflict',
        contact_id: 'jane',
        extracted_company_id: 'co-globex',
        period_start: '2022',
        period_end: '2023',
      },
      {
        companyRelationManager: { createWorksAtRelation },
        relationService: { queryRelations },
        observationRepo: { create: vi.fn() },
      }
    );

    expect(result.success).toBe(true);
    expect(createWorksAtRelation).toHaveBeenCalledTimes(1);
  });

  it('review #3: dedupes against an ended stint (valid_to column) when the approved period is WITHIN the real tenure', async () => {
    // Same ended stint (real end = valid_to 2020-12-31), but the conflict period
    // 2019 falls inside [2018, 2020] → still the same stint → no duplicate.
    const queryRelations = vi.fn().mockResolvedValue({
      data: [
        {
          to_entity_id: 'co-globex',
          properties: { start_date: '2018-01-01', is_current: true },
          valid_to: '2020-12-31',
        },
      ],
    });
    const createWorksAtRelation = vi.fn().mockResolvedValue({ id: 'rel-3' });

    const result = await applyEmploymentConflict(
      {
        kind: 'employment_conflict',
        contact_id: 'jane',
        extracted_company_id: 'co-globex',
        period_start: '2019',
        period_end: '2019',
      },
      {
        companyRelationManager: { createWorksAtRelation },
        relationService: { queryRelations },
        observationRepo: { create: vi.fn() },
      }
    );

    expect(result.success).toBe(true);
    expect(createWorksAtRelation).not.toHaveBeenCalled();
  });
});
