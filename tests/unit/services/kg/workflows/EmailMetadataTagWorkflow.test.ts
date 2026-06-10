// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  EmailMetadataTagWorkflow,
  type EmailMetadataTagWorkflowDeps,
  type TagLinkPayload,
} from '../../../../../src/services/kg/workflows/EmailMetadataTagWorkflow';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';
import type { EmailHeaderEnvelope } from '../../../../../src/plugins/core/types';
import { calendarEventToEnvelope } from '../../../../../src/services/kg/workflows/email-metadata/calendarEventToEnvelope';
import type { CalendarEvent } from '../../../../../src/plugins/calendar-core/types';
import type {
  AISuggestion,
  AISuggestionRow,
  CreateSuggestionInput,
} from '../../../../../src/repositories/aiSuggestion/AISuggestion.types';

function tagEntity(
  id: string,
  name: string,
  props: Record<string, unknown> = {}
): Entity {
  return {
    id,
    type: 'Tag',
    name,
    properties: { name, ...props },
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
    subject: 'Project Falcon kickoff',
    fromEmail: 'alice@acme.com',
    toEmails: ['bob@acme.com'],
    ccEmails: [],
    sourcePlugin: 'gmail',
    ...overrides,
  };
}

interface Harness {
  deps: EmailMetadataTagWorkflowDeps;
  created: CreateSuggestionInput[];
  pending: AISuggestion[];
  resolveMap: Map<string, string | null>;
  existingRelations: Set<string>; // `${contactId}|${tagId}`
}

function makeHarness(tags: Entity[]): Harness {
  const created: CreateSuggestionInput[] = [];
  const pending: AISuggestion[] = [];
  const resolveMap = new Map<string, string | null>([
    ['alice@acme.com', 'c-alice'],
    ['bob@acme.com', 'c-bob'],
    ['carol@acme.com', 'c-carol'],
  ]);
  const existingRelations = new Set<string>();

  const deps: EmailMetadataTagWorkflowDeps = {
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
      hasActiveTaggedWith: vi.fn(async (contactId: string, tagId: string) =>
        existingRelations.has(`${contactId}|${tagId}`)
      ),
    },
    suggestionRepo: {
      create: vi.fn(async (input: CreateSuggestionInput) => {
        created.push(input);
        return { id: `s-${created.length}` } as AISuggestionRow;
      }),
      findWithOptions: vi.fn(async () => pending),
    },
  };

  return { deps, created, pending, resolveMap, existingRelations };
}

describe('EmailMetadataTagWorkflow', () => {
  let h: Harness;

  beforeEach(() => {
    h = makeHarness([tagEntity('t-falcon', 'Project Falcon')]);
  });

  it('returns empty stats when there are no eligible tags', async () => {
    const wf = new EmailMetadataTagWorkflow(makeHarness([]).deps);
    const stats = await wf.runBatch([envelope()]);
    expect(stats.suggestionsCreated).toBe(0);
    expect(stats.envelopesProcessed).toBe(0);
  });

  it('creates a tag_link suggestion per resolved participant', async () => {
    const wf = new EmailMetadataTagWorkflow(h.deps);
    const stats = await wf.runBatch([envelope()]);

    expect(stats.envelopesProcessed).toBe(1);
    expect(stats.suggestionsCreated).toBe(2); // alice + bob
    expect(h.created).toHaveLength(2);

    const payloads = h.created.map((c) => c.payload as TagLinkPayload);
    expect(payloads.every((p) => p.kind === 'tag_link')).toBe(true);
    expect(
      payloads.map((p) => p.contactId).sort((a, b) => a.localeCompare(b))
    ).toEqual(['c-alice', 'c-bob']);
    expect(payloads.every((p) => p.tagId === 't-falcon')).toBe(true);
    expect(h.created[0].suggestionType).toBe('relationship');
    expect(h.created[0].sourceContext).toBe('email_metadata_v1');
    // Evidence carries the source message provenance.
    expect(payloads[0].evidence[0]).toMatchObject({
      messageId: 'm1',
      sourcePlugin: 'gmail',
      subjectExcerpt: 'Project Falcon kickoff',
    });
  });

  it('connects multiple contacts via the same shared tag', async () => {
    const wf = new EmailMetadataTagWorkflow(h.deps);
    await wf.runBatch([
      envelope({
        messageId: 'm1',
        fromEmail: 'alice@acme.com',
        toEmails: ['bob@acme.com'],
      }),
      envelope({ messageId: 'm2', fromEmail: 'carol@acme.com', toEmails: [] }),
    ]);
    const taggedContacts = h.created
      .map((c) => c.payload as TagLinkPayload)
      .filter((p) => p.tagId === 't-falcon')
      .map((p) => p.contactId)
      .sort((a, b) => a.localeCompare(b));
    expect(taggedContacts).toEqual(['c-alice', 'c-bob', 'c-carol']);
  });

  it('merges evidence + keeps max confidence across envelopes for one pair', async () => {
    const wf = new EmailMetadataTagWorkflow(h.deps);
    await wf.runBatch([
      envelope({ messageId: 'm1', toEmails: [] }), // alice only, exact (1.0)
      envelope({
        messageId: 'm2',
        subject: 'Re: Project Falcon',
        toEmails: [],
      }), // alice, stripped (0.95)
    ]);
    const alice = h.created
      .map((c) => c.payload as TagLinkPayload)
      .find((p) => p.contactId === 'c-alice')!;
    expect(
      alice.evidence.map((e) => e.messageId).sort((a, b) => a.localeCompare(b))
    ).toEqual(['m1', 'm2']);
    const aliceCreate = h.created.find(
      (c) => c.payload.contactId === 'c-alice'
    );
    expect(aliceCreate?.confidence).toBe(1); // max(1.0, 0.95)
  });

  it('skips a pair that already has an active tagged_with relation', async () => {
    h.existingRelations.add('c-alice|t-falcon');
    const wf = new EmailMetadataTagWorkflow(h.deps);
    const stats = await wf.runBatch([envelope({ toEmails: [] })]);
    expect(stats.suggestionsCreated).toBe(0);
    expect(stats.skippedExistingRelation).toBe(1);
  });

  it('dedupes against an existing pending suggestion', async () => {
    h.pending.push({
      id: 's-existing',
      suggestionType: 'relationship',
      payload: { kind: 'tag_link', contactId: 'c-alice', tagId: 't-falcon' },
      confidence: 0.9,
      status: 'pending',
      createdAt: '',
      updatedAt: '',
    });
    const wf = new EmailMetadataTagWorkflow(h.deps);
    const stats = await wf.runBatch([envelope({ toEmails: [] })]);
    expect(stats.suggestionsCreated).toBe(0);
    expect(stats.suggestionsDeduped).toBe(1);
  });

  it('skips candidates below the confidence floor', async () => {
    // Floor 0.97 — a stripped (0.95) hit falls below.
    const wf = new EmailMetadataTagWorkflow(h.deps, { confidenceFloor: 0.97 });
    const stats = await wf.runBatch([
      envelope({ subject: 'Re: Project Falcon', toEmails: [] }),
    ]);
    expect(stats.suggestionsCreated).toBe(0);
    expect(stats.skippedBelowFloor).toBe(1);
  });

  it('counts unresolved participants and does not suggest for them', async () => {
    const wf = new EmailMetadataTagWorkflow(h.deps);
    const stats = await wf.runBatch([
      envelope({ fromEmail: 'stranger@nowhere.com', toEmails: [] }),
    ]);
    expect(stats.participantsUnresolved).toBe(1);
    expect(stats.suggestionsCreated).toBe(0);
  });

  it('caps suggestions per batch and defers the overflow', async () => {
    const wf = new EmailMetadataTagWorkflow(h.deps, {
      maxSuggestionsPerBatch: 1,
    });
    const stats = await wf.runBatch([envelope()]); // alice + bob both match
    expect(stats.suggestionsCreated).toBe(1);
    expect(stats.overflowDeferred).toBe(1);
  });

  it('fires the onSuggestionsCreated hook once when suggestions were written', async () => {
    const onSuggestionsCreated = vi.fn();
    const wf = new EmailMetadataTagWorkflow(h.deps, { onSuggestionsCreated });
    await wf.runBatch([envelope()]);
    expect(onSuggestionsCreated).toHaveBeenCalledTimes(1);
  });

  it('respects per-tag inferFromEmail=false opt-out', async () => {
    const optedOut = makeHarness([
      tagEntity('t-falcon', 'Project Falcon', { inferFromEmail: false }),
    ]);
    const wf = new EmailMetadataTagWorkflow(optedOut.deps);
    const stats = await wf.runBatch([envelope()]);
    expect(stats.suggestionsCreated).toBe(0);
  });

  it('processes calendar events through the same engine', async () => {
    const calEvent: CalendarEvent = {
      externalId: 'evt-9',
      calendarExternalId: 'cal-1',
      title: 'Project Falcon planning',
      startAt: '2026-06-02T09:00:00.000Z',
      endAt: '2026-06-02T10:00:00.000Z',
      isAllDay: false,
      attendees: [{ email: 'bob@acme.com' }, { email: 'carol@acme.com' }],
      organizerEmail: 'alice@acme.com',
      raw: {},
    };
    const wf = new EmailMetadataTagWorkflow(h.deps);
    const stats = await wf.runBatch([calendarEventToEnvelope(calEvent)]);
    expect(stats.suggestionsCreated).toBe(3); // alice + bob + carol
    const payloads = h.created.map((c) => c.payload as TagLinkPayload);
    expect(
      payloads.every((p) => p.evidence[0].sourcePlugin === 'calendar')
    ).toBe(true);
  });

  describe('runForResolvedItems (pre-resolved participants)', () => {
    it('links the supplied contacts when the subject matches a tag', async () => {
      const wf = new EmailMetadataTagWorkflow(h.deps);
      const stats = await wf.runForResolvedItems([
        {
          sourceId: 'meeting-1',
          occurredAt: '2026-06-02T09:00:00.000Z',
          subject: 'Project Falcon planning',
          sourcePlugin: 'calendar',
          contactIds: ['c-alice', 'c-bob'],
        },
      ]);
      expect(stats.suggestionsCreated).toBe(2);
      const payloads = h.created.map((c) => c.payload as TagLinkPayload);
      expect(
        payloads.map((p) => p.contactId).sort((a, b) => a.localeCompare(b))
      ).toEqual(['c-alice', 'c-bob']);
      expect(payloads.every((p) => p.tagId === 't-falcon')).toBe(true);
      expect(payloads[0].evidence[0]).toMatchObject({
        messageId: 'meeting-1',
        sourcePlugin: 'calendar',
      });
      // No email resolution happens on this path.
      expect(
        h.deps.contactResolver.resolveContactIdByEmail
      ).not.toHaveBeenCalled();
    });

    it('creates nothing when the subject matches no tag', async () => {
      const wf = new EmailMetadataTagWorkflow(h.deps);
      const stats = await wf.runForResolvedItems([
        {
          sourceId: 'meeting-2',
          occurredAt: '2026-06-02T09:00:00.000Z',
          subject: 'Lunch',
          sourcePlugin: 'calendar',
          contactIds: ['c-alice'],
        },
      ]);
      expect(stats.suggestionsCreated).toBe(0);
    });
  });
});
