// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  EmailMetadataTagWorkflow,
  type EmailMetadataTagWorkflowDeps,
  type JobChangeHintEvaluatorLike,
} from '../../../../../src/services/kg/workflows/EmailMetadataTagWorkflow';
import { JobChangeHintService } from '../../../../../src/services/kg/workflows/JobChangeHintService';
import type { EmailHeaderEnvelope } from '../../../../../src/plugins/core/types';
import type {
  AISuggestion,
  AISuggestionRow,
  CreateSuggestionInput,
} from '../../../../../src/repositories/aiSuggestion/AISuggestion.types';

/**
 * Story 55.6 — the job-change hint runs in the SAME single Gmail pass as the
 * Epic-46 tag workflow. These tests prove the loop feeds the evaluator the
 * fromEmail-resolved contact ONLY (inbound-only), isolates evaluator errors
 * (best-effort), and coalesces duplicates 3 → 1 end-to-end.
 */

function envelope(
  overrides: Partial<EmailHeaderEnvelope> = {}
): EmailHeaderEnvelope {
  return {
    messageId: 'm1',
    internalDate: '2026-07-01T00:00:00.000Z',
    subject: 'no tag here',
    fromEmail: 'jane@newco.com',
    toEmails: ['me@myorg.com'],
    ccEmails: [],
    sourcePlugin: 'gmail',
    ...overrides,
  };
}

/** Records which (fromEmail-resolved) contactIds the workflow evaluates. */
class RecordingEvaluator implements JobChangeHintEvaluatorLike {
  readonly calls: Array<{ fromEmail: string; contactId: string }> = [];
  async evaluate(env: EmailHeaderEnvelope, contactId: string): Promise<void> {
    this.calls.push({ fromEmail: env.fromEmail, contactId });
  }
}

function baseDeps(
  resolveMap: Map<string, string | null>,
  jobChangeHintService: JobChangeHintEvaluatorLike
): EmailMetadataTagWorkflowDeps {
  return {
    db: {} as never,
    // No eligible tags — the pass runs purely for the job-change evaluator,
    // proving the single loop still iterates for 55.6.
    entityService: {
      getEntitiesByType: vi.fn(async () => ({ success: true, data: [] })),
    },
    contactResolver: {
      resolveContactIdByEmail: vi.fn(
        async (email: string) => resolveMap.get(email) ?? null
      ),
    },
    taggedWithChecker: { hasActiveTaggedWith: vi.fn(async () => false) },
    suggestionRepo: {
      create: vi.fn(async () => ({ id: 'unused' }) as AISuggestionRow),
      findWithOptions: vi.fn(async () => []),
    },
    jobChangeHintService,
  };
}

describe('EmailMetadataTagWorkflow — job-change hint pass (Story 55.6)', () => {
  let resolveMap: Map<string, string | null>;

  beforeEach(() => {
    resolveMap = new Map<string, string | null>([
      ['jane@newco.com', 'c-jane'],
      ['me@myorg.com', 'c-me'],
    ]);
  });

  it('evaluates the fromEmail-resolved contact (inbound-only), never a recipient-only one', async () => {
    const evaluator = new RecordingEvaluator();
    const wf = new EmailMetadataTagWorkflow(baseDeps(resolveMap, evaluator));

    await wf.runBatch([envelope()]);

    expect(evaluator.calls).toEqual([
      { fromEmail: 'jane@newco.com', contactId: 'c-jane' },
    ]);
    // 'c-me' (a recipient) is never evaluated.
    expect(evaluator.calls.some((c) => c.contactId === 'c-me')).toBe(false);
  });

  it('does not evaluate when the sender resolves to no contact', async () => {
    resolveMap = new Map<string, string | null>([['me@myorg.com', 'c-me']]);
    const evaluator = new RecordingEvaluator();
    const wf = new EmailMetadataTagWorkflow(baseDeps(resolveMap, evaluator));

    await wf.runBatch([envelope()]); // jane@newco.com resolves to null
    expect(evaluator.calls).toHaveLength(0);
  });

  it('is best-effort: an evaluator that throws does not abort the batch', async () => {
    const throwing: JobChangeHintEvaluatorLike = {
      evaluate: vi
        .fn()
        .mockRejectedValueOnce(new Error('transient'))
        .mockResolvedValue(undefined),
    };
    const wf = new EmailMetadataTagWorkflow(baseDeps(resolveMap, throwing));

    const stats = await wf.runBatch([
      envelope({ messageId: 'm-a', fromEmail: 'jane@newco.com' }),
      envelope({ messageId: 'm-b', fromEmail: 'jane@newco.com' }),
    ]);

    expect(stats.envelopesProcessed).toBe(2);
    expect(throwing.evaluate).toHaveBeenCalledTimes(2);
  });

  it('coalesces 3 emails from the same contact+domain into exactly ONE hint (end-to-end with the real service)', async () => {
    // A fake suggestion repo mirroring the real ON pending-scan coalescing:
    // create() appends a pending-shaped row so the next scan sees it.
    const pending: AISuggestion[] = [];
    const created: CreateSuggestionInput[] = [];
    const suggestionRepo = {
      create: vi.fn(async (input: CreateSuggestionInput) => {
        created.push(input);
        pending.push({
          id: `s-${created.length}`,
          suggestionType: input.suggestionType,
          payload: input.payload,
          confidence: input.confidence,
          status: 'pending',
          sourceContext: input.sourceContext,
          createdAt: '',
          updatedAt: '',
        });
        return { id: `s-${created.length}` } as AISuggestionRow;
      }),
      findWithOptions: vi.fn(async () => pending),
    };

    const realService = new JobChangeHintService({
      contextReader: {
        getContactJobContext: vi.fn(async () => ({
          current_company: 'OldCo',
          current_company_id: 'company-old',
          // company→domain anchor: OldCo's known domain; the test's inbound
          // sender domain contradicts it → a hint fires.
          employer_domains: ['oldco.com'],
        })),
      },
      suggestionRepo,
      suppression: { isSuppressed: () => false },
    });

    const deps = baseDeps(resolveMap, realService);
    deps.suggestionRepo = suggestionRepo;
    const wf = new EmailMetadataTagWorkflow(deps);

    await wf.runBatch([
      envelope({ messageId: 'm1' }),
      envelope({ messageId: 'm2' }),
      envelope({ messageId: 'm3' }),
    ]);

    expect(created).toHaveLength(1);
    expect(created[0].payload).toMatchObject({
      contact_id: 'c-jane',
      sender_domain: 'newco.com',
    });
  });
});
