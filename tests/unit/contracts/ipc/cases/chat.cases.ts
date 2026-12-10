// SPDX-License-Identifier: EUPL-1.2
/**
 * kg:chat:* — `chatClient` (src/renderer/src/ipc/chatClient.ts), a thin
 * typed wrapper over `window.kg.chat`, so each case covers both sites.
 * The batch confirm payload is built by the real `buildBatchConfirmRequest`.
 */
import { chatClient } from '../../../../../src/renderer/src/ipc/chatClient';
import { buildBatchConfirmRequest } from '../../../../../src/renderer/src/components/AIAssistant/hooks/chatMessageBuilders';
import { viaClient, type ContractCase } from '../contract';
import { id, isoDate, text } from '../sentinels';

const HOOKS = 'src/renderer/src/components/AIAssistant/hooks';

export function chatCases(): ContractCase[] {
  const batchInput = {
    items: [{ suggestionId: id(), action: 'confirm' as const }],
    tags: [
      {
        name: text('tag'),
        action: 'apply-existing' as const,
        existingEntityId: id(),
      },
    ],
    createEventNote: true,
    eventTitle: text('event'),
    sessionId: id(),
  };
  return [
    viaClient(
      {
        channel: 'kg:chat:extract',
        site: 'chatClient.extract',
        alsoSites: ['kg.chat.extract'],
        source: `${HOOKS}/chatFlowHandlers.ts:125`,
      },
      chatClient.extract,
      { message: text('message') }
    ),
    viaClient(
      {
        channel: 'kg:chat:query',
        site: 'chatClient.query',
        alsoSites: ['kg.chat.query'],
        source: `${HOOKS}/chatFlowHandlers.ts:40`,
      },
      chatClient.query,
      { message: text('question'), session_id: id() }
    ),
    viaClient(
      {
        channel: 'kg:chat:enrich',
        site: 'chatClient.enrich',
        alsoSites: ['kg.chat.enrich'],
        source: `${HOOKS}/chatFlowHandlers.ts:89`,
      },
      chatClient.enrich,
      { message: text('message'), target_entity_id: id(), session_id: id() }
    ),
    viaClient(
      {
        channel: 'kg:chat:confirm-suggestion',
        site: 'chatClient.confirmSuggestion',
        alsoSites: ['kg.chat.confirmSuggestion'],
        source: `${HOOKS}/useChatMessages.ts:232`,
      },
      chatClient.confirmSuggestion,
      { suggestion_id: id(), action: 'confirm' }
    ),
    {
      channel: 'kg:chat:confirm-batch',
      site: 'chatClient.confirmBatch',
      alsoSites: ['kg.chat.confirmBatch'],
      source: `${HOOKS}/useChatMessages.ts:373`,
      args: [batchInput],
      call: () => chatClient.confirmBatch(buildBatchConfirmRequest(batchInput)),
    },
    viaClient(
      {
        channel: 'kg:chat:confirm-enrichment',
        site: 'chatClient.confirmEnrichment',
        alsoSites: ['kg.chat.confirmEnrichment'],
        source: `${HOOKS}/useChatMessages.ts:300`,
      },
      chatClient.confirmEnrichment,
      {
        enrichment_id: id(),
        target_entity_id: id(),
        action: 'confirm',
        session_id: id(),
      }
    ),
    viaClient(
      {
        channel: 'kg:chat:session:save-message',
        site: 'chatClient.session.saveMessage',
        alsoSites: ['kg.chat.session.saveMessage'],
        source: `${HOOKS}/useChatMessages.ts:122`,
      },
      chatClient.session.saveMessage,
      {
        session_id: id(),
        message: {
          id: id(),
          type: 'assistant',
          content: text('content'),
          created_at: isoDate(),
          confirmed_entity_ids: [id()],
        },
      }
    ),
    viaClient(
      {
        channel: 'kg:chat:session:load-history',
        site: 'chatClient.session.loadHistory',
        alsoSites: ['kg.chat.session.loadHistory'],
        source: `${HOOKS}/useChatMessages.ts:473`,
      },
      chatClient.session.loadHistory,
      { session_id: id() }
    ),
    viaClient(
      {
        channel: 'kg:chat:session:latest',
        site: 'chatClient.session.latest',
        alsoSites: ['kg.chat.session.latest'],
        source: `${HOOKS}/useChatMessages.ts:467`,
      },
      chatClient.session.latest
    ),
  ];
}
