// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the chat handler helper functions
 * (src/electron/handlers/migrated/chatHandlerHelpers.ts).
 *
 * Direct-module test — chatHandlers.test.ts only exercises a subset of this
 * logic indirectly through the registered IPC handlers. These tests call
 * the exported helpers directly with backend snake_case fixtures.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  displayNameFromFields,
  stageExtractionContacts,
  resolveStagedLinkItem,
  processBatchItems,
  normalizeTagName,
  resolveTagEntityIds,
  createTagRelations,
  createEventNoteWithRelations,
  approveSuggestionWithBroadcast,
  resolveBatchEventNote,
  buildBatchConfirmResponse,
  type ChatHelperServices,
  type BatchItemResult,
} from '../../../../src/electron/handlers/migrated/chatHandlerHelpers';
import { generateTagColor } from '../../../../src/services/kg/utils/tagUtils';

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const stageLinkSuggestionMock = vi.fn();
const getStagedLinkSuggestionMock = vi.fn();
const clearStagedLinkSuggestionMock = vi.fn();
vi.mock('../../../../src/services/kg/chat/ChatLinkStaging', () => ({
  stageLinkSuggestion: (...args: unknown[]) => stageLinkSuggestionMock(...args),
  getStagedLinkSuggestion: (...args: unknown[]) =>
    getStagedLinkSuggestionMock(...args),
  clearStagedLinkSuggestion: (...args: unknown[]) =>
    clearStagedLinkSuggestionMock(...args),
}));

const broadcastKgChangeMock = vi.fn();
vi.mock('../../../../src/electron/handlers/utils/kgChangeBroadcast', () => ({
  broadcastKgChange: (...args: unknown[]) => broadcastKgChangeMock(...args),
}));

// Not instantiated directly by any test (callers pass duck-typed service
// objects), but chatHandlerHelpers.ts imports the real (heavy) facade as a
// value, so it must be stubbed to keep this a unit test.
vi.mock(
  '../../../../src/services/kg/workflows/SuggestionApprovalService',
  () => ({
    SuggestionApprovalService: class MockSuggestionApprovalService {
      approveSuggestion = vi.fn();
      dismissSuggestion = vi.fn();
      createSuggestion = vi.fn();
    },
  })
);

const chatNoteServiceConstructorMock = vi.fn();
const createEventNoteMock = vi.fn();
const appendContactToNoteMock = vi.fn();
vi.mock('../../../../src/services/kg/chat/ChatNoteService', () => ({
  ChatNoteService: class MockChatNoteService {
    constructor(notesPath: string) {
      chatNoteServiceConstructorMock(notesPath);
    }
    createEventNote = createEventNoteMock;
    appendContactToNote = appendContactToNoteMock;
  },
}));

const observationRepoConstructorMock = vi.fn();
const observationCreateMock = vi.fn();
vi.mock('../../../../src/repositories/ObservationRepository', () => ({
  ObservationRepository: class MockObservationRepository {
    constructor(db: unknown) {
      observationRepoConstructorMock(db);
    }
    create = observationCreateMock;
  },
}));

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return {
    ...actual,
    randomUUID: () => 'fixed-observation-id',
  };
});

beforeEach(() => {
  vi.resetAllMocks();
  getStagedLinkSuggestionMock.mockReturnValue(null);
});

describe('displayNameFromFields', () => {
  it('joins first and last name', () => {
    expect(
      displayNameFromFields({ first_name: 'John', last_name: 'Doe' })
    ).toBe('John Doe');
  });

  it('uses only first_name when last_name is absent', () => {
    expect(displayNameFromFields({ first_name: 'John' })).toBe('John');
  });

  it('falls back to email when no name parts are present', () => {
    expect(displayNameFromFields({ email: 'john@example.com' })).toBe(
      'john@example.com'
    );
  });

  it('falls back to "Contact" when nothing is present', () => {
    expect(displayNameFromFields({})).toBe('Contact');
  });

  it('prefers the assembled name over email when both are present', () => {
    expect(
      displayNameFromFields({ first_name: 'John', email: 'john@example.com' })
    ).toBe('John');
  });
});

describe('stageExtractionContacts', () => {
  it('skips clarify actions and returns null', async () => {
    const contacts = [{ action: 'clarify', fields: {} }] as any;
    const result = await stageExtractionContacts(contacts, null);
    expect(result).toBeNull();
    expect(stageLinkSuggestionMock).not.toHaveBeenCalled();
  });

  it('returns an error when a link proposal is missing existing_entity_id', async () => {
    const contacts = [
      { action: 'link', fields: {}, suggestion_id: 'sugg-1' },
    ] as any;
    const result = await stageExtractionContacts(contacts, null);
    expect(result).toBe('Link proposal missing existing entity reference');
  });

  it('returns an error when a link proposal is missing suggestion_id', async () => {
    const contacts = [
      { action: 'link', fields: {}, existing_entity_id: 'ent-1' },
    ] as any;
    const result = await stageExtractionContacts(contacts, null);
    expect(result).toBe('Link proposal missing existing entity reference');
  });

  it('stages a valid link proposal with the display name and returns null', async () => {
    const contacts = [
      {
        action: 'link',
        fields: { first_name: 'Jane', last_name: 'Roe' },
        existing_entity_id: 'ent-1',
        suggestion_id: 'sugg-1',
      },
    ] as any;
    const result = await stageExtractionContacts(contacts, null);
    expect(result).toBeNull();
    expect(stageLinkSuggestionMock).toHaveBeenCalledWith(
      'sugg-1',
      'ent-1',
      'Jane Roe'
    );
  });

  it('returns an error for a create action when the suggestion service is unavailable', async () => {
    const contacts = [
      { action: 'create', fields: { first_name: 'Jane' } },
    ] as any;
    const result = await stageExtractionContacts(contacts, null);
    expect(result).toBe('Suggestion service not available');
  });

  it('returns the service error when createSuggestion fails', async () => {
    const svc = {
      createSuggestion: vi
        .fn()
        .mockResolvedValue({ success: false, error: 'db down' }),
    };
    const contacts = [
      { action: 'create', fields: { first_name: 'Jane' } },
    ] as any;
    const result = await stageExtractionContacts(contacts, svc as any);
    expect(result).toBe('db down');
  });

  it('falls back to a generic error when createSuggestion fails without a message', async () => {
    const svc = {
      createSuggestion: vi.fn().mockResolvedValue({ success: false }),
    };
    const contacts = [
      { action: 'create', fields: { first_name: 'Jane' } },
    ] as any;
    const result = await stageExtractionContacts(contacts, svc as any);
    expect(result).toBe('Failed to stage suggestion');
  });

  it('builds the flat suggestion payload with a company sub-object at confidence 0.8, and replaces the throwaway id', async () => {
    const svc = {
      createSuggestion: vi
        .fn()
        .mockResolvedValue({ success: true, data: { id: 'ai-sugg-1' } }),
    };
    const contact = {
      action: 'create',
      suggestion_id: 'throwaway-uuid',
      fields: {
        first_name: 'Jane',
        last_name: 'Roe',
        title: 'CTO',
        email: 'jane@example.com',
        phone: '+15551234',
        company: 'Acme Inc',
      },
    } as any;

    const result = await stageExtractionContacts([contact], svc as any);

    expect(result).toBeNull();
    expect(svc.createSuggestion).toHaveBeenCalledWith({
      suggestionType: 'contact',
      payload: {
        first_name: 'Jane',
        last_name: 'Roe',
        title: 'CTO',
        email: 'jane@example.com',
        phone: '+15551234',
        company: { company_name: 'Acme Inc', confidence: 0.8 },
      },
      confidence: 0.8,
      sourceContext: 'chat-extraction',
    });
    expect(contact.suggestion_id).toBe('ai-sugg-1');
  });

  it('omits falsy fields from the payload rather than sending empty strings', async () => {
    const svc = {
      createSuggestion: vi
        .fn()
        .mockResolvedValue({ success: true, data: { id: 'ai-sugg-2' } }),
    };
    const contact = { action: 'create', fields: { first_name: 'Jane' } } as any;

    await stageExtractionContacts([contact], svc as any);

    expect(svc.createSuggestion).toHaveBeenCalledWith({
      suggestionType: 'contact',
      payload: { first_name: 'Jane' },
      confidence: 0.8,
      sourceContext: 'chat-extraction',
    });
  });

  it('stops at the first failing contact and does not process subsequent items', async () => {
    const svc = {
      createSuggestion: vi
        .fn()
        .mockResolvedValue({ success: false, error: 'boom' }),
    };
    const contacts = [
      { action: 'create', fields: { first_name: 'A' } },
      { action: 'create', fields: { first_name: 'B' } },
    ] as any;

    const result = await stageExtractionContacts(contacts, svc as any);

    expect(result).toBe('boom');
    expect(svc.createSuggestion).toHaveBeenCalledTimes(1);
  });
});

describe('resolveStagedLinkItem', () => {
  it('returns null when the id is not a staged link', () => {
    getStagedLinkSuggestionMock.mockReturnValue(null);
    const result = resolveStagedLinkItem('sugg-1', 'confirm');
    expect(result).toBeNull();
    expect(clearStagedLinkSuggestionMock).not.toHaveBeenCalled();
  });

  it('confirms a staged link: returns entity id/name, marks linked, and clears the stage', () => {
    getStagedLinkSuggestionMock.mockReturnValue({
      existing_entity_id: 'ent-9',
      entity_name: 'Jane Roe',
    });

    const result = resolveStagedLinkItem('sugg-1', 'confirm');

    expect(result).toEqual({
      suggestion_id: 'sugg-1',
      action: 'confirm',
      success: true,
      entity_id: 'ent-9',
      entity_name: 'Jane Roe',
      linked: true,
    });
    expect(clearStagedLinkSuggestionMock).toHaveBeenCalledWith('sugg-1');
  });

  it('dismisses a staged link without exposing entity info, and still clears the stage', () => {
    getStagedLinkSuggestionMock.mockReturnValue({
      existing_entity_id: 'ent-9',
      entity_name: 'Jane Roe',
    });

    const result = resolveStagedLinkItem('sugg-1', 'dismiss');

    expect(result).toEqual({
      suggestion_id: 'sugg-1',
      action: 'dismiss',
      success: true,
    });
    expect(clearStagedLinkSuggestionMock).toHaveBeenCalledWith('sugg-1');
  });
});

describe('processBatchItems', () => {
  it('resolves a staged link item without calling the suggestion service or broadcasting', async () => {
    getStagedLinkSuggestionMock.mockReturnValue({
      existing_entity_id: 'ent-1',
      entity_name: 'Jane',
    });
    const svc = { approveSuggestion: vi.fn(), dismissSuggestion: vi.fn() };

    const results = await processBatchItems(
      [{ suggestion_id: 'sugg-1', action: 'confirm' }],
      svc as any,
      'user-1'
    );

    expect(results).toEqual([
      {
        suggestion_id: 'sugg-1',
        action: 'confirm',
        success: true,
        entity_id: 'ent-1',
        entity_name: 'Jane',
        linked: true,
      },
    ]);
    expect(svc.approveSuggestion).not.toHaveBeenCalled();
    expect(broadcastKgChangeMock).not.toHaveBeenCalled();
  });

  it('confirms a persisted suggestion and broadcasts kg:change with the created entity', async () => {
    const svc = {
      approveSuggestion: vi.fn().mockResolvedValue({
        success: true,
        data: { entity: { id: 'ent-2', type: 'Contact', name: 'Jane Roe' } },
      }),
      dismissSuggestion: vi.fn(),
    };

    const results = await processBatchItems(
      [{ suggestion_id: 'sugg-2', action: 'confirm' }],
      svc as any,
      'user-1'
    );

    expect(svc.approveSuggestion).toHaveBeenCalledWith('sugg-2', 'user-1');
    expect(results).toEqual([
      {
        suggestion_id: 'sugg-2',
        action: 'confirm',
        success: true,
        entity_id: 'ent-2',
        entity_name: 'Jane Roe',
      },
    ]);
    expect(broadcastKgChangeMock).toHaveBeenCalledWith({
      entityType: 'Contact',
      operation: 'created',
      entityId: 'ent-2',
    });
  });

  it('defaults the broadcast entityType to "contact" when the entity has no type', async () => {
    const svc = {
      approveSuggestion: vi.fn().mockResolvedValue({
        success: true,
        data: { entity: { id: 'ent-3' } },
      }),
      dismissSuggestion: vi.fn(),
    };

    await processBatchItems(
      [{ suggestion_id: 'sugg-3', action: 'confirm' }],
      svc as any,
      'user-1'
    );

    expect(broadcastKgChangeMock).toHaveBeenCalledWith({
      entityType: 'contact',
      operation: 'created',
      entityId: 'ent-3',
    });
  });

  it('treats an undefined approveSuggestion result as success (result?.success ?? true) and skips the broadcast', async () => {
    const svc = {
      approveSuggestion: vi.fn().mockResolvedValue(undefined),
      dismissSuggestion: vi.fn(),
    };

    const results = await processBatchItems(
      [{ suggestion_id: 'sugg-4', action: 'confirm' }],
      svc as any,
      'user-1'
    );

    expect(results).toEqual([
      { suggestion_id: 'sugg-4', action: 'confirm', success: true },
    ]);
    expect(broadcastKgChangeMock).not.toHaveBeenCalled();
  });

  it('does not broadcast when approveSuggestion succeeds without an entity id', async () => {
    const svc = {
      approveSuggestion: vi.fn().mockResolvedValue({ success: true, data: {} }),
      dismissSuggestion: vi.fn(),
    };

    await processBatchItems(
      [{ suggestion_id: 'sugg-5', action: 'confirm' }],
      svc as any,
      'user-1'
    );

    expect(broadcastKgChangeMock).not.toHaveBeenCalled();
  });

  it('dismisses a non-staged suggestion via the suggestion service', async () => {
    const svc = {
      approveSuggestion: vi.fn(),
      dismissSuggestion: vi.fn().mockResolvedValue(undefined),
    };

    const results = await processBatchItems(
      [{ suggestion_id: 'sugg-6', action: 'dismiss' }],
      svc as any,
      'user-1'
    );

    expect(svc.dismissSuggestion).toHaveBeenCalledWith('sugg-6', 'user-1');
    expect(results).toEqual([
      { suggestion_id: 'sugg-6', action: 'dismiss', success: true },
    ]);
  });

  it('routes any non-"confirm" action through the dismiss branch', async () => {
    const svc = {
      approveSuggestion: vi.fn(),
      dismissSuggestion: vi.fn().mockResolvedValue(undefined),
    };

    const results = await processBatchItems(
      [{ suggestion_id: 'sugg-x', action: 'reject' }],
      svc as any,
      'user-1'
    );

    expect(svc.dismissSuggestion).toHaveBeenCalledWith('sugg-x', 'user-1');
    expect(results[0]).toEqual({
      suggestion_id: 'sugg-x',
      action: 'dismiss',
      success: true,
    });
  });

  it('captures a thrown Error message as a failed item without stopping the batch', async () => {
    const svc = {
      approveSuggestion: vi
        .fn()
        .mockRejectedValue(new Error('approval exploded')),
      dismissSuggestion: vi.fn().mockResolvedValue(undefined),
    };

    const results = await processBatchItems(
      [
        { suggestion_id: 'sugg-7', action: 'confirm' },
        { suggestion_id: 'sugg-8', action: 'dismiss' },
      ],
      svc as any,
      'user-1'
    );

    expect(results[0]).toEqual({
      suggestion_id: 'sugg-7',
      action: 'confirm',
      success: false,
      error: 'approval exploded',
    });
    // the batch keeps going after an item throws
    expect(svc.dismissSuggestion).toHaveBeenCalledWith('sugg-8', 'user-1');
  });

  it('stringifies a non-Error throw', async () => {
    const svc = {
      approveSuggestion: vi.fn().mockRejectedValue('plain string failure'),
      dismissSuggestion: vi.fn(),
    };

    const results = await processBatchItems(
      [{ suggestion_id: 'sugg-9', action: 'confirm' }],
      svc as any,
      'user-1'
    );

    expect(results[0].error).toBe('plain string failure');
  });
});

describe('normalizeTagName', () => {
  it('trims outer whitespace', () => {
    expect(normalizeTagName('  Tech  ')).toBe('Tech');
  });

  it('collapses internal whitespace runs to a single space', () => {
    expect(normalizeTagName('Tech    Team')).toBe('Tech Team');
  });

  it('collapses tabs and newlines into a single space', () => {
    expect(normalizeTagName('Tech\t\nTeam')).toBe('Tech Team');
  });

  it('strips C0 control characters', () => {
    expect(normalizeTagName('Tech')).toBe('Tech');
  });

  it('strips zero-width joiners', () => {
    expect(normalizeTagName('Te​ch')).toBe('Tech');
  });

  it('strips a leading BOM', () => {
    expect(normalizeTagName('﻿Tech')).toBe('Tech');
  });

  it('NFC-normalizes decomposed unicode to match the precomposed form', () => {
    const decomposed = 'élite'; // e + combining acute accent (NFD)
    const precomposed = 'élite'; // é (NFC)
    expect(normalizeTagName(decomposed)).toBe('élite');
    expect(normalizeTagName(decomposed)).toBe(normalizeTagName(precomposed));
  });

  it('returns an empty string for whitespace-only input', () => {
    expect(normalizeTagName('   ')).toBe('');
  });
});

describe('resolveTagEntityIds', () => {
  function makeServices(
    overrides: Partial<ChatHelperServices> = {}
  ): ChatHelperServices {
    return {
      kgEntityService: { createEntity: vi.fn() },
      kgRelationshipService: null,
      noteFileService: null,
      db: null,
      ...overrides,
    } as ChatHelperServices;
  }

  it('returns an empty array when kgEntityService is unavailable, even for an apply-existing tag (documents the top-level guard)', async () => {
    const services = makeServices({ kgEntityService: null });

    const result = await resolveTagEntityIds(
      [
        {
          name: 'Existing',
          action: 'apply-existing',
          existing_entity_id: 'tag-1',
        },
      ],
      services
    );

    expect(result).toEqual([]);
  });

  it('skips dismissed tags', async () => {
    const services = makeServices();

    const result = await resolveTagEntityIds(
      [{ name: 'Nope', action: 'dismiss' }],
      services
    );

    expect(result).toEqual([]);
    expect(services.kgEntityService!.createEntity).not.toHaveBeenCalled();
  });

  it('resolves apply-existing tags to their existing_entity_id without creating anything', async () => {
    const services = makeServices();

    const result = await resolveTagEntityIds(
      [
        {
          name: 'Existing',
          action: 'apply-existing',
          existing_entity_id: 'tag-1',
        },
      ],
      services
    );

    expect(result).toEqual(['tag-1']);
    expect(services.kgEntityService!.createEntity).not.toHaveBeenCalled();
  });

  it('drops an apply-existing tag with no existing_entity_id', async () => {
    const services = makeServices();

    const result = await resolveTagEntityIds(
      [{ name: 'Existing', action: 'apply-existing' }],
      services
    );

    expect(result).toEqual([]);
  });

  it('creates a new tag, broadcasts kg:change, and includes the new id', async () => {
    const services = makeServices();
    (services.kgEntityService!.createEntity as any).mockResolvedValue({
      success: true,
      data: { id: 'tag-new' },
    });

    const result = await resolveTagEntityIds(
      [{ name: '  Fresh Tag  ', action: 'create-new' }],
      services
    );

    expect(result).toEqual(['tag-new']);
    expect(services.kgEntityService!.createEntity).toHaveBeenCalledWith('Tag', {
      name: 'Fresh Tag',
      color: generateTagColor('Fresh Tag'),
    });
    expect(broadcastKgChangeMock).toHaveBeenCalledWith({
      entityType: 'tag',
      operation: 'created',
      entityId: 'tag-new',
    });
  });

  it('does not add a tag id or broadcast when createEntity reports failure', async () => {
    const services = makeServices();
    (services.kgEntityService!.createEntity as any).mockResolvedValue({
      success: false,
    });

    const result = await resolveTagEntityIds(
      [{ name: 'Fresh Tag', action: 'create-new' }],
      services
    );

    expect(result).toEqual([]);
    expect(broadcastKgChangeMock).not.toHaveBeenCalled();
  });

  it('swallows a createEntity rejection and does not broadcast', async () => {
    const services = makeServices();
    (services.kgEntityService!.createEntity as any).mockRejectedValue(
      new Error('db down')
    );

    const result = await resolveTagEntityIds(
      [{ name: 'Fresh Tag', action: 'create-new' }],
      services
    );

    expect(result).toEqual([]);
    expect(broadcastKgChangeMock).not.toHaveBeenCalled();
  });

  it('drops a tag whose name is empty after normalization without calling createEntity', async () => {
    const services = makeServices();

    const result = await resolveTagEntityIds(
      [{ name: '   ', action: 'create-new' }],
      services
    );

    expect(result).toEqual([]);
    expect(services.kgEntityService!.createEntity).not.toHaveBeenCalled();
  });

  it('processes multiple tags and returns only the successfully resolved ids, in order', async () => {
    const services = makeServices();
    (services.kgEntityService!.createEntity as any).mockResolvedValue({
      success: true,
      data: { id: 'tag-b' },
    });

    const result = await resolveTagEntityIds(
      [
        { name: 'A', action: 'apply-existing', existing_entity_id: 'tag-a' },
        { name: 'Skip me', action: 'dismiss' },
        { name: 'B', action: 'create-new' },
      ],
      services
    );

    expect(result).toEqual(['tag-a', 'tag-b']);
  });
});

describe('createTagRelations', () => {
  it('no-ops when kgRelationshipService is unavailable', async () => {
    const services = {
      kgRelationshipService: null,
    } as unknown as ChatHelperServices;
    await expect(
      createTagRelations(['ent-1'], ['tag-1'], services)
    ).resolves.toBeUndefined();
  });

  it('creates one tagged_with relation per entity/tag pair', async () => {
    const createRelation = vi.fn().mockResolvedValue({ success: true });
    const services = {
      kgRelationshipService: { createRelation },
    } as unknown as ChatHelperServices;

    await createTagRelations(['ent-1', 'ent-2'], ['tag-1'], services);

    expect(createRelation).toHaveBeenCalledTimes(2);
    expect(createRelation).toHaveBeenNthCalledWith(1, {
      from: 'ent-1',
      to: 'tag-1',
      type: 'tagged_with',
    });
    expect(createRelation).toHaveBeenNthCalledWith(2, {
      from: 'ent-2',
      to: 'tag-1',
      type: 'tagged_with',
    });
  });

  it('continues creating remaining relations after one pair throws', async () => {
    const createRelation = vi
      .fn()
      .mockRejectedValueOnce(new Error('constraint violation'))
      .mockResolvedValue({ success: true });
    const services = {
      kgRelationshipService: { createRelation },
    } as unknown as ChatHelperServices;

    await createTagRelations(['ent-1', 'ent-2'], ['tag-1'], services);

    expect(createRelation).toHaveBeenCalledTimes(2);
  });

  it('broadcasts kg:change once per entity that gained a tagged_with relation', async () => {
    const createRelation = vi.fn().mockResolvedValue({ success: true });
    const services = {
      kgRelationshipService: { createRelation },
    } as unknown as ChatHelperServices;

    await createTagRelations(['ent-1', 'ent-2'], ['tag-1', 'tag-2'], services);

    // Per ENTITY, not per (entity, tag) pair: 2 entities × 2 tags = 4
    // relations but only 2 invalidations.
    expect(broadcastKgChangeMock).toHaveBeenCalledTimes(2);
    expect(broadcastKgChangeMock).toHaveBeenCalledWith({
      entityType: 'contact',
      operation: 'updated',
      entityId: 'ent-1',
    });
    expect(broadcastKgChangeMock).toHaveBeenCalledWith({
      entityType: 'contact',
      operation: 'updated',
      entityId: 'ent-2',
    });
  });

  it('does not broadcast for an entity whose every relation creation failed', async () => {
    const createRelation = vi
      .fn()
      .mockImplementation(async ({ from }: { from: string }) => {
        if (from === 'ent-bad') throw new Error('constraint violation');
        return { success: true };
      });
    const services = {
      kgRelationshipService: { createRelation },
    } as unknown as ChatHelperServices;

    await createTagRelations(['ent-bad', 'ent-ok'], ['tag-1'], services);

    expect(broadcastKgChangeMock).toHaveBeenCalledTimes(1);
    expect(broadcastKgChangeMock).toHaveBeenCalledWith({
      entityType: 'contact',
      operation: 'updated',
      entityId: 'ent-ok',
    });
  });
});

describe('createEventNoteWithRelations', () => {
  function makeServices(
    overrides: Partial<ChatHelperServices> = {}
  ): ChatHelperServices {
    return {
      kgEntityService: null,
      kgRelationshipService: null,
      noteFileService: { getNotesDir: vi.fn().mockReturnValue('/notes') },
      db: { db: {} } as any,
      ...overrides,
    } as ChatHelperServices;
  }

  it('returns undefined when noteFileService is unavailable', async () => {
    const services = makeServices({ noteFileService: null });

    const result = await createEventNoteWithRelations({
      params: { event_title: 'Meetup', event_date: '2026-01-01' },
      confirmedEntityIds: ['ent-1'],
      confirmedContacts: [{ name: 'Jane', entity_id: 'ent-1' }],
      services,
    });

    expect(result).toBeUndefined();
    expect(chatNoteServiceConstructorMock).not.toHaveBeenCalled();
  });

  it('filters confirmedContacts to only confirmed entity ids and passes non-dismissed tag names', async () => {
    createEventNoteMock.mockResolvedValue({
      success: true,
      data: { note_id: 'note-1', relative_path: 'chat-events/note.md' },
    });
    const services = makeServices();

    await createEventNoteWithRelations({
      params: {
        event_title: 'Conference',
        event_date: '2026-02-02',
        tags: [
          { name: 'Networking', action: 'create-new' },
          { name: 'Skip', action: 'dismiss' },
        ],
      },
      confirmedEntityIds: ['ent-1'],
      confirmedContacts: [
        { name: 'Jane', entity_id: 'ent-1' },
        { name: 'John', entity_id: 'ent-2' }, // not confirmed — must be filtered out
      ],
      services,
    });

    expect(chatNoteServiceConstructorMock).toHaveBeenCalledWith('/notes');
    expect(createEventNoteMock).toHaveBeenCalledWith({
      event_title: 'Conference',
      event_date: '2026-02-02',
      contacts: [{ name: 'Jane', entity_id: 'ent-1' }],
      tags: ['Networking'],
    });
  });

  it('defaults event_date to today (YYYY-MM-DD) when not supplied', async () => {
    createEventNoteMock.mockResolvedValue({
      success: true,
      data: { note_id: 'note-1', relative_path: 'p.md' },
    });
    const services = makeServices();
    const today = new Date().toISOString().slice(0, 10);

    await createEventNoteWithRelations({
      params: { event_title: 'Meetup' },
      confirmedEntityIds: [],
      confirmedContacts: [],
      services,
    });

    expect(createEventNoteMock).toHaveBeenCalledWith(
      expect.objectContaining({ event_date: today })
    );
  });

  it('returns undefined when note creation fails, and never touches ObservationRepository', async () => {
    createEventNoteMock.mockResolvedValue({
      success: false,
      error: 'disk full',
    });
    const services = makeServices();

    const result = await createEventNoteWithRelations({
      params: { event_title: 'Meetup', event_date: '2026-01-01' },
      confirmedEntityIds: ['ent-1'],
      confirmedContacts: [{ name: 'Jane', entity_id: 'ent-1' }],
      services,
    });

    expect(result).toBeUndefined();
    expect(observationRepoConstructorMock).not.toHaveBeenCalled();
  });

  it('creates a note_reference observation per confirmed entity with the exact field shape', async () => {
    createEventNoteMock.mockResolvedValue({
      success: true,
      data: { note_id: 'note-1', relative_path: 'chat-events/note.md' },
    });
    const services = makeServices();

    const result = await createEventNoteWithRelations({
      params: { event_title: 'Meetup', event_date: '2026-01-01' },
      confirmedEntityIds: ['ent-1', 'ent-2'],
      confirmedContacts: [
        { name: 'Jane', entity_id: 'ent-1' },
        { name: 'John', entity_id: 'ent-2' },
      ],
      services,
    });

    expect(result).toBe('chat-events/note.md');
    expect(observationRepoConstructorMock).toHaveBeenCalledWith(services.db);
    expect(observationCreateMock).toHaveBeenCalledTimes(2);
    expect(observationCreateMock).toHaveBeenNthCalledWith(1, {
      id: 'fixed-observation-id',
      entity_id: 'ent-1',
      observation_type: 'fact',
      category: 'note_reference',
      content: 'chat-events/note.md',
      properties: { note_id: 'note-1', note_title: 'Meetup' },
      confidence: 1,
      source: 'chat',
    });
  });

  it('skips observation creation when db is unavailable but still returns the note path', async () => {
    createEventNoteMock.mockResolvedValue({
      success: true,
      data: { note_id: 'note-1', relative_path: 'p.md' },
    });
    const services = makeServices({ db: null });

    const result = await createEventNoteWithRelations({
      params: { event_title: 'Meetup', event_date: '2026-01-01' },
      confirmedEntityIds: ['ent-1'],
      confirmedContacts: [{ name: 'Jane', entity_id: 'ent-1' }],
      services,
    });

    expect(result).toBe('p.md');
    expect(observationRepoConstructorMock).not.toHaveBeenCalled();
  });

  it('continues creating observations for remaining entities after one throws', async () => {
    createEventNoteMock.mockResolvedValue({
      success: true,
      data: { note_id: 'note-1', relative_path: 'p.md' },
    });
    observationCreateMock.mockImplementationOnce(() => {
      throw new Error('write failed');
    });
    const services = makeServices();

    const result = await createEventNoteWithRelations({
      params: { event_title: 'Meetup', event_date: '2026-01-01' },
      confirmedEntityIds: ['ent-1', 'ent-2'],
      confirmedContacts: [
        { name: 'Jane', entity_id: 'ent-1' },
        { name: 'John', entity_id: 'ent-2' },
      ],
      services,
    });

    expect(observationCreateMock).toHaveBeenCalledTimes(2);
    // the note itself was already created — a per-entity observation
    // failure must not roll back the returned path.
    expect(result).toBe('p.md');
  });
});

describe('approveSuggestionWithBroadcast', () => {
  it('returns the raw (undefined) result and skips the broadcast when approveSuggestion resolves undefined', async () => {
    const svc = { approveSuggestion: vi.fn().mockResolvedValue(undefined) };

    const result = await approveSuggestionWithBroadcast(
      svc as any,
      'sugg-1',
      'user-1'
    );

    expect(result).toBeUndefined();
    expect(broadcastKgChangeMock).not.toHaveBeenCalled();
  });

  it('returns the result and skips the broadcast when approval failed', async () => {
    const svc = {
      approveSuggestion: vi
        .fn()
        .mockResolvedValue({ success: false, error: 'nope' }),
    };

    const result = await approveSuggestionWithBroadcast(
      svc as any,
      'sugg-1',
      'user-1'
    );

    expect(result).toEqual({ success: false, error: 'nope' });
    expect(broadcastKgChangeMock).not.toHaveBeenCalled();
  });

  it('skips the broadcast when approval succeeded but no entity id was created', async () => {
    const svc = {
      approveSuggestion: vi.fn().mockResolvedValue({ success: true, data: {} }),
    };

    await approveSuggestionWithBroadcast(svc as any, 'sugg-1', 'user-1');

    expect(broadcastKgChangeMock).not.toHaveBeenCalled();
  });

  it('broadcasts the created entity, defaulting entityType to "contact" when missing', async () => {
    const svc = {
      approveSuggestion: vi.fn().mockResolvedValue({
        success: true,
        data: { entity: { id: 'ent-1' } },
      }),
    };

    const result = await approveSuggestionWithBroadcast(
      svc as any,
      'sugg-1',
      'user-1'
    );

    expect(svc.approveSuggestion).toHaveBeenCalledWith('sugg-1', 'user-1');
    expect(broadcastKgChangeMock).toHaveBeenCalledTimes(1);
    expect(broadcastKgChangeMock).toHaveBeenCalledWith({
      entityType: 'contact',
      operation: 'created',
      entityId: 'ent-1',
    });
    expect(result).toEqual({
      success: true,
      data: { entity: { id: 'ent-1' } },
    });
  });

  it('also broadcasts email and company side-entities when present, in order', async () => {
    const svc = {
      approveSuggestion: vi.fn().mockResolvedValue({
        success: true,
        data: {
          entity: { id: 'ent-1', type: 'Contact' },
          emailEntity: { id: 'email-1', type: 'Email' },
          companyEntity: { id: 'company-1', type: 'Company' },
        },
      }),
    };

    await approveSuggestionWithBroadcast(svc as any, 'sugg-1', 'user-1');

    expect(broadcastKgChangeMock).toHaveBeenCalledTimes(3);
    expect(broadcastKgChangeMock).toHaveBeenNthCalledWith(1, {
      entityType: 'Contact',
      operation: 'created',
      entityId: 'ent-1',
    });
    expect(broadcastKgChangeMock).toHaveBeenNthCalledWith(2, {
      entityType: 'Email',
      operation: 'created',
      entityId: 'email-1',
    });
    expect(broadcastKgChangeMock).toHaveBeenNthCalledWith(3, {
      entityType: 'Company',
      operation: 'created',
      entityId: 'company-1',
    });
  });

  it('defaults a side-entity type to "entity" and skips one with no id', async () => {
    const svc = {
      approveSuggestion: vi.fn().mockResolvedValue({
        success: true,
        data: {
          entity: { id: 'ent-1' },
          emailEntity: { id: 'email-1' }, // no type -> defaults to 'entity'
          companyEntity: {}, // no id -> must be skipped entirely
        },
      }),
    };

    await approveSuggestionWithBroadcast(svc as any, 'sugg-1', 'user-1');

    expect(broadcastKgChangeMock).toHaveBeenCalledTimes(2);
    expect(broadcastKgChangeMock).toHaveBeenNthCalledWith(2, {
      entityType: 'entity',
      operation: 'created',
      entityId: 'email-1',
    });
  });
});

describe('resolveBatchEventNote', () => {
  function makeServices(
    overrides: Partial<ChatHelperServices> = {}
  ): ChatHelperServices {
    return {
      kgEntityService: null,
      kgRelationshipService: null,
      noteFileService: { getNotesDir: vi.fn().mockReturnValue('/notes') },
      db: null,
      ...overrides,
    } as ChatHelperServices;
  }

  it('returns undefined immediately when no entities were confirmed, without touching session/note services', async () => {
    const getSessionService = vi.fn();
    const getNoteService = vi.fn();

    const result = await resolveBatchEventNote({
      params: {},
      confirmedEntityIds: [],
      confirmedContacts: [],
      services: makeServices(),
      getSessionService,
      getNoteService,
    });

    expect(result).toBeUndefined();
    expect(getSessionService).not.toHaveBeenCalled();
    expect(getNoteService).not.toHaveBeenCalled();
  });

  it('creates a new event note when create_event_note + event_title are set', async () => {
    createEventNoteMock.mockResolvedValue({
      success: true,
      data: { note_id: 'note-1', relative_path: 'p.md' },
    });

    const result = await resolveBatchEventNote({
      params: {
        create_event_note: true,
        event_title: 'Meetup',
        event_date: '2026-01-01',
      },
      confirmedEntityIds: ['ent-1'],
      confirmedContacts: [{ name: 'Jane', entity_id: 'ent-1' }],
      services: makeServices(),
      getSessionService: vi.fn(),
      getNoteService: vi.fn(),
    });

    expect(result).toBe('p.md');
  });

  it('returns undefined when there is no session_id and no new-note request', async () => {
    const result = await resolveBatchEventNote({
      params: {},
      confirmedEntityIds: ['ent-1'],
      confirmedContacts: [{ name: 'Jane', entity_id: 'ent-1' }],
      services: makeServices(),
      getSessionService: vi.fn(),
      getNoteService: vi.fn(),
    });

    expect(result).toBeUndefined();
  });

  it('returns undefined when the session service is unavailable', async () => {
    const result = await resolveBatchEventNote({
      params: { session_id: 'sess-1' },
      confirmedEntityIds: ['ent-1'],
      confirmedContacts: [{ name: 'Jane', entity_id: 'ent-1' }],
      services: makeServices(),
      getSessionService: () => null,
      getNoteService: vi.fn(),
    });

    expect(result).toBeUndefined();
  });

  it('returns undefined when the session has no existing note path', async () => {
    const getEventNotePath = vi.fn().mockReturnValue(undefined);

    const result = await resolveBatchEventNote({
      params: { session_id: 'sess-1' },
      confirmedEntityIds: ['ent-1'],
      confirmedContacts: [{ name: 'Jane', entity_id: 'ent-1' }],
      services: makeServices(),
      getSessionService: () => ({ getEventNotePath }) as any,
      getNoteService: vi.fn(),
    });

    expect(result).toBeUndefined();
    expect(getEventNotePath).toHaveBeenCalledWith('sess-1');
  });

  it('returns undefined when the note service is unavailable', async () => {
    const getEventNotePath = vi.fn().mockReturnValue('chat-events/existing.md');

    const result = await resolveBatchEventNote({
      params: { session_id: 'sess-1' },
      confirmedEntityIds: ['ent-1'],
      confirmedContacts: [{ name: 'Jane', entity_id: 'ent-1' }],
      services: makeServices(),
      getSessionService: () => ({ getEventNotePath }) as any,
      getNoteService: () => null,
    });

    expect(result).toBeUndefined();
  });

  it('appends every confirmed contact to the existing note and returns its path', async () => {
    const getEventNotePath = vi.fn().mockReturnValue('chat-events/existing.md');
    const appendContactToNote = vi.fn().mockResolvedValue({ success: true });
    const contacts = [
      { name: 'Jane', entity_id: 'ent-1' },
      { name: 'John', entity_id: 'ent-2' },
    ];

    const result = await resolveBatchEventNote({
      params: { session_id: 'sess-1' },
      confirmedEntityIds: ['ent-1', 'ent-2'],
      confirmedContacts: contacts,
      services: makeServices(),
      getSessionService: () => ({ getEventNotePath }) as any,
      getNoteService: () => ({ appendContactToNote }) as any,
    });

    expect(result).toBe('chat-events/existing.md');
    expect(appendContactToNote).toHaveBeenCalledTimes(2);
    expect(appendContactToNote).toHaveBeenNthCalledWith(
      1,
      'chat-events/existing.md',
      contacts[0]
    );
    expect(appendContactToNote).toHaveBeenNthCalledWith(
      2,
      'chat-events/existing.md',
      contacts[1]
    );
  });

  it('keeps appending remaining contacts and still returns the note path after one append fails', async () => {
    const getEventNotePath = vi.fn().mockReturnValue('chat-events/existing.md');
    const appendContactToNote = vi
      .fn()
      .mockResolvedValueOnce({
        success: false,
        error: 'Contacts line not found',
      })
      .mockResolvedValueOnce({ success: true });

    const result = await resolveBatchEventNote({
      params: { session_id: 'sess-1' },
      confirmedEntityIds: ['ent-1', 'ent-2'],
      confirmedContacts: [
        { name: 'Jane', entity_id: 'ent-1' },
        { name: 'John', entity_id: 'ent-2' },
      ],
      services: makeServices(),
      getSessionService: () => ({ getEventNotePath }) as any,
      getNoteService: () => ({ appendContactToNote }) as any,
    });

    expect(result).toBe('chat-events/existing.md');
    expect(appendContactToNote).toHaveBeenCalledTimes(2);
  });
});

describe('buildBatchConfirmResponse', () => {
  it('returns success:true for an empty items array (vacuously — nothing failed)', () => {
    const result = buildBatchConfirmResponse([], undefined, 0);
    expect(result).toEqual({
      success: true,
      data: { items: [], note_path: undefined, tags_applied: 0 },
    });
  });

  it('returns success:false with an aggregated error when every item failed', () => {
    const items: BatchItemResult[] = [
      { suggestion_id: 'a', action: 'confirm', success: false, error: 'x' },
      { suggestion_id: 'b', action: 'dismiss', success: false, error: 'y' },
    ];

    const result = buildBatchConfirmResponse(items, 'note.md', 2);

    expect(result).toEqual({
      success: false,
      error: 'All batch items failed',
      data: { items, note_path: 'note.md', tags_applied: 2 },
    });
  });

  it('returns success:true when at least one item succeeded, even if others failed', () => {
    const items: BatchItemResult[] = [
      { suggestion_id: 'a', action: 'confirm', success: true },
      { suggestion_id: 'b', action: 'dismiss', success: false, error: 'y' },
    ];

    const result = buildBatchConfirmResponse(items, 'note.md', 1);

    expect(result).toEqual({
      success: true,
      data: { items, note_path: 'note.md', tags_applied: 1 },
    });
  });
});
