/**
 * Tests for ContactSuggestionPipeline
 *
 * Verifies source-agnostic classify → parse → score → create pipeline.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { logger_debug } = vi.hoisted(() => ({ logger_debug: vi.fn() }));
vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    debug: logger_debug,
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));
import { ContactSuggestionPipeline } from '../../../../../src/services/kg/integrations/ContactSuggestionPipeline';
import type { DiscoveredContact } from '../../../../../src/services/kg/integrations/GmailScanService.types';
import {
  CONSENT_REQUIRED_CODE,
  ConsentGatedError,
} from '../../../../../src/services/kg/privacy/consentInterlock';

function createMockSuggestionRepo() {
  return {
    create: vi.fn().mockResolvedValue({ id: 'new-id' }),
    findWithOptions: vi.fn().mockResolvedValue([]),
  };
}

function makeContact(
  overrides: Partial<DiscoveredContact> = {}
): DiscoveredContact {
  return {
    email: 'john@company.com',
    name: 'John Doe',
    first_seen_at: '2025-01-01T00:00:00Z',
    last_seen_at: '2025-02-01T00:00:00Z',
    occurrence_count: 5,
    ...overrides,
  };
}

describe('ContactSuggestionPipeline', () => {
  let pipeline: ContactSuggestionPipeline;
  let repo: ReturnType<typeof createMockSuggestionRepo>;

  beforeEach(() => {
    pipeline = new ContactSuggestionPipeline();
    repo = createMockSuggestionRepo();
  });

  describe('processDiscoveredContacts()', () => {
    // DW-280 — a consent refusal that stops the pipeline reaches the activity.
    it.each([
      [
        'a consent refusal',
        new ConsentGatedError(CONSENT_REQUIRED_CODE, 'Consent required'),
        CONSENT_REQUIRED_CODE,
      ],
      ['any other error', new Error('pipeline crashed'), undefined],
    ])(
      'fails the activity with the code for %s',
      async (_label, error, expectedCode) => {
        const registry = {
          registerActivity: vi.fn().mockReturnValue({ id: 'act-1' }),
          // The first call (stage Classify) is the registration; the batch
          // progress update is where the failure surfaces.
          updateActivity: vi
            .fn()
            .mockImplementationOnce(() => undefined)
            .mockImplementation(() => {
              throw error;
            }),
          completeActivity: vi.fn(),
          failActivity: vi.fn(),
        };
        pipeline.setActivityRegistry(registry as any);

        await expect(
          pipeline.processDiscoveredContacts(
            [makeContact()],
            repo as any,
            'gmail_scan'
          )
        ).rejects.toBe(error);
        expect(registry.failActivity).toHaveBeenCalledWith(
          'act-1',
          error.message,
          expectedCode
        );
      }
    );

    it('returns error when contacts array is empty', async () => {
      const result = await pipeline.processDiscoveredContacts(
        [],
        repo as any,
        'gmail_scan'
      );
      expect(result.success).toBe(false);
      expect(result.error).toBe('No discovered contacts available');
    });

    it('creates suggestions for valid contacts', async () => {
      const contacts = [
        makeContact({ email: 'alice@corp.com', name: 'Alice Smith' }),
        makeContact({ email: 'bob@company.com', name: 'Bob Jones' }),
      ];

      const result = await pipeline.processDiscoveredContacts(
        contacts,
        repo as any,
        'gmail_scan'
      );

      expect(result.success).toBe(true);
      expect(result.data?.total_discovered).toBe(2);
      expect(result.data?.suggestions_created).toBe(2);
      expect(result.data?.noise_filtered).toBe(0);
      expect(result.data?.duplicates_skipped).toBe(0);
      expect(repo.create).toHaveBeenCalledTimes(2);
    });

    it('uses the provided sourceContext', async () => {
      const contacts = [makeContact()];

      await pipeline.processDiscoveredContacts(
        contacts,
        repo as any,
        'outlook_scan'
      );

      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ sourceContext: 'outlook_scan' })
      );
    });

    it('skips contacts that already have pending suggestions', async () => {
      repo.findWithOptions.mockResolvedValue([
        { id: 's1', payload: { email: 'alice@corp.com' }, status: 'pending' },
      ]);

      const contacts = [
        makeContact({ email: 'alice@corp.com', name: 'Alice Smith' }),
        makeContact({ email: 'bob@company.com', name: 'Bob Jones' }),
      ];

      const result = await pipeline.processDiscoveredContacts(
        contacts,
        repo as any,
        'gmail_scan'
      );

      expect(result.data?.suggestions_created).toBe(1);
      expect(result.data?.duplicates_skipped).toBe(1);
    });

    it('filters noise contacts via ContactClassifier', async () => {
      const contacts = [
        makeContact({ email: 'noreply@system.com', name: '' }),
        makeContact({ email: 'newsletter@marketing.com', name: '' }),
        makeContact({ email: 'real.person@company.com', name: 'Real Person' }),
      ];

      const result = await pipeline.processDiscoveredContacts(
        contacts,
        repo as any,
        'gmail_scan'
      );

      expect(result.data?.suggestions_created).toBe(1);
      expect(result.data?.noise_filtered).toBe(2);
    });

    it('handles mixed contacts correctly (some noise, some duplicates, some valid)', async () => {
      repo.findWithOptions.mockResolvedValue([
        {
          id: 's1',
          payload: { email: 'existing@company.com' },
          status: 'pending',
        },
      ]);

      const contacts = [
        makeContact({
          email: 'existing@company.com',
          name: 'Existing Contact',
        }),
        makeContact({ email: 'newsletter@bulk.com', name: '' }),
        makeContact({ email: 'valid@business.com', name: 'Valid Person' }),
      ];

      const result = await pipeline.processDiscoveredContacts(
        contacts,
        repo as any,
        'gmail_scan'
      );

      expect(result.data?.total_discovered).toBe(3);
      expect(result.data?.duplicates_skipped).toBe(1);
      expect(result.data?.noise_filtered).toBe(1);
      expect(result.data?.suggestions_created).toBe(1);
    });

    it('handles suggestion repo create failures gracefully', async () => {
      repo.create
        .mockRejectedValueOnce(new Error('UNIQUE constraint violated'))
        .mockResolvedValueOnce({ id: 'ok' });

      const contacts = [
        makeContact({ email: 'fail@example.com', name: 'Fail' }),
        makeContact({ email: 'ok@example.com', name: 'OK' }),
      ];

      const result = await pipeline.processDiscoveredContacts(
        contacts,
        repo as any,
        'gmail_scan'
      );

      expect(result.data?.suggestions_created).toBe(1);
    });

    it('handles findWithOptions failure gracefully (proceeds without dedup)', async () => {
      repo.findWithOptions.mockRejectedValue(new Error('DB error'));

      const contacts = [makeContact()];

      const result = await pipeline.processDiscoveredContacts(
        contacts,
        repo as any,
        'gmail_scan'
      );

      expect(result.success).toBe(true);
      expect(result.data?.suggestions_created).toBe(1);
    });

    it('dedup comparison is case-insensitive', async () => {
      repo.findWithOptions.mockResolvedValue([
        { id: 's1', payload: { email: 'Alice@Corp.COM' }, status: 'pending' },
      ]);

      const contacts = [
        makeContact({ email: 'alice@corp.com', name: 'Alice' }),
      ];

      const result = await pipeline.processDiscoveredContacts(
        contacts,
        repo as any,
        'gmail_scan'
      );

      expect(result.data?.duplicates_skipped).toBe(1);
      expect(result.data?.suggestions_created).toBe(0);
    });

    it('includes parsed name and classification in suggestion payload', async () => {
      const contacts = [
        makeContact({ email: 'jane.doe@corporate.com', name: 'Jane Doe' }),
      ];

      await pipeline.processDiscoveredContacts(
        contacts,
        repo as any,
        'gmail_scan'
      );

      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          suggestionType: 'contact',
          sourceContext: 'gmail_scan',
          payload: expect.objectContaining({
            email: 'jane.doe@corporate.com',
            first_name: 'Jane',
            last_name: 'Doe',
            classification: 'business_contact',
          }),
          confidence: expect.any(Number),
        })
      );
    });

    it('processes more than one batch of contacts', async () => {
      // Create 75 contacts (exceeds BATCH_SIZE of 50)
      const contacts = Array.from({ length: 75 }, (_, i) =>
        makeContact({ email: `user${i}@company.com`, name: `User ${i}` })
      );

      const result = await pipeline.processDiscoveredContacts(
        contacts,
        repo as any,
        'csv_import'
      );

      expect(result.data?.total_discovered).toBe(75);
      expect(result.data?.suggestions_created).toBe(75);
      expect(repo.create).toHaveBeenCalledTimes(75);
    });
  });

  // Story 77.1 (AD-24): a dispatcher-routed agent proposal.
  describe('agent proposals (provenance stamp)', () => {
    const provenance = {
      host_id: 'claude-code',
      session_id: 'sess-1',
      tool: 'propose-contact',
      origin: 'user_request' as const,
      at: '2026-11-26T10:00:00.000Z',
    };

    function agentRepo(created: { id: string } | null = { id: 'sug-a' }) {
      return {
        ...createMockSuggestionRepo(),
        createWithinPendingCap: vi.fn().mockResolvedValue(created),
      };
    }

    it('stamps provenance, stores the fixed confidence and keeps the score as agent_confidence', async () => {
      const capped = agentRepo();
      const result = await pipeline.processDiscoveredContacts(
        [makeContact({ email: 'ada@corp.com', name: 'Ada Lovelace' })],
        capped as any,
        'agent:claude-code',
        { provenance }
      );

      expect(capped.create).not.toHaveBeenCalled();
      const [input, cap] = capped.createWithinPendingCap.mock.calls[0];
      expect(cap).toEqual({
        sourceContext: 'agent:claude-code',
        sessionId: 'sess-1',
        // Story 77.3: the cap matches the batch limit.
        limit: 500,
      });
      expect(input.confidence).toBe(0.5);
      expect(input.sourceContext).toBe('agent:claude-code');
      expect(input.payload.provenance).toEqual(provenance);
      expect(typeof input.payload.agent_confidence).toBe('number');
      expect(result.data).toMatchObject({
        suggestions_created: 1,
        pending_cap_refused: 0,
        suggestion_ids: ['sug-a'],
      });
    });

    it('counts a capped create that wrote nothing as pending_cap_refused', async () => {
      const capped = agentRepo(null);
      const result = await pipeline.processDiscoveredContacts(
        [makeContact({ email: 'ada@corp.com' })],
        capped as any,
        'agent:claude-code',
        { provenance }
      );
      expect(result.data).toMatchObject({
        suggestions_created: 0,
        pending_cap_refused: 1,
        suggestion_ids: [],
      });
    });

    it('leaves non-agent sources unstamped, scored and uncapped', async () => {
      await pipeline.processDiscoveredContacts(
        [makeContact({ email: 'ada@corp.com' })],
        repo as any,
        'gmail_scan'
      );
      const [input] = repo.create.mock.calls[0];
      expect(input.payload.provenance).toBeUndefined();
      expect(input.payload.agent_confidence).toBeUndefined();
      expect(input.confidence).not.toBe(undefined);
    });
  });

  // Story 77.2: the near-duplicate flag is an entity id in the payload.
  describe('possible duplicate flag', () => {
    it('copies possible_duplicate_of into the payload as an id only', async () => {
      await pipeline.processDiscoveredContacts(
        [
          makeContact({
            email: 'jon@corp.com',
            possible_duplicate_of: 'c-john',
          }),
        ],
        repo as any,
        'mcp-agent'
      );
      const [input] = repo.create.mock.calls[0];
      expect(input.payload.possible_duplicate_of).toBe('c-john');
    });

    it('omits the key when the person is not flagged', async () => {
      await pipeline.processDiscoveredContacts(
        [makeContact({ email: 'jon@corp.com' })],
        repo as any,
        'mcp-agent'
      );
      const [input] = repo.create.mock.calls[0];
      expect(input.payload).not.toHaveProperty('possible_duplicate_of');
    });

    it('logs a failed create without the raw address', async () => {
      logger_debug.mockClear();
      repo.create.mockRejectedValueOnce(new Error('db locked'));
      await pipeline.processDiscoveredContacts(
        [makeContact({ email: 'jon.smith@corp.com' })],
        repo as any,
        'mcp-agent'
      );
      const logged = JSON.stringify(logger_debug.mock.calls);
      expect(logged).not.toContain('jon.smith@corp.com');
      expect(logged).toContain('j***@corp.com');
    });
  });

  // Story 77.3: per-item outcomes aligned to the input; a prefetched set.
  describe('per-item outcomes and a prefetched dedup set', () => {
    it('reports one outcome per input contact, in input order', async () => {
      repo.findWithOptions.mockImplementation(async (opts: any) =>
        opts.status === 'dismissed'
          ? [{ payload: { email: 'gone@corp.com' } }]
          : []
      );
      repo.create
        .mockResolvedValueOnce({ id: 'sug-1' })
        .mockRejectedValueOnce(new Error('db locked'));
      const result = await pipeline.processDiscoveredContacts(
        [
          makeContact({ email: 'ada@corp.com' }),
          makeContact({ email: 'gone@corp.com' }),
          makeContact({ email: 'noreply@corp.com', name: undefined }),
          makeContact({ email: 'bob@corp.com' }),
        ],
        repo as any,
        'gmail_scan'
      );

      expect(result.data?.outcomes).toEqual([
        { status: 'created', suggestion_id: 'sug-1' },
        { status: 'duplicate' },
        { status: 'noise' },
        { status: 'failed' },
      ]);
    });

    it('reports a capped agent create as pending_cap', async () => {
      const capped = {
        ...createMockSuggestionRepo(),
        createWithinPendingCap: vi.fn().mockResolvedValue(null),
      };
      const result = await pipeline.processDiscoveredContacts(
        [makeContact({ email: 'ada@corp.com' })],
        capped as any,
        'agent:claude-code',
        {
          provenance: {
            host_id: 'claude-code',
            session_id: 's',
            tool: 'propose-batch',
            origin: 'host_connector',
            at: '2026-11-27T00:00:00.000Z',
          },
        }
      );
      expect(result.data?.outcomes).toEqual([{ status: 'pending_cap' }]);
    });

    it('uses a prefetched set instead of scanning', async () => {
      const result = await pipeline.processDiscoveredContacts(
        [
          makeContact({ email: 'ada@corp.com' }),
          makeContact({ email: 'Known@Corp.com' }),
        ],
        repo as any,
        'mcp-agent',
        undefined,
        { existing: new Set(['known@corp.com']) }
      );

      expect(repo.findWithOptions).not.toHaveBeenCalled();
      expect(result.data).toMatchObject({
        suggestions_created: 1,
        duplicates_skipped: 1,
      });
      expect(result.data?.outcomes?.[1]).toEqual({ status: 'duplicate' });
    });
  });
});
