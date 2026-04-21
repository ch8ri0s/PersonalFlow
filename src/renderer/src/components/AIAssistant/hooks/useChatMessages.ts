// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  getSuggestedQueries,
  getWelcomeMessage,
} from '../components/utils/chatQuerySuggestions';
import {
  assistantMsg,
  buildClarifyMessage,
  buildPreviewMessage,
  buildBatchPreviewMessage,
  buildErrorMessage,
  buildEnrichmentPreviewMessage,
  buildQueryResultMessage,
  buildBatchConfirmRequest,
  buildBatchResultContent,
} from './chatMessageBuilders';
import { classifyIntent } from '../utils/intentClassifier';
import { chatClient } from '../../../ipc/chatClient';
import {
  collectConfirmedEntitiesFromHistory,
  extractReferencedEntityIds,
  rehydrateStoredMessage,
  toPersistableType,
} from './chatMessagePersistence';

// Re-export types so existing imports keep working
export type {
  PreviewCardData,
  TagProposalUI,
  BatchPreviewData,
  EnrichmentFieldUpdateUI,
  EnrichmentRelationProposalUI,
  EnrichmentPreviewData,
  QueryResultItemUI,
  QueryResultData,
  ChatMessageData,
} from './chatMessageBuilders';

import type { ChatMessageData } from './chatMessageBuilders';

/** Pronoun pattern for detecting follow-up references */
const PRONOUN_RE = /\b(he|she|him|her|them|they|the person|the contact)\b/i;

/** Confirmed entity reference for session context */
interface ConfirmedEntity {
  entityId: string;
  entityType: string;
  entityName: string;
}

/** Shared handler context passed to module-level handler functions */
interface HandlerContext {
  sessionId: React.MutableRefObject<string>;
  confirmedEntities: React.MutableRefObject<ConfirmedEntity[]>;
  setMessages: React.Dispatch<React.SetStateAction<ChatMessageData[]>>;
  t: TFunction;
}

// toPersistableType, extractReferencedEntityIds,
// rehydrateStoredMessage, collectConfirmedEntitiesFromHistory have
// moved to ./chatMessagePersistence.ts so they can be unit-tested in
// isolation. See that module for docs.

/** Persist a message to the session backend (fire-and-forget) */
function persistMessage(sessionId: string, msg: ChatMessageData): void {
  try {
    const serializedContent =
      msg.content ||
      JSON.stringify(
        msg.previewData ||
          msg.batchPreviewData ||
          msg.enrichmentPreviewData ||
          msg.queryResultData ||
          ''
      );
    const promise = chatClient.session.saveMessage({
      session_id: sessionId,
      message: {
        id: msg.id,
        type: toPersistableType(msg.type),
        content: serializedContent,
        created_at: msg.timestamp.toISOString(),
        confirmed_entity_ids: extractReferencedEntityIds(msg),
      },
    });
    // P-49: swallow rejected promises — session persistence is
    // best-effort and the user will retry by typing. An unhandled
    // rejection here would leak into the app-level handler.
    if (promise && typeof (promise as Promise<unknown>).catch === 'function') {
      (promise as Promise<unknown>).catch(() => {
        /* best-effort */
      });
    }
  } catch {
    // Fire-and-forget; session persistence is best-effort
  }
}

/** Append a response message to state and persist it */
function appendAndPersist(
  msg: ChatMessageData,
  sid: string,
  setter: React.Dispatch<React.SetStateAction<ChatMessageData[]>>
): void {
  setter((prev) => [...prev, msg]);
  persistMessage(sid, msg);
}

/** Handle NL query flow: call query IPC, build response message (Story 38-4) */
async function handleQueryFlow(options: {
  messageText: string;
  sessionId: string;
  t: TFunction;
}): Promise<ChatMessageData> {
  const result = await chatClient.query({
    message: options.messageText,
    session_id: options.sessionId,
  });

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

/** Handle enrichment flow: call enrich IPC, build response message */
async function handleEnrichmentFlow(options: {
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

/** Handle standard extraction flow: call extract IPC, build response message */
async function handleExtractionFlow(options: {
  messageText: string;
  t: TFunction;
}): Promise<ChatMessageData> {
  const result = await chatClient.extract({
    message: options.messageText,
  });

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

/** Route message to the correct handler based on intent and context */
async function routeMessage(
  messageText: string,
  ctx: HandlerContext
): Promise<ChatMessageData> {
  const intent = classifyIntent(messageText);
  const hasPronouns = PRONOUN_RE.test(messageText);
  const hasContext = ctx.confirmedEntities.current.length > 0;

  if (intent === 'query') {
    return handleQueryFlow({
      messageText,
      sessionId: ctx.sessionId.current,
      t: ctx.t,
    });
  }
  if (hasPronouns && hasContext) {
    const target =
      ctx.confirmedEntities.current[ctx.confirmedEntities.current.length - 1];
    return handleEnrichmentFlow({
      messageText,
      targetEntityId: target.entityId,
      sessionId: ctx.sessionId.current,
      t: ctx.t,
    });
  }
  return handleExtractionFlow({ messageText, t: ctx.t });
}

/** Handle confirm suggestion IPC call */
async function confirmSuggestion(
  suggestionId: string,
  ctx: HandlerContext
): Promise<void> {
  try {
    const result = await chatClient.confirmSuggestion({
      suggestion_id: suggestionId,
      action: 'confirm',
    });
    if (result.success && result.data) {
      const entity = (result.data as any)?.entity;
      if (entity) {
        ctx.confirmedEntities.current.push({
          entityId: entity.id,
          entityType: entity.type || 'Contact',
          entityName: entity.name || 'Unknown',
        });
      }
    }
    const content = result.success
      ? ctx.t('chat.confirmSuccess', {
          defaultValue: 'Contact created successfully!',
        })
      : ctx.t('chat.confirmError', {
          defaultValue: 'Failed to create contact. Please try again.',
        });
    appendAndPersist(
      assistantMsg(`confirm-${Date.now()}`, content),
      ctx.sessionId.current,
      ctx.setMessages
    );
  } catch {
    ctx.setMessages((prev) => [
      ...prev,
      assistantMsg(
        `error-${Date.now()}`,
        ctx.t('chat.confirmError', {
          defaultValue: 'Failed to create contact. Please try again.',
        })
      ),
    ]);
  }
}

/** Handle dismiss suggestion IPC call */
async function dismissSuggestion(
  suggestionId: string,
  ctx: HandlerContext
): Promise<void> {
  try {
    await chatClient.confirmSuggestion({
      suggestion_id: suggestionId,
      action: 'dismiss',
    });
    ctx.setMessages((prev) => [
      ...prev,
      assistantMsg(
        `dismiss-${Date.now()}`,
        ctx.t('chat.dismissSuccess', { defaultValue: 'Suggestion dismissed.' })
      ),
    ]);
  } catch {
    /* Silently handle dismiss errors */
  }
}

/** Handle confirm enrichment IPC call */
async function confirmEnrichment(
  enrichmentId: string,
  targetEntityId: string,
  ctx: HandlerContext
): Promise<void> {
  try {
    const result = await chatClient.confirmEnrichment({
      enrichment_id: enrichmentId,
      target_entity_id: targetEntityId,
      action: 'confirm',
      session_id: ctx.sessionId.current,
    });
    const content = result.success
      ? ctx.t('chat.enrichment.confirmSuccess', {
          defaultValue: 'Contact updated successfully!',
        })
      : ctx.t('chat.enrichment.confirmError', {
          defaultValue: 'Failed to update contact. Please try again.',
        });
    appendAndPersist(
      assistantMsg(`enrich-confirm-${Date.now()}`, content),
      ctx.sessionId.current,
      ctx.setMessages
    );
  } catch {
    ctx.setMessages((prev) => [
      ...prev,
      assistantMsg(
        `enrich-error-${Date.now()}`,
        ctx.t('chat.enrichment.confirmError', {
          defaultValue: 'Failed to update contact. Please try again.',
        })
      ),
    ]);
  }
}

/** Handle dismiss enrichment IPC call */
async function dismissEnrichment(
  enrichmentId: string,
  targetEntityId: string,
  ctx: HandlerContext
): Promise<void> {
  try {
    await chatClient.confirmEnrichment({
      enrichment_id: enrichmentId,
      target_entity_id: targetEntityId,
      action: 'dismiss',
    });
    ctx.setMessages((prev) => [
      ...prev,
      assistantMsg(
        `enrich-dismiss-${Date.now()}`,
        ctx.t('chat.dismissSuccess', { defaultValue: 'Suggestion dismissed.' })
      ),
    ]);
  } catch {
    /* Silently handle dismiss errors */
  }
}

/** Batch confirm params type */
interface BatchConfirmParams {
  items: Array<{ suggestionId: string; action: 'confirm' | 'dismiss' }>;
  tags: Array<{
    name: string;
    action: 'apply-existing' | 'create-new' | 'dismiss';
    existingEntityId?: string;
  }>;
  createEventNote: boolean;
  eventTitle?: string;
}

/** Handle confirm batch IPC call */
async function confirmBatch(
  params: BatchConfirmParams,
  ctx: HandlerContext
): Promise<void> {
  try {
    const result = await chatClient.confirmBatch(
      buildBatchConfirmRequest({ ...params, sessionId: ctx.sessionId.current })
    );
    if (result.success && result.data) {
      for (const item of (result.data as any)?.items || []) {
        if (item.success && item.action === 'confirm' && item.entity_id) {
          ctx.confirmedEntities.current.push({
            entityId: item.entity_id,
            entityType: 'Contact',
            entityName: 'Contact',
          });
        }
      }
    }
    ctx.setMessages((prev) => [
      ...prev,
      assistantMsg(
        `batch-confirm-${Date.now()}`,
        buildBatchResultContent(result.success, params, ctx.t)
      ),
    ]);
  } catch {
    ctx.setMessages((prev) => [
      ...prev,
      assistantMsg(
        `batch-error-${Date.now()}`,
        buildBatchResultContent(false, params, ctx.t)
      ),
    ]);
  }
}

export const useChatMessages = (currentPage: string, selectedData?: any) => {
  const { t } = useTranslation();
  const [messages, setMessages] = React.useState<ChatMessageData[]>([]);
  const [inputValue, setInputValue] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(false);

  const sessionId = React.useRef<string>(globalThis.crypto.randomUUID());
  const confirmedEntities = React.useRef<ConfirmedEntity[]>([]);
  // P-35: gate the welcome-message effect behind the session-restore
  // attempt so restored messages aren't overwritten on first paint.
  // A ref (not state) to avoid an extra render in the common first-
  // mount path.
  const restoreAttempted = React.useRef(false);
  const ctx: HandlerContext = React.useMemo(
    () => ({ sessionId, confirmedEntities, setMessages, t }),
    [sessionId, confirmedEntities, setMessages, t]
  );

  // P-35 / P-36: on mount, try to restore the user's most recent
  // session so closing and reopening the chat panel preserves
  // conversation history. Preview cards are rehydrated from JSON
  // `content`; plain text messages kept as-is. Runs exactly once per
  // mount — the `cancelled` flag protects against stale writes if
  // the component unmounts before the promises resolve.
  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const latest = await chatClient.session.latest();
        if (cancelled) return;
        const priorSessionId =
          latest.success && latest.data ? latest.data.session_id : null;
        if (priorSessionId) {
          const history = await chatClient.session.loadHistory({
            session_id: priorSessionId,
          });
          if (cancelled) return;
          if (history.success && history.data && history.data.length > 0) {
            sessionId.current = priorSessionId;
            const restored = history.data
              .map(rehydrateStoredMessage)
              .filter((m): m is ChatMessageData => m !== null);
            confirmedEntities.current = collectConfirmedEntitiesFromHistory(
              history.data
            );
            setMessages(restored);
            restoreAttempted.current = true;
            return;
          }
        }
      } catch {
        /* restore is best-effort — fall through to welcome message */
      }
      if (!cancelled) restoreAttempted.current = true;
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    if (!restoreAttempted.current) return;
    if (messages.length === 0) {
      const suggestedQueries = getSuggestedQueries(currentPage, selectedData);
      setMessages([
        {
          id: 'welcome-1',
          type: 'assistant',
          content: getWelcomeMessage(currentPage, selectedData),
          timestamp: new Date(),
          suggestions: suggestedQueries.slice(0, 3),
        },
      ]);
    }
  }, [currentPage, selectedData, messages.length]);

  const sendMessage = React.useCallback(
    async (messageText: string) => {
      if (!messageText.trim() || isLoading) return;
      appendAndPersist(
        {
          id: `user-${Date.now()}`,
          type: 'user',
          content: messageText,
          timestamp: new Date(),
        },
        sessionId.current,
        setMessages
      );
      setInputValue('');
      setIsLoading(true);
      try {
        const responseMsg = await routeMessage(messageText, ctx);
        appendAndPersist(responseMsg, sessionId.current, setMessages);
      } catch {
        appendAndPersist(buildErrorMessage(t), sessionId.current, setMessages);
      } finally {
        setIsLoading(false);
      }
    },
    [isLoading, t] // eslint-disable-line react-hooks/exhaustive-deps -- ctx is stable ref bag
  );

  return {
    messages,
    inputValue,
    setInputValue,
    isLoading,
    sendMessage,
    handleConfirmSuggestion: React.useCallback(
      (id: string) => confirmSuggestion(id, ctx),
      [ctx]
    ),
    handleDismissSuggestion: React.useCallback(
      (id: string) => dismissSuggestion(id, ctx),
      [ctx]
    ),
    handleConfirmBatch: React.useCallback(
      (p: BatchConfirmParams) => confirmBatch(p, ctx),
      [ctx]
    ),
    handleDismissBatch: React.useCallback(() => {
      setMessages((prev) => [
        ...prev,
        assistantMsg(
          `batch-dismiss-${Date.now()}`,
          t('chat.dismissSuccess', { defaultValue: 'Suggestion dismissed.' })
        ),
      ]);
    }, [t]),
    handleConfirmEnrichment: React.useCallback(
      (id: string, targetEntityId: string) =>
        confirmEnrichment(id, targetEntityId, ctx),
      [ctx]
    ),
    handleDismissEnrichment: React.useCallback(
      (id: string, targetEntityId: string) =>
        dismissEnrichment(id, targetEntityId, ctx),
      [ctx]
    ),
  };
};
