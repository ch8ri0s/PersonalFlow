// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import {
  EmailMetadataTagExtractionRunner,
  chainEnvelopeSources,
  type EmailMetadataRunnerServices,
} from '../../../../../../src/services/kg/workflows/email-metadata/EmailMetadataTagExtractionRunner';
import { calendarEventToEnvelope } from '../../../../../../src/services/kg/workflows/email-metadata/calendarEventToEnvelope';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';
import type { EmailHeaderEnvelope } from '../../../../../../src/plugins/core/types';
import type { CalendarEvent } from '../../../../../../src/plugins/calendar-core/types';
import type {
  AISuggestionRow,
  CreateSuggestionInput,
} from '../../../../../../src/repositories/aiSuggestion/AISuggestion.types';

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

function emailEntity(id: string): Entity {
  return {
    id,
    type: 'Email',
    name: 'x@y.com',
    properties: {},
    confidence: 1,
    is_current: 1,
    deleted_at: null,
  };
}

/**
 * Wires a runner whose adapters resolve a fixed email→email-entity→contact map
 * and report no pre-existing tagged_with relations.
 */
function makeRunner(emailToContact: Record<string, string>) {
  const created: CreateSuggestionInput[] = [];

  const services: EmailMetadataRunnerServices = {
    entityService: {
      getEntitiesByType: vi.fn(async () => ({
        success: true,
        data: [tagEntity('t-falcon', 'Project Falcon')],
      })),
    },
    search: {
      findByEmail: vi.fn(async (email: string) =>
        emailToContact[email]
          ? { success: true, data: [emailEntity(`e-${email}`)] }
          : { success: true, data: [] }
      ),
    },
    relations: {
      queryRelations: vi.fn(async (opts: Record<string, unknown>) => {
        // tagged_with existence check → none exist
        if (opts.relation_type === 'tagged_with') {
          return { success: true, data: [] };
        }
        // has_email reverse lookup → map email entity to its owning contact
        const emailEntityId =
          typeof opts.to_entity_id === 'string' ? opts.to_entity_id : '';
        const email = emailEntityId.replace(/^e-/, '');
        const contactId = emailToContact[email];
        return {
          success: true,
          data: contactId
            ? [
                {
                  id: 'r',
                  from_entity_id: contactId,
                  to_entity_id: emailEntityId,
                  relation_type: 'has_email',
                },
              ]
            : [],
        };
      }),
    },
    suggestionRepo: {
      create: vi.fn(async (input: CreateSuggestionInput) => {
        created.push(input);
        return { id: `s-${created.length}` } as AISuggestionRow;
      }),
      findWithOptions: vi.fn(async () => []),
    },
  };

  return { runner: new EmailMetadataTagExtractionRunner(services), created };
}

function emailEnvelope(): EmailHeaderEnvelope {
  return {
    messageId: 'm1',
    internalDate: '2026-06-01T00:00:00.000Z',
    subject: 'Project Falcon kickoff',
    fromEmail: 'alice@acme.com',
    toEmails: ['bob@acme.com'],
    ccEmails: [],
    sourcePlugin: 'gmail',
  };
}

describe('EmailMetadataTagExtractionRunner', () => {
  it('resolves participants via real adapters and creates tag_link suggestions', async () => {
    const { runner, created } = makeRunner({
      'alice@acme.com': 'c-alice',
      'bob@acme.com': 'c-bob',
    });

    const stats = await runner.run([emailEnvelope()]);

    expect(stats.suggestionsCreated).toBe(2);
    const contactIds = created
      .map((c) => (c.payload as { contactId: string }).contactId)
      .sort((a, b) => a.localeCompare(b));
    expect(contactIds).toEqual(['c-alice', 'c-bob']);
  });

  it('skips participants with no matching contact', async () => {
    const { runner, created } = makeRunner({ 'alice@acme.com': 'c-alice' });
    const stats = await runner.run([emailEnvelope()]);
    expect(stats.suggestionsCreated).toBe(1);
    expect(stats.participantsUnresolved).toBe(1); // bob unmatched
    expect((created[0].payload as { contactId: string }).contactId).toBe(
      'c-alice'
    );
  });

  it('runs email and calendar sources together in one batch', async () => {
    const { runner, created } = makeRunner({
      'alice@acme.com': 'c-alice',
      'bob@acme.com': 'c-bob',
      'carol@acme.com': 'c-carol',
    });

    const calEvent: CalendarEvent = {
      externalId: 'evt-1',
      calendarExternalId: 'cal-1',
      title: 'Project Falcon planning',
      startAt: '2026-06-02T09:00:00.000Z',
      endAt: '2026-06-02T10:00:00.000Z',
      isAllDay: false,
      attendees: [{ email: 'carol@acme.com' }],
      organizerEmail: 'alice@acme.com',
      raw: {},
    };

    const stats = await runner.run(
      [emailEnvelope()],
      [calendarEventToEnvelope(calEvent)]
    );

    // alice + bob (email) + carol (calendar); alice deduped across both sources.
    const contactIds = new Set(
      created.map((c) => (c.payload as { contactId: string }).contactId)
    );
    expect(contactIds).toEqual(new Set(['c-alice', 'c-bob', 'c-carol']));
    expect(stats.envelopesProcessed).toBe(2);
  });
});

async function* asyncEnvelopeSource(): AsyncIterable<EmailHeaderEnvelope> {
  yield { ...emailEnvelope(), messageId: 'a1' };
}

describe('chainEnvelopeSources', () => {
  it('concatenates multiple sync and async iterables in order', async () => {
    const ids: string[] = [];
    for await (const env of chainEnvelopeSources(
      [{ ...emailEnvelope(), messageId: 's1' }],
      asyncEnvelopeSource()
    )) {
      ids.push(env.messageId);
    }
    expect(ids).toEqual(['s1', 'a1']);
  });
});
