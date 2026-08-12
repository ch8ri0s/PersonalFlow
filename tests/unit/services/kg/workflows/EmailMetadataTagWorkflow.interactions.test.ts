// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  EmailMetadataTagWorkflow,
  type EmailMetadataTagWorkflowDeps,
} from '../../../../../src/services/kg/workflows/EmailMetadataTagWorkflow';
import { MAX_INTERACTION_RECIPIENTS } from '../../../../../src/services/kg/workflows/email-metadata/interactionRecipientCap';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';
import type { EmailHeaderEnvelope } from '../../../../../src/plugins/core/types';
import type {
  RecordInteractionInput,
  InteractionRecorderLike,
} from '../../../../../src/repositories/ContactInteractionRepository.types';
import type {
  AISuggestion,
  AISuggestionRow,
  CreateSuggestionInput,
} from '../../../../../src/repositories/aiSuggestion/AISuggestion.types';

/**
 * A fake recorder that mirrors the real repo's ON CONFLICT DO NOTHING dedup by
 * keying rows on (contact_id, source, source_ref). Lets these workflow tests
 * prove end-to-end idempotency without a real DB.
 */
class FakeInteractionRecorder implements InteractionRecorderLike {
  readonly calls: RecordInteractionInput[] = [];
  private readonly rows = new Map<string, RecordInteractionInput>();

  recordInteraction(input: RecordInteractionInput): void {
    this.calls.push(input);
    const key = `${input.contact_id}|${input.source}|${input.source_ref}`;
    if (!this.rows.has(key)) this.rows.set(key, input);
  }

  get rowCount(): number {
    return this.rows.size;
  }

  contactsRecorded(): string[] {
    return [...this.rows.values()].map((r) => r.contact_id).sort();
  }
}

/**
 * A recorder that throws on its FIRST call (simulating a transient DB error),
 * then records normally. Proves the call site's best-effort isolation.
 */
class ThrowOnceRecorder implements InteractionRecorderLike {
  readonly calls: RecordInteractionInput[] = [];
  private readonly rows = new Map<string, RecordInteractionInput>();
  private threw = false;

  recordInteraction(input: RecordInteractionInput): void {
    this.calls.push(input);
    if (!this.threw) {
      this.threw = true;
      throw new Error('transient DB error');
    }
    const key = `${input.contact_id}|${input.source}|${input.source_ref}`;
    if (!this.rows.has(key)) this.rows.set(key, input);
  }

  get rowCount(): number {
    return this.rows.size;
  }

  contactsRecorded(): string[] {
    return [...this.rows.values()].map((r) => r.contact_id).sort();
  }
}

function tagEntity(id: string, name: string): Entity {
  return {
    id,
    type: 'Tag',
    name,
    properties: { name },
    confidence: 1,
    is_current: 1,
    deleted_at: null,
  };
}

function envelope(
  overrides: Partial<EmailHeaderEnvelope> = {}
): EmailHeaderEnvelope {
  return {
    messageId: 'm1',
    internalDate: '2026-06-01T00:00:00.000Z',
    subject: 'no tag here',
    fromEmail: 'alice@acme.com',
    toEmails: ['bob@acme.com'],
    ccEmails: [],
    sourcePlugin: 'gmail',
    ...overrides,
  };
}

function makeDeps(
  tags: Entity[],
  recorder: InteractionRecorderLike | undefined,
  resolveMap: Map<string, string | null>
): EmailMetadataTagWorkflowDeps {
  const pending: AISuggestion[] = [];
  const created: CreateSuggestionInput[] = [];
  return {
    db: {} as never,
    entityService: {
      getEntitiesByType: vi.fn(async () => ({ success: true, data: tags })),
    },
    contactResolver: {
      resolveContactIdByEmail: vi.fn(
        async (email: string) => resolveMap.get(email) ?? null
      ),
    },
    taggedWithChecker: {
      hasActiveTaggedWith: vi.fn(async () => false),
    },
    suggestionRepo: {
      create: vi.fn(async (input: CreateSuggestionInput) => {
        created.push(input);
        return { id: `s-${created.length}` } as AISuggestionRow;
      }),
      findWithOptions: vi.fn(async () => pending),
    },
    interactionRepo: recorder,
  };
}

describe('EmailMetadataTagWorkflow — interaction recording (Story 55.4)', () => {
  let recorder: FakeInteractionRecorder;
  let resolveMap: Map<string, string | null>;

  beforeEach(() => {
    recorder = new FakeInteractionRecorder();
    resolveMap = new Map<string, string | null>([
      ['alice@acme.com', 'c-alice'],
      ['bob@acme.com', 'c-bob'],
      ['carol@acme.com', 'c-carol'],
    ]);
  });

  it('records a gmail/email interaction for each resolved contact, regardless of tag match', async () => {
    // No tag matches "no tag here" — interactions must still be recorded.
    const wf = new EmailMetadataTagWorkflow(
      makeDeps([tagEntity('t-x', 'Nonmatching')], recorder, resolveMap)
    );
    await wf.runBatch([envelope()]);

    expect(recorder.rowCount).toBe(2);
    expect(recorder.contactsRecorded()).toEqual(['c-alice', 'c-bob']);
    for (const call of recorder.calls) {
      expect(call).toMatchObject({
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: '2026-06-01T00:00:00.000Z',
        source_ref: 'm1',
      });
    }
  });

  it('records interactions even when the user has zero eligible tags (single-pass, still iterates)', async () => {
    const wf = new EmailMetadataTagWorkflow(makeDeps([], recorder, resolveMap));
    await wf.runBatch([envelope()]);
    expect(recorder.rowCount).toBe(2);
    expect(recorder.contactsRecorded()).toEqual(['c-alice', 'c-bob']);
  });

  it('counts both inbound (from) and outbound (to+cc) and dedupes a contact appearing on both sides', async () => {
    const wf = new EmailMetadataTagWorkflow(
      makeDeps([tagEntity('t-x', 'Nonmatching')], recorder, resolveMap)
    );
    // alice is both sender and cc — should be recorded once for this message.
    await wf.runBatch([
      envelope({
        fromEmail: 'alice@acme.com',
        toEmails: ['bob@acme.com'],
        ccEmails: ['alice@acme.com', 'carol@acme.com'],
      }),
    ]);
    expect(recorder.contactsRecorded()).toEqual([
      'c-alice',
      'c-bob',
      'c-carol',
    ]);
    // alice appears once despite being on both from and cc.
    expect(
      recorder.calls.filter((c) => c.contact_id === 'c-alice')
    ).toHaveLength(1);
  });

  it('writes nothing for an unknown email (no orphan rows)', async () => {
    resolveMap = new Map<string, string | null>(); // nothing resolves
    const wf = new EmailMetadataTagWorkflow(
      makeDeps([tagEntity('t-x', 'Nonmatching')], recorder, resolveMap)
    );
    await wf.runBatch([envelope()]);
    expect(recorder.rowCount).toBe(0);
    expect(recorder.calls).toHaveLength(0);
  });

  it('skips a bulk-recipient message above the recipient cap (mass-mail guard)', async () => {
    const many = Array.from(
      { length: MAX_INTERACTION_RECIPIENTS + 1 },
      (_v, i) => `person${i}@acme.com`
    );
    for (const e of many) resolveMap.set(e, `c-${e}`);
    const wf = new EmailMetadataTagWorkflow(
      makeDeps([tagEntity('t-x', 'Nonmatching')], recorder, resolveMap)
    );
    await wf.runBatch([envelope({ toEmails: many, ccEmails: [] })]);
    expect(recorder.rowCount).toBe(0);
  });

  it('records a message exactly AT the recipient cap (boundary is inclusive)', async () => {
    const many = Array.from(
      { length: MAX_INTERACTION_RECIPIENTS },
      (_v, i) => `person${i}@acme.com`
    );
    for (const e of many) resolveMap.set(e, `c-${e}`);
    const wf = new EmailMetadataTagWorkflow(
      makeDeps([tagEntity('t-x', 'Nonmatching')], recorder, resolveMap)
    );
    await wf.runBatch([
      envelope({ fromEmail: '', toEmails: many, ccEmails: [] }),
    ]);
    expect(recorder.rowCount).toBe(MAX_INTERACTION_RECIPIENTS);
  });

  it('is idempotent across an overlapping re-scan: same message twice → one row per contact, timestamp unchanged', async () => {
    const wf = new EmailMetadataTagWorkflow(
      makeDeps([tagEntity('t-x', 'Nonmatching')], recorder, resolveMap)
    );
    const env = envelope();
    await wf.runBatch([env]);
    await wf.runBatch([env]); // overlapping window re-scan
    expect(recorder.rowCount).toBe(2); // still just alice + bob

    // The dedup only works because the re-scan repeats the IDENTICAL natural
    // key (contact_id, source, source_ref) — if any component drifted between
    // runs (e.g. a regenerated ref), every re-scan would insert new rows.
    const keyOf = (c: (typeof recorder.calls)[number]) =>
      `${c.contact_id}|${c.source}|${c.source_ref}`;
    expect(recorder.calls).toHaveLength(4); // 2 contacts × 2 runs
    const firstRunKeys = recorder.calls.slice(0, 2).map(keyOf).sort();
    const secondRunKeys = recorder.calls.slice(2).map(keyOf).sort();
    expect(firstRunKeys).toEqual([
      'c-alice|gmail|m1',
      'c-bob|gmail|m1',
    ]);
    expect(secondRunKeys).toEqual(firstRunKeys);
  });

  it('best-effort: a recordInteraction that throws does not abort the batch — remaining messages still recorded', async () => {
    const throwing = new ThrowOnceRecorder();
    const wf = new EmailMetadataTagWorkflow(
      makeDeps([tagEntity('t-x', 'Nonmatching')], throwing, resolveMap)
    );
    // Two single-recipient messages; the first recordInteraction call throws.
    await expect(
      wf.runBatch([
        envelope({
          messageId: 'm-a',
          fromEmail: 'alice@acme.com',
          toEmails: [],
          ccEmails: [],
        }),
        envelope({
          messageId: 'm-b',
          fromEmail: 'bob@acme.com',
          toEmails: [],
          ccEmails: [],
        }),
      ])
    ).resolves.toBeDefined();

    // Both interactions were attempted; the first threw (and was swallowed),
    // the batch continued, and the second message's contact still recorded.
    expect(throwing.calls).toHaveLength(2);
    expect(throwing.rowCount).toBe(1);
    expect(throwing.contactsRecorded()).toEqual(['c-bob']);
  });

  it('records nothing when no interaction store is wired (tag-only legacy behavior)', async () => {
    const wf = new EmailMetadataTagWorkflow(
      makeDeps([tagEntity('t-x', 'Nonmatching')], undefined, resolveMap)
    );
    const stats = await wf.runBatch([envelope()]);
    expect(stats.envelopesProcessed).toBe(1);
    // No throw, no recorder — purely the pre-55.4 path.
  });
});
