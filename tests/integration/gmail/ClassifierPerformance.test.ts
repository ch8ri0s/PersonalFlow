/**
 * Story 5.13 — performance / latency tests for the two-stage Gmail sender
 * classifier wired into `GmailScanService`.
 *
 * AC8: Stage-1 latency <1ms per sender on M-series MacBook hardware.
 * AC9: A synthetic 1000-message scan completes in
 *        - <60s with stage 1 only
 *        - <120s with stage 2 enabled (≤10% ambiguity)
 *
 * Both budgets are generous to absorb dev-machine variance. Real Gmail API
 * calls are stubbed via `vi.mock` so the latency we measure is purely the
 * classifier + extractor pipeline. The stage-2 LLM call is mocked with a
 * synthetic ~50ms latency to mimic Gemma 3 1B on a fast local box; the LLM
 * cap (100 calls) keeps total stage-2 time bounded.
 *
 * NOTE: gated with `it.skipIf(process.env.CI)` because CI machines are too
 * variable for hard latency budgets. The story spec budgets are explicitly
 * for M-series MacBook hardware — running these on shared CI runners would
 * either pad the bars to meaninglessness or flake.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ContactClassifier,
  type LlmFallbackFn,
} from '../../../src/services/kg/integrations/ContactClassifier';
import {
  senderFixtures,
  type SenderFixture,
} from '../../fixtures/gmail-senders';
import type {
  GmailMessageMetadata,
  GmailHeader,
  ScanProgress,
} from '../../../src/plugins/gmail/services/GmailScanService.types';

// ---------------------------------------------------------------------------
// vi.mock for the Gmail API surface — must be at module-top so the scan code
// imports the mocked symbols.
// ---------------------------------------------------------------------------
// `since` filtering is client-side only — keep `selectMessagesAfter` (and any
// other export) real via importOriginal so this mock can't drift out of sync
// with gmailApiClient's export surface again.
vi.mock(
  '../../../src/plugins/gmail/services/gmailApiClient',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../../src/plugins/gmail/services/gmailApiClient')
      >();
    return {
      ...actual,
      fetchMessageList: vi.fn(),
      fetchBatchMetadata: vi.fn(),
      isRateLimitError: () => false,
      isAuthError: () => false,
    };
  }
);

// Pull the mocked symbols *after* vi.mock above so we can program them.
import {
  fetchMessageList,
  fetchBatchMetadata,
} from '../../../src/plugins/gmail/services/gmailApiClient';
import { GmailScanService } from '../../../src/plugins/gmail/services/GmailScanService';
import { GMAIL_LLM_CALL_CAP } from '../../../src/plugins/gmail/services/GmailScanService.types';

const fetchMessageListMock = vi.mocked(fetchMessageList);
const fetchBatchMetadataMock = vi.mocked(fetchBatchMetadata);

// ---------------------------------------------------------------------------
// Helpers — synthesize a 1000-message Gmail metadata corpus by sampling from
// the labelled fixture set with category proportions matching real inboxes.
// ---------------------------------------------------------------------------

function buildMessage(
  index: number,
  fixture: SenderFixture
): GmailMessageMetadata {
  const headers: GmailHeader[] = [
    {
      name: 'From',
      value: fixture.displayName
        ? `${fixture.displayName} <${fixture.email}>`
        : fixture.email,
    },
    { name: 'To', value: 'me@example.com' },
    { name: 'Date', value: new Date(2025, 0, 1, 10, index % 60).toUTCString() },
  ];
  if (fixture.headers) {
    for (const [k, v] of Object.entries(fixture.headers)) {
      // Convert lower-cased keys back to the canonical case Gmail returns.
      const canonical = k
        .split('-')
        .map((seg) => seg.charAt(0).toUpperCase() + seg.slice(1))
        .join('-');
      headers.push({ name: canonical, value: v });
    }
  }
  return {
    id: `msg-${index}`,
    thread_id: `thread-${index}`,
    headers,
    internal_date: String(Date.UTC(2025, 0, 1, 10, index % 60)),
  };
}

function synthesize1000(): GmailMessageMetadata[] {
  // Match real-inbox-ish proportions: ~40% noise, ~60% humans, with each
  // sender appearing in 1-3 messages so the per-scan cache exercises hits.
  const messages: GmailMessageMetadata[] = [];
  // Cycle through fixtures to fill 1000 messages — repeat senders to exercise
  // the per-scan classification cache (which is the realistic hot path).
  let i = 0;
  while (messages.length < 1000) {
    const fixture = senderFixtures[i % senderFixtures.length];
    const repeats = (i % 3) + 1; // 1..3
    for (let r = 0; r < repeats && messages.length < 1000; r++) {
      messages.push(buildMessage(messages.length, fixture));
    }
    i++;
  }
  return messages;
}

interface MinimalEntityService {
  queryEntities: ReturnType<typeof vi.fn>;
  getEntity: ReturnType<typeof vi.fn>;
}

function buildMockEntityService(): MinimalEntityService {
  const integration = {
    id: 'integration-123',
    type: 'Integration',
    properties: {
      provider: 'gmail',
      status: 'connected',
      user_email: 'me@example.com',
    },
  };
  return {
    queryEntities: vi.fn(async () => ({
      success: true,
      data: { entities: [integration], total: 1, has_more: false },
    })),
    getEntity: vi.fn(async () => ({ success: true, data: integration })),
  };
}

interface MinimalGmailService {
  getValidAccessToken: ReturnType<typeof vi.fn>;
}

function buildMockGmailService(): MinimalGmailService {
  return {
    getValidAccessToken: vi.fn(async () => ({
      success: true,
      data: 'fake-access-token',
    })),
  };
}

interface MinimalTransformersService {
  classifySenderWithLLM: ReturnType<typeof vi.fn>;
}

function buildMockTransformersService(
  latencyMs = 50
): MinimalTransformersService {
  return {
    classifySenderWithLLM: vi.fn(async (input: { email: string }) => {
      // Simulate LLM call latency.
      await new Promise((res) => setTimeout(res, latencyMs));
      const fixture = senderFixtures.find(
        (f) => f.email.toLowerCase() === input.email.toLowerCase()
      );
      return {
        success: true,
        data: {
          classification: fixture?.expected ?? 'business_contact',
          confidence: 0.9,
        },
      };
    }),
  };
}

async function runScanToCompletion(
  service: GmailScanService,
  options?: { max_emails?: number }
): Promise<ScanProgress> {
  let lastProgress: ScanProgress | null = null;
  service.onProgress((p) => {
    lastProgress = p;
  });

  const startResult = await service.startScan(options);
  expect(startResult.success).toBe(true);

  // Wait until status leaves 'scanning'. The scan executes in the background
  // (executeScan is fire-and-forget on startScan).
  const deadline = Date.now() + 180_000; // 3min hard wait deadline (test will fail on perf assert before this)
  while (Date.now() < deadline) {
    const progress = service.getProgress();
    if (progress.success && progress.data) {
      lastProgress = progress.data;
      if (
        progress.data.status === 'completed' ||
        progress.data.status === 'cancelled' ||
        progress.data.status === 'error'
      ) {
        return progress.data;
      }
    }
    await new Promise((res) => setImmediate(res));
  }
  throw new Error('Scan never completed before deadline');
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Stage-1 latency (sync classify, 200 calls)', () => {
  it('avg latency < 1ms per call', () => {
    const classifier = new ContactClassifier();
    const iterations = senderFixtures.length;

    // Warm up to amortize JIT.
    for (let i = 0; i < 50; i++) {
      classifier.classify(
        senderFixtures[i % iterations].email,
        senderFixtures[i % iterations].displayName,
        senderFixtures[i % iterations].headers
      );
    }

    const start = performance.now();
    for (const f of senderFixtures) {
      classifier.classify(f.email, f.displayName, f.headers);
    }
    const elapsed = performance.now() - start;
    const avgMs = elapsed / iterations;

    // eslint-disable-next-line no-console -- diagnostic
    console.log(
      `[Stage-1 latency] ${iterations} calls in ${elapsed.toFixed(2)}ms — ` +
        `avg ${avgMs.toFixed(4)}ms/call`
    );
    expect(avgMs).toBeLessThan(1);
  });
});

describe.skipIf(process.env.CI)('Synthetic 1000-message scan perf', () => {
  let entityService: MinimalEntityService;
  let gmailService: MinimalGmailService;
  let messages: GmailMessageMetadata[];

  beforeEach(() => {
    messages = synthesize1000();
    entityService = buildMockEntityService();
    gmailService = buildMockGmailService();

    // First call (initializeScanProgress) → empty list, just the count.
    // Subsequent calls (processAllMessages) → return the synthetic IDs.
    let listCallCount = 0;
    fetchMessageListMock.mockImplementation(async () => {
      listCallCount++;
      if (listCallCount === 1) {
        return {
          messages: [{ id: 'count-stub', threadId: 't' }],
          resultSizeEstimate: messages.length,
        };
      }
      // Return all messages in one page (next-page is undefined → loop exits).
      return {
        messages: messages.map((m) => ({
          id: m.id,
          threadId: m.thread_id,
        })),
        nextPageToken: undefined,
        resultSizeEstimate: messages.length,
      };
    });

    fetchBatchMetadataMock.mockImplementation(async (_token, ids) =>
      ids
        .map((id) => messages.find((m) => m.id === id))
        .filter((m): m is GmailMessageMetadata => Boolean(m))
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('stage-1-only: 1000 messages complete in < 60s', async () => {
    const service = new GmailScanService(
      gmailService as never,
      entityService as never
    );

    const start = performance.now();
    const finalProgress = await runScanToCompletion(service);
    const elapsedMs = performance.now() - start;

    // eslint-disable-next-line no-console -- diagnostic
    console.log(
      `[Stage-1 scan] 1000 messages in ${(elapsedMs / 1000).toFixed(2)}s — ` +
        `discovered=${finalProgress.discovered_contacts}, ` +
        `noise_filtered=${finalProgress.noise_filtered ?? 0}, ` +
        `llm_calls=${finalProgress.llm_calls_made ?? 0}`
    );

    expect(finalProgress.status).toBe('completed');
    expect(finalProgress.scanned_emails).toBe(1000);
    expect(finalProgress.llm_calls_made ?? 0).toBe(0);
    expect(elapsedMs).toBeLessThan(60_000);
  }, 90_000);

  it('stage-1+2: 1000 messages complete in < 120s with LLM wired (≤10% ambiguity)', async () => {
    const service = new GmailScanService(
      gmailService as never,
      entityService as never
    );
    const transformers = buildMockTransformersService(50);
    service.setLlmFallback(transformers as never);

    const start = performance.now();
    const finalProgress = await runScanToCompletion(service);
    const elapsedMs = performance.now() - start;

    // eslint-disable-next-line no-console -- diagnostic
    console.log(
      `[Stage-1+2 scan] 1000 messages in ${(elapsedMs / 1000).toFixed(2)}s — ` +
        `discovered=${finalProgress.discovered_contacts}, ` +
        `noise_filtered=${finalProgress.noise_filtered ?? 0}, ` +
        `llm_calls=${finalProgress.llm_calls_made ?? 0}, ` +
        `cache_hits=${finalProgress.llm_cache_hits ?? 0}`
    );

    expect(finalProgress.status).toBe('completed');
    expect(finalProgress.scanned_emails).toBe(1000);
    // LLM cap holds.
    expect(finalProgress.llm_calls_made ?? 0).toBeLessThanOrEqual(
      GMAIL_LLM_CALL_CAP
    );
    // ≤10% ambiguity assumption: classifier should call LLM for at most
    // ~ambiguous-fixture-count unique senders.
    expect(finalProgress.llm_calls_made ?? 0).toBeLessThanOrEqual(
      senderFixtures.filter((f) => f.category === 'ambiguous').length
    );
    expect(elapsedMs).toBeLessThan(120_000);
  }, 180_000);
});

// ---------------------------------------------------------------------------
// LLM-fallback unit perf — runs everywhere (no GmailScanService machinery).
// ---------------------------------------------------------------------------
describe('Classifier with mocked LLM fallback (unit-level perf)', () => {
  it('classifyWithFallback completes corpus in <2s with synthetic LLM latency', async () => {
    const llmFallback: LlmFallbackFn = async (input) => {
      await new Promise((r) => setTimeout(r, 5));
      const f = senderFixtures.find(
        (x) => x.email.toLowerCase() === input.email.toLowerCase()
      );
      return {
        classification: f?.expected ?? 'business_contact',
        confidence: 0.9,
      };
    };
    const classifier = new ContactClassifier({ llmFallback });

    const start = performance.now();
    for (const f of senderFixtures) {
      await classifier.classifyWithFallback(
        f.email,
        { displayName: f.displayName },
        f.headers
      );
    }
    const elapsedMs = performance.now() - start;

    // eslint-disable-next-line no-console -- diagnostic
    console.log(
      `[Stage-1+2 classifier] ${senderFixtures.length} fixtures in ` +
        `${elapsedMs.toFixed(2)}ms (~5ms LLM stub)`
    );
    expect(elapsedMs).toBeLessThan(2000);
  });
});
