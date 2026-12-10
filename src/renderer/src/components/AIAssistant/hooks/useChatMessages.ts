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
  buildBatchConfirmRequest,
  buildBatchResultContent,
  buildErrorMessage,
} from './chatMessageBuilders';
import { classifyIntent } from '../utils/intentClassifier';
import { resolveSendReply } from './chatLocalAiReply';
import { chatClient } from '../../../ipc/chatClient';
import {
  collectConfirmedEntitiesFromHistory,
  extractReferencedEntityIds,
  rehydrateStoredMessage,
  summarizeQueryResultForPersistence,
  toPersistableType,
} from './chatMessagePersistence';
import {
  handleQueryFlow,
  handleEnrichmentFlow,
  handleExtractionFlow,
} from './chatFlowHandlers';
import type { ConfirmBatchData, ConfirmSuggestionData } from './chatIpcTypes';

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

/** Pronoun pattern for detecting follow-up references.
 *
 * Epic 38 close-out: includes the French pronouns the backend
 * ChatSessionService already resolves — without them "Il est le CEO
 * de NewCo" routed to extraction instead of enrichment, silently
 * creating a duplicate contact instead of updating the confirmed one.
 */
const PRONOUN_RE =
  /\b(he|she|him|her|them|they|the person|the contact|il|elle|ils|elles|lui|eux|la personne|le contact)\b/i;

/**
 * Window-lifetime chat session id (Epic 38 close-out, Story 38.5 AC #2).
 *
 * Previously a fresh UUID was minted per hook mount (`useRef` initial
 * value) — closing/reopening the sidebar regenerated the id and relied
 * on a DB round-trip to recover the prior session; a message sent
 * before the async restore resolved was persisted under the throwaway
 * id, splitting one conversation across two DB sessions. Module scope
 * makes the id survive remounts for the lifetime of the window; the
 * restore effect only runs the latest-session lookup on the FIRST
 * mount per window.
 */
let windowSessionId: string | null = null;
let windowSessionRestored = false;

/** Test-only: reset the module-scoped window session state. */
export function __resetWindowChatSessionForTests(): void {
  windowSessionId = null;
  windowSessionRestored = false;
}

/** Confirmed entity reference for session context */
interface ConfirmedEntity {
  entityId: string;
  entityType: string;
  entityName: string;
}

/** Shared handler context passed to module-level handler functions */
interface HandlerContext {
  sessionId: React.RefObject<string>;
  confirmedEntities: React.RefObject<ConfirmedEntity[]>;
  setMessages: React.Dispatch<React.SetStateAction<ChatMessageData[]>>;
  t: TFunction;
  /**
   * Story 38.5 AC #3: when the chat panel is scoped to a specific
   * entity (e.g. opened on /contact/:id), route follow-up messages
   * through the enrichment flow by default, using this id as the
   * target. Pronoun/entity-context resolution still wins when no
   * route target is set.
   */
  routeTargetEntityId?: string;
}

// toPersistableType, extractReferencedEntityIds,
// rehydrateStoredMessage, collectConfirmedEntitiesFromHistory have
// moved to ./chatMessagePersistence.ts so they can be unit-tested in
// isolation. See that module for docs.

/** Persist a message to the session backend (fire-and-forget) */
function persistMessage(sessionId: string, msg: ChatMessageData): void {
  try {
    // Epic 38 close-out: query-result messages collapse to 'assistant'
    // rows — store a readable name list, not the raw JSON payload that
    // used to render as a `{"results":...}` bubble after restore.
    const serializedContent =
      msg.type === 'query-result' && msg.queryResultData
        ? summarizeQueryResultForPersistence(msg.queryResultData)
        : msg.content ||
          JSON.stringify(
            msg.previewData ||
              msg.batchPreviewData ||
              msg.enrichmentPreviewData ||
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
    // Sonar: avoid coercing a Promise into a boolean conditional;
    // wrap unconditionally via Promise.resolve so attaching .catch
    // is always safe even if the IPC layer ever returns a non-thenable.
    Promise.resolve(promise).catch(() => {
      /* best-effort */
    });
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

/**
 * Route message to the correct handler based on intent and context.
 *
 * IG-1: the local `classifyIntent` is a UX hint that picks a first
 * channel; the backend re-classifies and may redirect the request via
 * `redirect_to`. Each flow handles its own redirect so the renderer
 * never overrides the backend's decision.
 */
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
  // Story 38.5 AC #3: panel scoped to a specific entity → enrichment
  // is the default route. This kicks in only when pronoun-based
  // resolution didn't match (above), so a user who explicitly talks
  // about someone else in the session still gets extraction / create.
  if (ctx.routeTargetEntityId) {
    return handleEnrichmentFlow({
      messageText,
      targetEntityId: ctx.routeTargetEntityId,
      sessionId: ctx.sessionId.current,
      t: ctx.t,
    });
  }
  return handleExtractionFlow({
    messageText,
    t: ctx.t,
    sessionId: ctx.sessionId.current,
  });
}

/**
 * The reply to a sent message. A flow that fails (returns its failure reply
 * or throws) gets the local-AI-not-ready line when the re-read status is not
 * `ready` (Story 91.4). `keepText` says whether the sent text goes back into
 * the input box: a failed, clarify or over-cap extraction reply (Story 91.7).
 * Never throws.
 */
async function replyToMessage(
  messageText: string,
  ctx: HandlerContext
): Promise<{ reply: ChatMessageData; keepText: boolean }> {
  let routed: ChatMessageData;
  try {
    routed = await routeMessage(messageText, ctx);
  } catch {
    routed = buildErrorMessage(ctx.t);
  }
  const { keepInput, ...reply } = await resolveSendReply(routed, ctx.t);
  return { reply, keepText: keepInput !== undefined };
}

/**
 * Story 91.7: the sent text goes back only into an EMPTY input — a draft
 * typed while waiting is never overwritten.
 */
function restoreSentText(text: string): (current: string) => string {
  return (current) => (current === '' ? text : current);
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
      const entity = (result.data as ConfirmSuggestionData).entity;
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
      // window.d.ts declares this as camelCase but the wire payload is
      // snake_case (see chatHandlers processBatchItems). Go via `unknown`
      // so we're explicit that the ambient type doesn't match runtime.
      const items = (result.data as unknown as ConfirmBatchData).items ?? [];
      for (const item of items) {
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

  // Window-lifetime session id (see module-scope note above).
  windowSessionId ??= globalThis.crypto.randomUUID();
  const sessionId = React.useRef<string>(windowSessionId);
  const confirmedEntities = React.useRef<ConfirmedEntity[]>([]);
  // P-35: gate the welcome-message effect behind the session-restore
  // attempt so restored messages aren't overwritten on first paint.
  // Epic 38 close-out: STATE, not a ref — the ref version never
  // triggered the welcome effect to re-run on a fresh install (no
  // prior session → flip the ref → no re-render → empty panel).
  const [restoreAttempted, setRestoreAttempted] = React.useState(false);
  // Epic 38 close-out: sendMessage awaits this before persisting so a
  // message typed before the async restore resolves can't be saved
  // under a session id the restore is about to replace.
  const restorePromise = React.useRef<Promise<void> | null>(null);
  // Story 38.5 AC #3: extract a target entity id from selectedData
  // when the panel is opened on /contact/:id. Accept either the wire
  // shape (`entity_id`) or a camelCase alias (`entityId`) so callers
  // that forward a KG entity record directly also work.
  const routeTargetEntityId = React.useMemo(() => {
    if (!selectedData || typeof selectedData !== 'object') return undefined;
    const d = selectedData as Record<string, unknown>;
    const raw = d.entity_id ?? d.entityId ?? d.id;
    return typeof raw === 'string' ? raw : undefined;
  }, [selectedData]);

  const ctx: HandlerContext = React.useMemo(
    () => ({
      sessionId,
      confirmedEntities,
      setMessages,
      t,
      routeTargetEntityId,
    }),
    [sessionId, confirmedEntities, setMessages, t, routeTargetEntityId]
  );

  // P-35 / P-36: on mount, try to restore the user's most recent
  // session so closing and reopening the chat panel preserves
  // conversation history. Preview cards are rehydrated from JSON
  // `content`; plain text messages kept as-is. Runs exactly once per
  // mount — the `cancelled` flag protects against stale writes if
  // the component unmounts before the promises resolve.
  React.useEffect(() => {
    let cancelled = false;
    restorePromise.current = (async () => {
      try {
        // Only consult `latest()` on the FIRST mount per window; later
        // remounts (sidebar close/reopen) resume the window session
        // directly and just reload its history.
        let targetSessionId = sessionId.current;
        if (!windowSessionRestored) {
          windowSessionRestored = true;
          const latest = await chatClient.session.latest();
          if (cancelled) return;
          const priorSessionId =
            latest.success && latest.data ? latest.data.session_id : null;
          if (priorSessionId) targetSessionId = priorSessionId;
        }
        const history = await chatClient.session.loadHistory({
          session_id: targetSessionId,
        });
        if (cancelled) return;
        if (history.success && history.data && history.data.length > 0) {
          sessionId.current = targetSessionId;
          windowSessionId = targetSessionId;
          const restored = history.data
            .map(rehydrateStoredMessage)
            .filter((m): m is ChatMessageData => m !== null);
          confirmedEntities.current = collectConfirmedEntitiesFromHistory(
            history.data
          );
          setMessages(restored);
        }
      } catch {
        /* restore is best-effort — fall through to welcome message */
      }
      if (!cancelled) setRestoreAttempted(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    if (!restoreAttempted) return;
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
  }, [currentPage, selectedData, messages.length, restoreAttempted]);

  const sendMessage = React.useCallback(
    async (messageText: string) => {
      if (!messageText.trim() || isLoading) return;
      // Wait for the session restore so the message is persisted under
      // the session id the restore may adopt (Epic 38 close-out race).
      if (restorePromise.current) {
        try {
          await restorePromise.current;
        } catch {
          /* restore is best-effort */
        }
      }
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
        const { reply, keepText } = await replyToMessage(messageText, ctx);
        appendAndPersist(reply, sessionId.current, setMessages);
        if (keepText) setInputValue(restoreSentText(messageText));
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
