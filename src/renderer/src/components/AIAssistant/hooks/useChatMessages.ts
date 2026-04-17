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
  buildBatchConfirmRequest,
  buildBatchResultContent,
} from './chatMessageBuilders';

// Re-export types so existing imports keep working
export type {
  PreviewCardData,
  TagProposalUI,
  BatchPreviewData,
  EnrichmentFieldUpdateUI,
  EnrichmentRelationProposalUI,
  EnrichmentPreviewData,
  ChatMessageData,
} from './chatMessageBuilders';

import type { ChatMessageData } from './chatMessageBuilders';

/** Pronoun pattern for detecting follow-up references */
const PRONOUN_RE = /\b(he|she|him|her|them|they|the person|the contact)\b/i;

/** Persist a message to the session backend (fire-and-forget) */
function persistMessage(sessionId: string, msg: ChatMessageData): void {
  try {
    const serializedContent =
      msg.content ||
      JSON.stringify(
        msg.previewData ||
          msg.batchPreviewData ||
          msg.enrichmentPreviewData ||
          ''
      );
    window.kg.chat.session.saveMessage({
      session_id: sessionId,
      message: {
        id: msg.id,
        type: msg.type,
        content: serializedContent,
        created_at: msg.timestamp.toISOString(),
      },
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

/** Handle enrichment flow: call enrich IPC, build response message */
async function handleEnrichmentFlow(options: {
  messageText: string;
  targetEntityId: string;
  sessionId: string;
  t: TFunction;
}): Promise<ChatMessageData> {
  const enrichResult = await window.kg.chat.enrich({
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
  const result = await window.kg.chat.extract({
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

export const useChatMessages = (currentPage: string, selectedData?: any) => {
  const { t } = useTranslation();
  const [messages, setMessages] = React.useState<ChatMessageData[]>([]);
  const [inputValue, setInputValue] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(false);

  // Session context (in-memory, per mount)
  const sessionId = React.useRef(globalThis.crypto.randomUUID());
  const confirmedEntities = React.useRef<
    Array<{ entityId: string; entityType: string; entityName: string }>
  >([]);

  // Initialize chat with welcome message
  React.useEffect(() => {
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
        const hasPronouns = PRONOUN_RE.test(messageText);
        const hasContext = confirmedEntities.current.length > 0;
        let responseMsg: ChatMessageData;

        if (hasPronouns && hasContext) {
          const target =
            confirmedEntities.current[confirmedEntities.current.length - 1];
          responseMsg = await handleEnrichmentFlow({
            messageText,
            targetEntityId: target.entityId,
            sessionId: sessionId.current,
            t,
          });
        } else {
          responseMsg = await handleExtractionFlow({ messageText, t });
        }

        appendAndPersist(responseMsg, sessionId.current, setMessages);
      } catch {
        appendAndPersist(buildErrorMessage(t), sessionId.current, setMessages);
      } finally {
        setIsLoading(false);
      }
    },
    [isLoading, t]
  );

  const handleConfirmSuggestion = React.useCallback(
    async (suggestionId: string) => {
      try {
        const result = await window.kg.chat.confirmSuggestion({
          suggestion_id: suggestionId,
          action: 'confirm',
        });
        if (result.success && result.data) {
          const entity = (result.data as any)?.entity;
          if (entity) {
            confirmedEntities.current.push({
              entityId: entity.id,
              entityType: entity.type || 'Contact',
              entityName: entity.name || 'Unknown',
            });
          }
        }
        const content = result.success
          ? t('chat.confirmSuccess', {
              defaultValue: 'Contact created successfully!',
            })
          : t('chat.confirmError', {
              defaultValue: 'Failed to create contact. Please try again.',
            });
        appendAndPersist(
          assistantMsg(`confirm-${Date.now()}`, content),
          sessionId.current,
          setMessages
        );
      } catch {
        setMessages((prev) => [
          ...prev,
          assistantMsg(
            `error-${Date.now()}`,
            t('chat.confirmError', {
              defaultValue: 'Failed to create contact. Please try again.',
            })
          ),
        ]);
      }
    },
    [t]
  );

  const handleDismissSuggestion = React.useCallback(
    async (suggestionId: string) => {
      try {
        await window.kg.chat.confirmSuggestion({
          suggestion_id: suggestionId,
          action: 'dismiss',
        });
        setMessages((prev) => [
          ...prev,
          assistantMsg(
            `dismiss-${Date.now()}`,
            t('chat.dismissSuccess', { defaultValue: 'Suggestion dismissed.' })
          ),
        ]);
      } catch {
        /* Silently handle dismiss errors */
      }
    },
    [t]
  );

  const handleConfirmBatch = React.useCallback(
    async (params: {
      items: Array<{ suggestionId: string; action: 'confirm' | 'dismiss' }>;
      tags: Array<{
        name: string;
        action: 'apply-existing' | 'create-new' | 'dismiss';
        existingEntityId?: string;
      }>;
      createEventNote: boolean;
      eventTitle?: string;
    }) => {
      try {
        const result = await window.kg.chat.confirmBatch(
          buildBatchConfirmRequest(params)
        );
        if (result.success && result.data) {
          for (const item of (result.data as any)?.items || []) {
            if (item.success && item.action === 'confirm' && item.entity_id) {
              confirmedEntities.current.push({
                entityId: item.entity_id,
                entityType: 'Contact',
                entityName: 'Contact',
              });
            }
          }
        }
        setMessages((prev) => [
          ...prev,
          assistantMsg(
            `batch-confirm-${Date.now()}`,
            buildBatchResultContent(result.success, params, t)
          ),
        ]);
      } catch {
        setMessages((prev) => [
          ...prev,
          assistantMsg(
            `batch-error-${Date.now()}`,
            buildBatchResultContent(false, params, t)
          ),
        ]);
      }
    },
    [t]
  );

  const handleDismissBatch = React.useCallback(() => {
    setMessages((prev) => [
      ...prev,
      assistantMsg(
        `batch-dismiss-${Date.now()}`,
        t('chat.dismissSuccess', { defaultValue: 'Suggestion dismissed.' })
      ),
    ]);
  }, [t]);

  const handleConfirmEnrichment = React.useCallback(
    async (enrichmentId: string) => {
      try {
        const result = await window.kg.chat.confirmEnrichment({
          enrichment_id: enrichmentId,
          action: 'confirm',
        });
        const content = result.success
          ? t('chat.enrichment.confirmSuccess', {
              defaultValue: 'Contact updated successfully!',
            })
          : t('chat.enrichment.confirmError', {
              defaultValue: 'Failed to update contact. Please try again.',
            });
        appendAndPersist(
          assistantMsg(`enrich-confirm-${Date.now()}`, content),
          sessionId.current,
          setMessages
        );
      } catch {
        setMessages((prev) => [
          ...prev,
          assistantMsg(
            `enrich-error-${Date.now()}`,
            t('chat.enrichment.confirmError', {
              defaultValue: 'Failed to update contact. Please try again.',
            })
          ),
        ]);
      }
    },
    [t]
  );

  const handleDismissEnrichment = React.useCallback(
    async (enrichmentId: string) => {
      try {
        await window.kg.chat.confirmEnrichment({
          enrichment_id: enrichmentId,
          action: 'dismiss',
        });
        setMessages((prev) => [
          ...prev,
          assistantMsg(
            `enrich-dismiss-${Date.now()}`,
            t('chat.dismissSuccess', { defaultValue: 'Suggestion dismissed.' })
          ),
        ]);
      } catch {
        /* Silently handle dismiss errors */
      }
    },
    [t]
  );

  return {
    messages,
    inputValue,
    setInputValue,
    isLoading,
    sendMessage,
    handleConfirmSuggestion,
    handleDismissSuggestion,
    handleConfirmBatch,
    handleDismissBatch,
    handleConfirmEnrichment,
    handleDismissEnrichment,
  };
};
