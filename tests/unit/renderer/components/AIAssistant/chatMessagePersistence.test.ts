// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  collectConfirmedEntitiesFromHistory,
  extractReferencedEntityIds,
  rehydrateStoredMessage,
  toPersistableType,
} from '../../../../../src/renderer/src/components/AIAssistant/hooks/chatMessagePersistence';
import type { StoredChatMessage } from '../../../../../src/renderer/src/ipc/chatClient';
import type { ChatMessageData } from '../../../../../src/renderer/src/components/AIAssistant/hooks/chatMessageBuilders';

describe('toPersistableType', () => {
  it.each([
    'user',
    'assistant',
    'preview-card',
    'batch-preview-card',
    'enrichment-preview-card',
  ] as const)('returns %s unchanged', (type) => {
    expect(toPersistableType(type)).toBe(type);
  });

  it('collapses renderer-only meta-types (e.g. query-result) to assistant', () => {
    expect(toPersistableType('query-result')).toBe('assistant');
    expect(toPersistableType('unknown-future-type')).toBe('assistant');
  });
});

describe('rehydrateStoredMessage (P-36)', () => {
  // P-36 regression: if the renderer doesn't parse stored content back
  // into a typed message, preview cards render as raw JSON blobs after
  // session restore — the exact bug this helper prevents.

  it('rehydrates plain user messages as literal text', () => {
    const stored: StoredChatMessage = {
      id: 'u-1',
      type: 'user',
      content: 'Met Sarah at YC dinner',
      createdAt: '2026-04-18T10:00:00Z',
    };
    const msg = rehydrateStoredMessage(stored);
    expect(msg).not.toBeNull();
    expect(msg!.content).toBe('Met Sarah at YC dinner');
    expect(msg!.type).toBe('user');
    expect(msg!.previewData).toBeUndefined();
  });

  it('rehydrates preview-card messages into structured data', () => {
    const previewPayload = {
      suggestedEntityId: 'ent-1',
      firstName: 'Sarah',
      lastName: 'Chen',
    };
    const stored: StoredChatMessage = {
      id: 'p-1',
      type: 'preview-card',
      content: JSON.stringify(previewPayload),
      createdAt: '2026-04-18T10:01:00Z',
    };
    const msg = rehydrateStoredMessage(stored);
    expect(msg).not.toBeNull();
    expect(msg!.type).toBe('preview-card');
    expect(msg!.previewData).toEqual(previewPayload);
    // Content is cleared so the renderer doesn't accidentally print
    // the JSON string next to the card.
    expect(msg!.content).toBe('');
  });

  it('rehydrates batch-preview-card messages into batchPreviewData', () => {
    const batchPayload = {
      contacts: [
        { suggestedEntityId: 'ent-1', firstName: 'Sarah' },
        { suggestedEntityId: 'ent-2', firstName: 'Tom' },
      ],
      tags: [],
    };
    const stored: StoredChatMessage = {
      id: 'b-1',
      type: 'batch-preview-card',
      content: JSON.stringify(batchPayload),
      createdAt: '2026-04-18T10:02:00Z',
    };
    const msg = rehydrateStoredMessage(stored);
    expect(msg!.batchPreviewData).toEqual(batchPayload);
    expect(msg!.previewData).toBeUndefined();
  });

  it('rehydrates enrichment-preview-card messages into enrichmentPreviewData', () => {
    const enrichPayload = {
      targetEntityId: 'ent-1',
      updates: [{ field: 'title', value: 'CEO' }],
    };
    const stored: StoredChatMessage = {
      id: 'e-1',
      type: 'enrichment-preview-card',
      content: JSON.stringify(enrichPayload),
      createdAt: '2026-04-18T10:03:00Z',
    };
    const msg = rehydrateStoredMessage(stored);
    expect(msg!.enrichmentPreviewData).toEqual(enrichPayload);
  });

  it('drops messages with corrupt JSON rather than surfacing the raw blob', () => {
    const stored: StoredChatMessage = {
      id: 'p-bad',
      type: 'preview-card',
      content: '{not valid json',
      createdAt: '2026-04-18T10:04:00Z',
    };
    expect(rehydrateStoredMessage(stored)).toBeNull();
  });

  it('drops messages of unknown type so raw JSON is never shown', () => {
    const stored: StoredChatMessage = {
      id: 'x-1',
      type: 'something-new',
      content: '{"payload":"whatever"}',
      createdAt: '2026-04-18T10:05:00Z',
    };
    expect(rehydrateStoredMessage(stored)).toBeNull();
  });
});

describe('collectConfirmedEntitiesFromHistory (P-21)', () => {
  it('aggregates unique entity ids across history in chronological order', () => {
    const history: StoredChatMessage[] = [
      {
        id: 'a',
        type: 'preview-card',
        content: '{}',
        createdAt: '2026-04-18T10:00:00Z',
        confirmedEntityIds: ['ent-1'],
      },
      {
        id: 'b',
        type: 'batch-preview-card',
        content: '{}',
        createdAt: '2026-04-18T10:01:00Z',
        confirmedEntityIds: ['ent-2', 'ent-1'], // ent-1 already seen
      },
      {
        id: 'c',
        type: 'enrichment-preview-card',
        content: '{}',
        createdAt: '2026-04-18T10:02:00Z',
        confirmedEntityIds: ['ent-3'],
      },
    ];
    const entities = collectConfirmedEntitiesFromHistory(history);
    expect(entities.map((e) => e.entityId)).toEqual([
      'ent-1',
      'ent-2',
      'ent-3',
    ]);
  });

  it('skips messages that have no confirmedEntityIds', () => {
    const history: StoredChatMessage[] = [
      {
        id: 'a',
        type: 'user',
        content: 'hello',
        createdAt: '2026-04-18T10:00:00Z',
      },
    ];
    expect(collectConfirmedEntitiesFromHistory(history)).toEqual([]);
  });
});

describe('extractReferencedEntityIds (P-21)', () => {
  const makeMsg = (partial: Partial<ChatMessageData>): ChatMessageData => ({
    id: 'm-1',
    type: 'assistant',
    content: '',
    timestamp: new Date('2026-04-18T10:00:00Z'),
    ...partial,
  });

  it('returns undefined when the message has no entity references', () => {
    expect(
      extractReferencedEntityIds(makeMsg({ content: 'Hi' }))
    ).toBeUndefined();
  });

  it('pulls suggestedEntityId from preview cards', () => {
    const msg = makeMsg({
      type: 'preview-card',
      previewData: { suggestedEntityId: 'ent-1' } as any,
    });
    expect(extractReferencedEntityIds(msg)).toEqual(['ent-1']);
  });

  it('pulls contacts from batch preview, deduplicating', () => {
    const msg = makeMsg({
      type: 'batch-preview-card',
      batchPreviewData: {
        contacts: [
          { suggestedEntityId: 'ent-1' },
          { suggestedEntityId: 'ent-2' },
          { suggestedEntityId: 'ent-1' }, // dup
        ],
      } as any,
    });
    expect(extractReferencedEntityIds(msg)).toEqual(['ent-1', 'ent-2']);
  });

  it('pulls targetEntityId and relation targets from enrichment cards', () => {
    const msg = makeMsg({
      type: 'enrichment-preview-card',
      enrichmentPreviewData: {
        targetEntityId: 'ent-1',
        relations: [{ targetEntityId: 'ent-2' }, { targetEntityId: 'ent-3' }],
      } as any,
    });
    expect(extractReferencedEntityIds(msg)).toEqual([
      'ent-1',
      'ent-2',
      'ent-3',
    ]);
  });
});
