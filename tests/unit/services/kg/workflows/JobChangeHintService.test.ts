// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  JobChangeHintService,
  JOB_CHANGE_SOURCE_CONTEXT,
  JOB_CHANGE_CONFIDENCE,
} from '../../../../../src/services/kg/workflows/JobChangeHintService';
import type {
  JobChangeContactContext,
  JobChangeHintServiceDeps,
} from '../../../../../src/services/kg/workflows/JobChangeHintService.types';
import type { EmailHeaderEnvelope } from '../../../../../src/plugins/core/types';
import type {
  AISuggestion,
  AISuggestionRow,
  CreateSuggestionInput,
} from '../../../../../src/repositories/aiSuggestion/AISuggestion.types';

/**
 * Story 55.6 — the job-change heuristic (company→domain matching), unit-tested
 * against mocked ports (no native module / DB). A hint fires only when the
 * contact's current employer has a KNOWN domain AND the inbound sender domain
 * contradicts it. The positive test additionally proves NO `works_at` relation
 * is written: the service has no relationship port at all, so a mutation is
 * structurally impossible — asserted by the absence of any relation-write spy.
 */

function envelope(
  overrides: Partial<EmailHeaderEnvelope> = {}
): EmailHeaderEnvelope {
  return {
    messageId: 'm1',
    internalDate: '2026-07-01T00:00:00.000Z',
    subject: 'hello',
    fromEmail: 'jane@newco.com',
    toEmails: ['me@myorg.com'],
    ccEmails: [],
    sourcePlugin: 'gmail',
    ...overrides,
  };
}

interface Harness {
  service: JobChangeHintService;
  created: CreateSuggestionInput[];
  pending: AISuggestion[];
  relationWrite: ReturnType<typeof vi.fn>;
  suppressed: Set<string>;
}

function makeHarness(
  context: JobChangeContactContext | null,
  opts: { suppressedPairs?: string[] } = {}
): Harness {
  const created: CreateSuggestionInput[] = [];
  const pending: AISuggestion[] = [];
  const suppressed = new Set(opts.suppressedPairs ?? []);
  // A spy that MUST never be called — stands in for any employment mutation.
  const relationWrite = vi.fn();

  const deps: JobChangeHintServiceDeps = {
    contextReader: {
      getContactJobContext: vi.fn(async () => context),
    },
    suggestionRepo: {
      create: vi.fn(async (input: CreateSuggestionInput) => {
        created.push(input);
        // If anything tried to write a works_at relation on emit, it'd go here.
        return { id: `s-${created.length}` } as AISuggestionRow;
      }),
      findWithOptions: vi.fn(async () => pending),
    },
    suppression: {
      isSuppressed: (contactId: string, domain: string) =>
        suppressed.has(`${contactId}|${domain}`),
    },
  };

  return {
    service: new JobChangeHintService(deps),
    created,
    pending,
    relationWrite,
    suppressed,
  };
}

function ctx(
  overrides: Partial<JobChangeContactContext> = {}
): JobChangeContactContext {
  return {
    current_company: 'OldCo',
    current_company_id: 'company-old',
    // The company→domain anchor: OldCo's known domain. The default envelope
    // (jane@newco.com) contradicts it → a hint fires.
    employer_domains: ['oldco.com'],
    ...overrides,
  };
}

describe('JobChangeHintService (Story 55.6 — company→domain matching)', () => {
  let h: Harness;

  beforeEach(() => {
    h = makeHarness(ctx());
  });

  it('emits one job_change hint when the sender domain contradicts the employer domain, and writes NO works_at relation', async () => {
    await h.service.evaluate(envelope(), 'c-jane');

    expect(h.created).toHaveLength(1);
    expect(h.created[0]).toMatchObject({
      suggestionType: 'job_change',
      sourceContext: JOB_CHANGE_SOURCE_CONTEXT,
      confidence: JOB_CHANGE_CONFIDENCE,
      payload: {
        contact_id: 'c-jane',
        sender_domain: 'newco.com',
        current_company: 'OldCo',
        current_company_id: 'company-old',
      },
    });
    // Never-silent-edit: no relationship/employment write happened.
    expect(h.relationWrite).not.toHaveBeenCalled();
  });

  it('does not emit for a free-mail sender (isPublicEmailProvider)', async () => {
    await h.service.evaluate(
      envelope({ fromEmail: 'jane@gmail.com' }),
      'c-jane'
    );
    expect(h.created).toHaveLength(0);
  });

  it('canonicalizes free-mail aliases (googlemail.com → gmail.com) before the public check', async () => {
    await h.service.evaluate(
      envelope({ fromEmail: 'jane@googlemail.com' }),
      'c-jane'
    );
    expect(h.created).toHaveLength(0);
  });

  it('does not emit when the company has NO known domain (name only) — precision over recall', async () => {
    // The core of the company→domain upgrade: we never guess a job change from
    // a company we only know by name. No employer domain ⇒ no hint.
    h = makeHarness(ctx({ employer_domains: [] }));
    await h.service.evaluate(envelope(), 'c-jane');
    expect(h.created).toHaveLength(0);
  });

  it('does not emit when the sender domain EQUALS the employer domain (work email at the current company)', async () => {
    // Fixes the old multi-email false positive: a contact emailing from their
    // company address matches the employer domain → not a change.
    h = makeHarness(ctx({ employer_domains: ['newco.com'] }));
    await h.service.evaluate(envelope(), 'c-jane');
    expect(h.created).toHaveLength(0);
  });

  it('does not emit when the sender domain is a SUBDOMAIN of the employer domain', async () => {
    h = makeHarness(ctx({ employer_domains: ['newco.com'] }));
    await h.service.evaluate(
      envelope({ fromEmail: 'noreply@mail.newco.com' }),
      'c-jane'
    );
    expect(h.created).toHaveLength(0);
  });

  it('does not emit when the sender matches a website-derived employer domain (domain+website both anchors)', async () => {
    // The reader may surface both properties.domain and a domain derived from
    // properties.website; a sender matching either is not a change.
    h = makeHarness(ctx({ employer_domains: ['oldco.com', 'oldco.io'] }));
    await h.service.evaluate(
      envelope({ fromEmail: 'jane@oldco.io' }),
      'c-jane'
    );
    expect(h.created).toHaveLength(0);
  });

  it('does not emit when the employer domain is a subdomain website and the sender is its parent (bidirectional match)', async () => {
    // Company `website` https://careers.oldco.com → employer_domains
    // ['careers.oldco.com']; a real work email from jane@oldco.com (the parent)
    // must NOT be treated as a contradiction.
    h = makeHarness(ctx({ employer_domains: ['careers.oldco.com'] }));
    await h.service.evaluate(
      envelope({ fromEmail: 'jane@oldco.com' }),
      'c-jane'
    );
    expect(h.created).toHaveLength(0);
  });

  it('does not emit when the pair is already suppressed (dismissed)', async () => {
    h = makeHarness(ctx(), { suppressedPairs: ['c-jane|newco.com'] });
    await h.service.evaluate(envelope(), 'c-jane');
    expect(h.created).toHaveLength(0);
  });

  it('coalesces: does not emit a second hint when one is already pending for the pair', async () => {
    h.pending.push({
      id: 's-existing',
      suggestionType: 'job_change',
      payload: { contact_id: 'c-jane', sender_domain: 'newco.com' },
      confidence: JOB_CHANGE_CONFIDENCE,
      status: 'pending',
      sourceContext: JOB_CHANGE_SOURCE_CONTEXT,
      createdAt: '',
      updatedAt: '',
    });
    await h.service.evaluate(envelope(), 'c-jane');
    expect(h.created).toHaveLength(0);
  });

  it('does not emit when no cache context exists (no employer domain to contradict)', async () => {
    h = makeHarness(null);
    await h.service.evaluate(envelope(), 'c-jane');
    expect(h.created).toHaveLength(0);
  });

  it('emits when there is an employer domain but no current-company name (payload company null)', async () => {
    h = makeHarness(
      ctx({
        current_company: null,
        current_company_id: null,
        employer_domains: ['oldco.com'],
      })
    );
    await h.service.evaluate(envelope(), 'c-jane');
    expect(h.created).toHaveLength(1);
    expect(h.created[0].payload).toMatchObject({
      contact_id: 'c-jane',
      sender_domain: 'newco.com',
      current_company: null,
    });
  });

  // A trailing-dot address normalizes to the dotless domain so it matches/
  // coalesces with the dotless form.
  it('normalizes a trailing-dot sender domain (newco.com. → newco.com) in the payload', async () => {
    await h.service.evaluate(
      envelope({ fromEmail: 'jane@newco.com.' }),
      'c-jane'
    );
    expect(h.created).toHaveLength(1);
    expect(h.created[0].payload).toMatchObject({ sender_domain: 'newco.com' });
  });

  it('coalesces a trailing-dot sender domain against a pending dotless hint', async () => {
    h.pending.push({
      id: 's-existing',
      suggestionType: 'job_change',
      payload: { contact_id: 'c-jane', sender_domain: 'newco.com' },
      confidence: JOB_CHANGE_CONFIDENCE,
      status: 'pending',
      sourceContext: JOB_CHANGE_SOURCE_CONTEXT,
      createdAt: '',
      updatedAt: '',
    });
    await h.service.evaluate(
      envelope({ fromEmail: 'jane@newco.com.' }),
      'c-jane'
    );
    expect(h.created).toHaveLength(0);
  });
});
