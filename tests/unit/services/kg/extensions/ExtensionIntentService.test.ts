// SPDX-License-Identifier: EUPL-1.2
/**
 * ExtensionIntentService — Epic 64.
 *
 * Covers each of the six RPC-contract intents plus the payload parsers, since
 * this service is where an extension intent turns into a Knowledge Graph write
 * (single-writer principle).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ExtensionIntentService,
  toContactSummary,
  EXTENSION_SOURCE,
} from '../../../../../src/services/kg/extensions/ExtensionIntentService';
import type { ExtensionIntentServiceDeps } from '../../../../../src/services/kg/extensions/ExtensionIntentService.types';
import {
  parseUrlContact,
  parseVCard,
  toContactCreateData,
  toNoteCreateData,
} from '../../../../../src/services/kg/extensions/extensionPayloadParsers';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

function makeEntity(overrides: Record<string, unknown> = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    type: 'Contact',
    name: 'Ada Lovelace',
    properties: {},
    confidence: 1,
    is_current: 1,
    ...overrides,
  } as any;
}

describe('ExtensionIntentService', () => {
  let entityService: any;
  let searchService: any;
  let observationRepository: any;
  let deps: ExtensionIntentServiceDeps;
  let service: ExtensionIntentService;

  beforeEach(() => {
    entityService = {
      createEntity: vi
        .fn()
        .mockResolvedValue({ success: true, data: makeEntity() }),
      getEntity: vi
        .fn()
        .mockResolvedValue({ success: true, data: makeEntity() }),
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [makeEntity()], total: 1, limit: 100, offset: 0 },
      }),
    };
    searchService = {
      search: vi.fn().mockResolvedValue({ success: true, data: [] }),
    };
    observationRepository = { create: vi.fn() };
    deps = { entityService, searchService, observationRepository };
    service = new ExtensionIntentService(deps, '9.9.9');
  });

  describe('ping', () => {
    it('answers without touching any service', async () => {
      const result = await service.execute({ intent_type: 'ping' });

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ status: 'pong', broker_version: '9.9.9' });
      expect(entityService.createEntity).not.toHaveBeenCalled();
    });
  });

  describe('add_contact', () => {
    it('creates a Contact from a LinkedIn URL and stamps extension provenance', async () => {
      const result = await service.execute({
        intent_type: 'add_contact',
        payload: {
          source: 'url',
          url: 'https://www.linkedin.com/in/ada-lovelace',
          metadata: { title: 'Ada Lovelace', description: 'Mathematician' },
        },
      });

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        contact_id: '11111111-1111-4111-8111-111111111111',
        is_new: true,
      });

      expect(entityService.createEntity).toHaveBeenCalledWith({
        type: 'Contact',
        data: expect.objectContaining({
          full_name: 'Ada Lovelace',
          first_name: 'Ada',
          last_name: 'Lovelace',
          linkedin_url: 'https://www.linkedin.com/in/ada-lovelace',
          headline: 'Mathematician',
        }),
        source: EXTENSION_SOURCE,
      });
      const createArg = entityService.createEntity.mock.calls[0][0];
      expect(createArg.properties).toBeUndefined();
      expect(createArg.data.properties).toBeUndefined();
    });

    it('returns the existing contact instead of duplicating a re-shared URL', async () => {
      const existing = makeEntity({
        id: '22222222-2222-4222-8222-222222222222',
        properties: { linkedin_url: 'https://www.linkedin.com/in/ada' },
      });
      searchService.search.mockResolvedValue({
        success: true,
        data: [{ entity: existing }],
      });

      const result = await service.execute({
        intent_type: 'add_contact',
        payload: {
          source: 'url',
          url: 'https://www.linkedin.com/in/ada',
          metadata: { title: 'Ada Lovelace' },
        },
      });

      expect(result.data).toMatchObject({
        contact_id: '22222222-2222-4222-8222-222222222222',
        is_new: false,
      });
      expect(entityService.createEntity).not.toHaveBeenCalled();
    });

    it('creates a Contact from a vCard', async () => {
      const vcard = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        'N:Hopper;Grace;;;',
        'FN:Grace Hopper',
        'ORG:US Navy;',
        'TITLE:Rear Admiral',
        'EMAIL;type=WORK:grace@navy.example',
        'END:VCARD',
      ].join('\n');

      const result = await service.execute({
        intent_type: 'add_contact',
        payload: { source: 'vcard', vcard },
      });

      expect(result.success).toBe(true);
      expect(entityService.createEntity).toHaveBeenCalledWith({
        type: 'Contact',
        data: expect.objectContaining({
          full_name: 'Grace Hopper',
          company: 'US Navy',
          headline: 'Rear Admiral',
          email: 'grace@navy.example',
          first_name: 'Grace',
          last_name: 'Hopper',
        }),
        source: EXTENSION_SOURCE,
      });
      expect(
        entityService.createEntity.mock.calls[0][0].data.properties
      ).toBeUndefined();
    });

    it('rejects an unusable url without calling the entity service', async () => {
      const result = await service.execute({
        intent_type: 'add_contact',
        payload: { source: 'url', url: 'not-a-url' },
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe('INVALID_PAYLOAD');
      expect(entityService.createEntity).not.toHaveBeenCalled();
    });

    it('reports SERVICE_UNAVAILABLE when the entity service is not ready', async () => {
      const booting = new ExtensionIntentService({
        ...deps,
        entityService: null,
      });

      const result = await booting.execute({
        intent_type: 'add_contact',
        payload: { source: 'url', url: 'https://example.com/ada' },
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('propagates a create failure rather than reporting a phantom contact', async () => {
      entityService.createEntity.mockResolvedValue({
        success: false,
        error: 'db locked',
        code: 'DB_ERROR',
      });

      const result = await service.execute({
        intent_type: 'add_contact',
        payload: { source: 'url', url: 'https://example.com/ada' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('db locked');
    });
  });

  describe('log_interaction', () => {
    it('writes an observation against an existing contact', async () => {
      const result = await service.execute({
        intent_type: 'log_interaction',
        payload: {
          contact_id: '11111111-1111-4111-8111-111111111111',
          date: '2026-08-17T09:30:00Z',
          type: 'meeting',
          notes: 'Coffee at the conference',
        },
        source_app: 'com.apple.shortcuts',
      });

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        contact_id: '11111111-1111-4111-8111-111111111111',
        date: '2026-08-17T09:30:00Z',
      });
      expect(result.data?.observation_id).toEqual(expect.any(String));

      const observation = observationRepository.create.mock.calls[0][0];
      expect(observation).toMatchObject({
        entity_id: '11111111-1111-4111-8111-111111111111',
        observation_type: 'interaction',
        category: 'meeting',
        content: 'Coffee at the conference',
        source: EXTENSION_SOURCE,
      });
      expect(observation.properties).toMatchObject({
        interaction_date: '2026-08-17T09:30:00Z',
        interaction_type: 'meeting',
        source_app: 'com.apple.shortcuts',
      });
    });

    it('defaults the interaction type to note', async () => {
      await service.execute({
        intent_type: 'log_interaction',
        payload: {
          contact_id: '11111111-1111-4111-8111-111111111111',
          date: '2026-08-17T09:30:00Z',
        },
      });

      expect(observationRepository.create.mock.calls[0][0].category).toBe(
        'note'
      );
    });

    it('reports NOT_FOUND for an unknown contact and writes nothing', async () => {
      entityService.getEntity.mockResolvedValue({ success: true, data: null });

      const result = await service.execute({
        intent_type: 'log_interaction',
        payload: {
          contact_id: '33333333-3333-4333-8333-333333333333',
          date: '2026-08-17T09:30:00Z',
        },
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe('NOT_FOUND');
      expect(observationRepository.create).not.toHaveBeenCalled();
    });

    it('reports SERVICE_UNAVAILABLE while the database is still booting', async () => {
      const booting = new ExtensionIntentService({
        ...deps,
        observationRepository: null,
      });

      const result = await booting.execute({
        intent_type: 'log_interaction',
        payload: {
          contact_id: '11111111-1111-4111-8111-111111111111',
          date: '2026-08-17T09:30:00Z',
        },
      });

      expect(result.code).toBe('SERVICE_UNAVAILABLE');
    });
  });

  describe('search_network', () => {
    it('maps search hits onto the contract contact summaries', async () => {
      searchService.search.mockResolvedValue({
        success: true,
        data: [
          {
            entity: makeEntity({
              properties: { company: 'Analytical Engines', headline: 'Founder' },
            }),
          },
        ],
      });

      const result = await service.execute({
        intent_type: 'search_network',
        payload: { query: 'ada', limit: 5 },
      });

      expect(searchService.search).toHaveBeenCalledWith({
        query: 'ada',
        entity_types: ['Contact'],
        limit: 5,
      });
      expect(result.data).toEqual({
        contacts: [
          {
            contact_id: '11111111-1111-4111-8111-111111111111',
            name: 'Ada Lovelace',
            company: 'Analytical Engines',
            headline: 'Founder',
          },
        ],
        total: 1,
      });
    });

    it('clamps the limit to the contract maximum of 50', async () => {
      await service.execute({
        intent_type: 'search_network',
        payload: { query: 'ada', limit: 5000 },
      });

      expect(searchService.search).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 50 })
      );
    });

    it('rejects a query over 256 characters', async () => {
      const result = await service.execute({
        intent_type: 'search_network',
        payload: { query: 'x'.repeat(257) },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Query too long');
      expect(result.metadata).toEqual({ max_length: 256 });
      expect(searchService.search).not.toHaveBeenCalled();
    });

    it('rejects a blank query', async () => {
      const result = await service.execute({
        intent_type: 'search_network',
        payload: { query: '   ' },
      });

      expect(result.code).toBe('INVALID_PAYLOAD');
    });
  });

  describe('capture_from_share', () => {
    it('routes a shared URL through the add_contact path', async () => {
      const result = await service.execute({
        intent_type: 'capture_from_share',
        payload: {
          payload_type: 'url',
          url: 'https://www.linkedin.com/in/ada',
          source_app: 'com.apple.Safari',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({ status: 'added' });
      expect(result.data?.message).toContain('Added');
      expect(entityService.createEntity).toHaveBeenCalledTimes(1);
    });

    it('tells the user when the shared profile is already known', async () => {
      searchService.search.mockResolvedValue({
        success: true,
        data: [
          {
            entity: makeEntity({
              properties: { linkedin_url: 'https://www.linkedin.com/in/ada' },
            }),
          },
        ],
      });

      const result = await service.execute({
        intent_type: 'capture_from_share',
        payload: { payload_type: 'url', url: 'https://www.linkedin.com/in/ada' },
      });

      expect(result.data?.message).toContain('already in PersonalFLOW');
    });

    it('captures shared text as a Note rather than guessing a contact', async () => {
      entityService.createEntity.mockResolvedValue({
        success: true,
        data: makeEntity({ type: 'Note', id: 'note-1' }),
      });

      const result = await service.execute({
        intent_type: 'capture_from_share',
        payload: {
          payload_type: 'text',
          text: 'Met Ada at the Analytical Engine meetup',
          source_app: 'com.apple.Notes',
        },
      });

      expect(entityService.createEntity).toHaveBeenCalledWith({
        type: 'Note',
        data: expect.objectContaining({
          content: 'Met Ada at the Analytical Engine meetup',
          title: 'Met Ada at the Analytical Engine meetup',
          source_app: 'com.apple.Notes',
        }),
        source: EXTENSION_SOURCE,
      });
      expect(
        entityService.createEntity.mock.calls[0][0].data.properties
      ).toBeUndefined();
      expect(result.data).toMatchObject({ status: 'added', note_id: 'note-1' });
    });

    it('rejects an empty text selection', async () => {
      const result = await service.execute({
        intent_type: 'capture_from_share',
        payload: { payload_type: 'text', text: '   ' },
      });

      expect(result.success).toBe(false);
      expect(result.metadata).toMatchObject({ reason: 'empty text selection' });
    });
  });

  describe('get_contacts', () => {
    it('lists current contacts with clamped paging', async () => {
      const result = await service.execute({
        intent_type: 'get_contacts',
        payload: { limit: 99999, offset: 20 },
      });

      expect(entityService.queryEntities).toHaveBeenCalledWith(
        { type: 'Contact', is_current: true },
        { limit: 1000, offset: 20, order_by: 'name' }
      );
      expect(result.data).toMatchObject({ total: 1 });
      expect((result.data?.contacts as unknown[]).length).toBe(1);
    });

    it('propagates a query failure', async () => {
      entityService.queryEntities.mockResolvedValue({
        success: false,
        error: 'boom',
      });

      const result = await service.execute({ intent_type: 'get_contacts' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('boom');
    });
  });

  it('rejects an unknown intent type', async () => {
    const result = await service.execute({
      intent_type: 'delete_everything' as never,
    });

    expect(result.success).toBe(false);
    expect(result.code).toBe('UNKNOWN_INTENT');
  });
});

describe('payload parsers', () => {
  it('parseUrlContact derives a name from the slug when metadata is absent', () => {
    const parsed = parseUrlContact('https://www.linkedin.com/in/ada-lovelace');

    expect(parsed?.name).toBe('ada lovelace');
    expect(parsed?.properties.linkedin_url).toBe(
      'https://www.linkedin.com/in/ada-lovelace'
    );
  });

  it('parseUrlContact stores non-LinkedIn URLs as a generic profile url', () => {
    const parsed = parseUrlContact('https://example.com/team/ada');

    expect(parsed?.properties.profile_url).toBe('https://example.com/team/ada');
    expect(parsed?.properties.linkedin_url).toBeUndefined();
  });

  it.each(['', '   ', 'not-a-url', 'ftp://example.com/x', 'javascript:alert(1)'])(
    'parseUrlContact rejects %j',
    (input) => {
      expect(parseUrlContact(input)).toBeNull();
    }
  );

  it('parseVCard returns null for non-vCard input', () => {
    expect(parseVCard('just some text')).toBeNull();
  });

  it('parseVCard returns null when the card carries no name', () => {
    expect(parseVCard('BEGIN:VCARD\nVERSION:3.0\nEND:VCARD')).toBeNull();
  });

  it('parseVCard falls back to structured N when FN is absent', () => {
    const parsed = parseVCard('BEGIN:VCARD\nN:Hopper;Grace;;;\nEND:VCARD');

    expect(parsed?.name).toBe('Grace Hopper');
  });

  it('toContactSummary omits non-string company and headline', () => {
    const summary = toContactSummary({
      id: 'c-1',
      name: 'Ada',
      properties: { company: 42, headline: null },
    } as any);

    expect(summary).toEqual({
      contact_id: 'c-1',
      name: 'Ada',
      company: undefined,
      headline: undefined,
    });
  });

  it('toContactSummary falls back to Unknown for a nameless entity', () => {
    const summary = toContactSummary({
      id: 'c-2',
      name: null,
      properties: null,
    } as any);

    expect(summary.name).toBe('Unknown');
  });

  it('toContactCreateData flattens into the EntityCreateService data bag', () => {
    const parsed = parseUrlContact('https://www.linkedin.com/in/ada-lovelace', {
      title: 'Ada Lovelace',
      description: 'Mathematician',
    });
    expect(parsed).not.toBeNull();
    const data = toContactCreateData(parsed!);

    expect(data.full_name).toBe('Ada Lovelace');
    expect(data.first_name).toBe('Ada');
    expect(data.last_name).toBe('Lovelace');
    expect(data.linkedin_url).toBe('https://www.linkedin.com/in/ada-lovelace');
    expect(data.headline).toBe('Mathematician');
    expect(data.properties).toBeUndefined();
  });

  it('toContactCreateData keeps vCard structured names over inferred ones', () => {
    const parsed = parseVCard(
      'BEGIN:VCARD\nN:Hopper;Grace;;;\nFN:Rear Admiral Grace Hopper\nEND:VCARD'
    );
    const data = toContactCreateData(parsed!);

    expect(data.full_name).toBe('Rear Admiral Grace Hopper');
    expect(data.first_name).toBe('Grace');
    expect(data.last_name).toBe('Hopper');
  });

  it('toNoteCreateData puts content and title on the data bag, not nested', () => {
    const data = toNoteCreateData({
      text: 'Met Ada at the Analytical Engine meetup',
      source_app: 'com.apple.Notes',
    });

    expect(data.content).toBe('Met Ada at the Analytical Engine meetup');
    expect(data.title).toBe('Met Ada at the Analytical Engine meetup');
    expect(data.source_app).toBe('com.apple.Notes');
    expect(data.properties).toBeUndefined();
  });
});
