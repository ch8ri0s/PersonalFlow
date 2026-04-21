// SPDX-License-Identifier: EUPL-1.2
/**
 * Chat flow handlers — one per IPC channel family (extract, enrich,
 * query). Each handler converts a user message into the IPC call, then
 * returns a ChatMessageData describing the assistant's reply.
 *
 * IG-1: every flow is responsible for handling `redirect_to` on the
 * response. The backend is authoritative about intent; if it redirects
 * a write to query (or vice versa) the flow re-routes to the sibling
 * handler. The extraction flow takes an optional sessionId so it can
 * re-invoke the query flow; omit it to stop the chain and prevent
 * loops when extraction is already the fallback target.
 */

import type { TFunction } from 'i18next';
import {
  assistantMsg,
  buildClarifyMessage,
  buildPreviewMessage,
  buildBatchPreviewMessage,
  buildErrorMessage,
  buildEnrichmentPreviewMessage,
  buildQueryResultMessage,
} from './chatMessageBuilders';
import type { ChatMessageData } from './chatMessageBuilders';
import { chatClient } from '../../../ipc/chatClient';

/** NL query flow: call query IPC, build response message (Story 38-4) */
export async function handleQueryFlow(options: {
  messageText: string;
  sessionId: string;
  t: TFunction;
}): Promise<ChatMessageData> {
  const result = await chatClient.query({
    message: options.messageText,
    session_id: options.sessionId,
  });

  // IG-1: backend re-classified as write-intent. Re-route to extraction
  // instead of showing an error. The backend is authoritative — the
  // renderer's local classifier was a UX hint that guessed wrong.
  if (
    !result.success &&
    (result as Record<string, any>).redirect_to === 'write'
  ) {
    return handleExtractionFlow({
      messageText: options.messageText,
      t: options.t,
    });
  }

  if (!result.success || !result.data) {
    const errorCode = (result as Record<string, any>).error_code;
    if (errorCode === 'NL_QUERY_NO_PROVIDER') {
      return assistantMsg(
        `query-no-provider-${Date.now()}`,
        options.t('chat.query.noProvider', {
          defaultValue:
            'Natural language queries require a configured AI provider. Please set up Ollama or a cloud provider in Settings.',
        })
      );
    }
    return buildErrorMessage(options.t);
  }

  const data = result.data as Record<string, any>;
  if (!data.results || data.results.length === 0) {
    return assistantMsg(
      `query-empty-${Date.now()}`,
      options.t('chat.query.noResults', {
        defaultValue: 'No contacts found matching your query.',
      })
    );
  }

  return buildQueryResultMessage(data);
}

/** Enrichment flow: call enrich IPC, build response message */
export async function handleEnrichmentFlow(options: {
  messageText: string;
  targetEntityId: string;
  sessionId: string;
  t: TFunction;
}): Promise<ChatMessageData> {
  const enrichResult = await chatClient.enrich({
    message: options.messageText,
    target_entity_id: options.targetEntityId,
    session_id: options.sessionId,
  });

  if (!enrichResult.success || !enrichResult.data) {
    return buildErrorMessage(options.t);
  }

  const data = enrichResult.data as Record<string, any>;
  const hasUpdates =
    (data.updates && data.updates.length > 0) ||
    (data.relations && data.relations.length > 0);

  if (hasUpdates) {
    return buildEnrichmentPreviewMessage(data);
  }

  return assistantMsg(
    `enrich-empty-${Date.now()}`,
    options.t('chat.enrichment.noChanges', {
      defaultValue: 'I could not extract any updates from your message.',
    })
  );
}

/** Standard extraction flow: call extract IPC, build response message */
export async function handleExtractionFlow(options: {
  messageText: string;
  t: TFunction;
  sessionId?: string;
}): Promise<ChatMessageData> {
  const result = await chatClient.extract({
    message: options.messageText,
  });

  // IG-1: backend re-classified as query-intent. Re-route to the query
  // path so the user still gets a useful response. sessionId is only
  // available when the original call came from routeMessage; absent
  // here means we're already inside a query→extract fallback and must
  // stop to avoid looping.
  if (
    !result.success &&
    (result as Record<string, any>).redirect_to === 'query' &&
    options.sessionId
  ) {
    return handleQueryFlow({
      messageText: options.messageText,
      sessionId: options.sessionId,
      t: options.t,
    });
  }

  if (!result.success || !result.data) {
    return buildErrorMessage(options.t);
  }

  const data = result.data as Record<string, any>;
  const isBatch =
    Array.isArray(data.contacts) &&
    (data.contacts.length > 1 ||
      (data.tags && data.tags.length > 0) ||
      data.event_title);

  if (isBatch) return buildBatchPreviewMessage(data);
  if (data.action === 'clarify') return buildClarifyMessage(data, options.t);
  return buildPreviewMessage(data);
}
