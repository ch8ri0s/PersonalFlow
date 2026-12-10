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
import { logger } from '../../../utils/logger';
import { readIntentRedirect } from './chatIpcTypes';
import { CHAT_QUERY_MAX_CHARS } from '../../../../../shared/nlQueryLimits';
import type {
  EnrichResultData,
  ExtractResultData,
  QueryResultsData,
} from './chatIpcTypes';

/** Plain assistant line for a question too long to answer (Story 91.5). */
function queryTooLongMessage(t: TFunction): ChatMessageData {
  return assistantMsg(
    `query-too-long-${Date.now()}`,
    t('chat.query.tooLong', {
      defaultValue:
        'That question is too long to answer. Please shorten it and ask again.',
    })
  );
}

/**
 * Plain assistant line for a message too long to extract (Story 91.7): the
 * text is kept, nothing is sent or cut.
 */
function extractTooLongMessage(t: TFunction): ChatMessageData {
  return {
    ...assistantMsg(
      `extract-too-long-${Date.now()}`,
      t('chat.extract.tooLong', {
        defaultValue:
          'That message is too long to process at once. Your text is back in the message box: shorten it or split it, then send it again.',
      })
    ),
    keepInput: 'too_long',
  };
}

/** NL query flow: call query IPC, build response message (Story 38-4) */
export async function handleQueryFlow(options: {
  messageText: string;
  sessionId: string;
  t: TFunction;
}): Promise<ChatMessageData> {
  // Story 91.5: an over-cap question is refused here, never cut or sent.
  if (options.messageText.length > CHAT_QUERY_MAX_CHARS) {
    return queryTooLongMessage(options.t);
  }

  const result = await chatClient.query({
    message: options.messageText,
    session_id: options.sessionId,
  });

  // IG-1: backend re-classified as write-intent. Re-route to extraction
  // instead of showing an error. The backend is authoritative — the
  // renderer's local classifier was a UX hint that guessed wrong.
  const redirect = readIntentRedirect(result);
  if (!result.success && redirect.redirect_to === 'write') {
    return handleExtractionFlow({
      messageText: options.messageText,
      t: options.t,
    });
  }

  if (!result.success || !result.data) {
    if (redirect.error_code === 'NL_QUERY_NO_PROVIDER') {
      return assistantMsg(
        `query-no-provider-${Date.now()}`,
        options.t('chat.query.noProvider', {
          defaultValue:
            'Answering questions needs local AI, which is not ready yet.',
        })
      );
    }
    if (redirect.error_code === 'NL_QUERY_TOO_LONG') {
      return queryTooLongMessage(options.t);
    }
    return buildErrorMessage(options.t);
  }

  const data = result.data as QueryResultsData;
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

  // Ambient EnrichmentResultData in window.d.ts is camelCase; wire is a
  // permissive mix (updates/relations arrays). Cast via unknown and read
  // only the subset we need.
  const data = enrichResult.data as unknown as EnrichResultData;
  const hasUpdates =
    (!!data.updates && data.updates.length > 0) ||
    (!!data.relations && data.relations.length > 0);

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

/** The extract IPC call; null (logged at debug) when it throws. */
async function extractOrNull(
  message: string
): Promise<Awaited<ReturnType<typeof chatClient.extract>> | null> {
  try {
    return await chatClient.extract({ message });
  } catch (error) {
    logger.debug('[chat] extract IPC threw', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/**
 * Standard extraction flow: call extract IPC, build response message.
 * Story 91.7: a failed, clarify or over-cap reply carries `keepInput`, so
 * the send path puts the text back into the empty input box.
 */
export async function handleExtractionFlow(options: {
  messageText: string;
  t: TFunction;
  sessionId?: string;
}): Promise<ChatMessageData> {
  // Over the IPC cap: refused here, never cut or sent.
  if (options.messageText.length > CHAT_QUERY_MAX_CHARS) {
    return extractTooLongMessage(options.t);
  }

  const result = await extractOrNull(options.messageText);
  if (!result) return { ...buildErrorMessage(options.t), keepInput: 'error' };

  // IG-1: backend re-classified as query-intent. Re-route to the query
  // path so the user still gets a useful response. sessionId is only
  // available when the original call came from routeMessage; absent
  // here means we're already inside a query→extract fallback and must
  // stop to avoid looping.
  const redirect = readIntentRedirect(result);
  if (
    !result.success &&
    redirect.redirect_to === 'query' &&
    options.sessionId
  ) {
    const q = await handleQueryFlow({
      messageText: options.messageText,
      sessionId: options.sessionId,
      t: options.t,
    });
    // An extraction send rerouted to query still keeps the text on failure.
    return q.failed ? { ...q, keepInput: 'error' } : q;
  }

  if (!result.success || !result.data) {
    return { ...buildErrorMessage(options.t), keepInput: 'error' };
  }

  // Ambient ChatExtractionResultData describes the single-contact case
  // only; the runtime payload also carries batch-shaped `contacts`
  // arrays. Cast via unknown to read both shapes uniformly.
  const data = result.data as unknown as ExtractResultData;
  const isBatch =
    Array.isArray(data.contacts) &&
    (data.contacts.length > 1 ||
      (!!data.tags && data.tags.length > 0) ||
      !!data.event_title);

  if (isBatch) return buildBatchPreviewMessage(data);
  if (data.action === 'clarify') {
    return { ...buildClarifyMessage(data, options.t), keepInput: 'clarify' };
  }
  return buildPreviewMessage(data);
}
