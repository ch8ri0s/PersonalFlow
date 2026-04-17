// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  getSuggestedQueries,
  getWelcomeMessage,
} from '../components/utils/chatQuerySuggestions';

export interface PreviewCardData {
  action: 'create' | 'link' | 'clarify';
  fields: {
    firstName?: string;
    lastName?: string;
    title?: string;
    company?: string;
    email?: string;
    phone?: string;
  };
  existingEntityId?: string;
  suggestionId?: string;
  clarificationPrompt?: string;
}

export interface TagProposalUI {
  name: string;
  action: 'apply-existing' | 'create-new';
  existingEntityId?: string;
}

export interface BatchPreviewData {
  contacts: PreviewCardData[];
  tags: TagProposalUI[];
  eventTitle?: string;
  eventDate: string;
}

export interface ChatMessageData {
  id: string;
  type: 'user' | 'assistant' | 'preview-card' | 'batch-preview-card';
  content: string;
  timestamp: Date;
  suggestions?: string[];
  previewData?: PreviewCardData;
  batchPreviewData?: BatchPreviewData;
}

/** Build a clarify assistant message from extraction data */
function buildClarifyMessage(
  data: Record<string, any>,
  t: TFunction
): ChatMessageData {
  return {
    id: `assist-${Date.now()}`,
    type: 'assistant',
    content:
      data.clarificationPrompt ||
      data.clarification_prompt ||
      t('chat.clarifyDefault', {
        defaultValue:
          'I could not extract enough information. Please include a name, email, or company.',
      }),
    timestamp: new Date(),
  };
}

/** Build a preview-card message from extraction data */
function buildPreviewMessage(data: Record<string, any>): ChatMessageData {
  return {
    id: `preview-${Date.now()}`,
    type: 'preview-card',
    content: '',
    timestamp: new Date(),
    previewData: {
      action: data.action,
      fields: {
        firstName: data.fields.firstName || data.fields.first_name,
        lastName: data.fields.lastName || data.fields.last_name,
        title: data.fields.title,
        company: data.fields.company,
        email: data.fields.email,
        phone: data.fields.phone,
      },
      existingEntityId: data.existingEntityId || data.existing_entity_id,
      suggestionId: data.suggestionId || data.suggestion_id,
      clarificationPrompt:
        data.clarificationPrompt || data.clarification_prompt,
    },
  };
}

/** Convert backend snake_case contact to PreviewCardData */
function toPreviewCardData(contact: Record<string, any>): PreviewCardData {
  return {
    action: contact.action,
    fields: {
      firstName: contact.fields?.first_name || contact.fields?.firstName,
      lastName: contact.fields?.last_name || contact.fields?.lastName,
      title: contact.fields?.title,
      company: contact.fields?.company,
      email: contact.fields?.email,
      phone: contact.fields?.phone,
    },
    existingEntityId: contact.existing_entity_id || contact.existingEntityId,
    suggestionId: contact.suggestion_id || contact.suggestionId,
  };
}

/** Build a batch-preview-card message from batch extraction data */
function buildBatchPreviewMessage(data: Record<string, any>): ChatMessageData {
  const contacts = (data.contacts || []).map(toPreviewCardData);
  const tags: TagProposalUI[] = (data.tags || []).map(
    (tag: Record<string, any>) => ({
      name: tag.name,
      action: tag.action,
      existingEntityId: tag.existing_entity_id || tag.existingEntityId,
    })
  );
  return {
    id: `batch-${Date.now()}`,
    type: 'batch-preview-card',
    content: '',
    timestamp: new Date(),
    batchPreviewData: {
      contacts,
      tags,
      eventTitle: data.event_title || data.eventTitle,
      eventDate:
        data.event_date ||
        data.eventDate ||
        new Date().toISOString().slice(0, 10),
    },
  };
}

/** Build a generic error assistant message */
function buildErrorMessage(t: TFunction): ChatMessageData {
  return {
    id: `error-${Date.now()}`,
    type: 'assistant',
    content: t('chat.extractionError', {
      defaultValue: 'Something went wrong during extraction. Please try again.',
    }),
    timestamp: new Date(),
  };
}

/** Build a batch confirm IPC request from camelCase params */
function buildBatchConfirmRequest(params: {
  items: Array<{ suggestionId: string; action: 'confirm' | 'dismiss' }>;
  tags: Array<{
    name: string;
    action: 'apply-existing' | 'create-new' | 'dismiss';
    existingEntityId?: string;
  }>;
  createEventNote: boolean;
  eventTitle?: string;
}) {
  return {
    items: params.items.map((item) => ({
      suggestion_id: item.suggestionId,
      action: item.action,
    })),
    tags: params.tags.map((tag) => ({
      name: tag.name,
      action: tag.action,
      existing_entity_id: tag.existingEntityId,
    })),
    create_event_note: params.createEventNote,
    event_title: params.eventTitle,
  };
}

/** Build batch result message content */
function buildBatchResultContent(
  success: boolean,
  params: {
    items: Array<{ action: string }>;
  },
  t: TFunction
): string {
  if (!success) {
    return t('chat.batch.error', {
      defaultValue: 'Failed to confirm batch. Please try again.',
    });
  }
  const confirmed = params.items.filter((i) => i.action === 'confirm').length;
  const dismissed = params.items.filter((i) => i.action === 'dismiss').length;
  return t('chat.batch.success', {
    defaultValue:
      'Batch confirmed: {{confirmed}} created, {{dismissed}} dismissed.',
    confirmed,
    dismissed,
  });
}

/** Create an assistant message object */
function assistantMsg(id: string, content: string): ChatMessageData {
  return { id, type: 'assistant', content, timestamp: new Date() };
}

export const useChatMessages = (currentPage: string, selectedData?: any) => {
  const { t } = useTranslation();
  const [messages, setMessages] = React.useState<ChatMessageData[]>([]);
  const [inputValue, setInputValue] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(false);

  // Initialize chat with welcome message
  React.useEffect(() => {
    if (messages.length === 0) {
      const suggestedQueries = getSuggestedQueries(currentPage, selectedData);
      const welcomeMessage: ChatMessageData = {
        id: 'welcome-1',
        type: 'assistant',
        content: getWelcomeMessage(currentPage, selectedData),
        timestamp: new Date(),
        suggestions: suggestedQueries.slice(0, 3),
      };
      setMessages([welcomeMessage]);
    }
  }, [currentPage, selectedData, messages.length]);

  const sendMessage = React.useCallback(
    async (messageText: string) => {
      if (!messageText.trim() || isLoading) return;

      const userMessage: ChatMessageData = {
        id: `user-${Date.now()}`,
        type: 'user',
        content: messageText,
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, userMessage]);
      setInputValue('');
      setIsLoading(true);

      try {
        const result = await window.kg.chat.extract({ message: messageText });

        if (result.success && result.data) {
          const data = result.data as Record<string, any>;

          // Check if this is a batch result (has contacts array)
          if (
            Array.isArray(data.contacts) &&
            (data.contacts.length > 1 ||
              (data.tags && data.tags.length > 0) ||
              data.event_title)
          ) {
            setMessages((prev) => [...prev, buildBatchPreviewMessage(data)]);
          } else if (data.action === 'clarify') {
            setMessages((prev) => [...prev, buildClarifyMessage(data, t)]);
          } else {
            setMessages((prev) => [...prev, buildPreviewMessage(data)]);
          }
        } else {
          setMessages((prev) => [...prev, buildErrorMessage(t)]);
        }
      } catch {
        setMessages((prev) => [...prev, buildErrorMessage(t)]);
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
        const content = result.success
          ? t('chat.confirmSuccess', {
              defaultValue: 'Contact created successfully!',
            })
          : t('chat.confirmError', {
              defaultValue: 'Failed to create contact. Please try again.',
            });
        setMessages((prev) => [
          ...prev,
          assistantMsg(`confirm-${Date.now()}`, content),
        ]);
      } catch {
        const content = t('chat.confirmError', {
          defaultValue: 'Failed to create contact. Please try again.',
        });
        setMessages((prev) => [
          ...prev,
          assistantMsg(`error-${Date.now()}`, content),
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
        const content = t('chat.dismissSuccess', {
          defaultValue: 'Suggestion dismissed.',
        });
        setMessages((prev) => [
          ...prev,
          assistantMsg(`dismiss-${Date.now()}`, content),
        ]);
      } catch {
        // Silently handle dismiss errors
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
        const content = buildBatchResultContent(result.success, params, t);
        setMessages((prev) => [
          ...prev,
          assistantMsg(`batch-confirm-${Date.now()}`, content),
        ]);
      } catch {
        const content = buildBatchResultContent(false, params, t);
        setMessages((prev) => [
          ...prev,
          assistantMsg(`batch-error-${Date.now()}`, content),
        ]);
      }
    },
    [t]
  );

  const handleDismissBatch = React.useCallback(() => {
    const content = t('chat.dismissSuccess', {
      defaultValue: 'Suggestion dismissed.',
    });
    setMessages((prev) => [
      ...prev,
      assistantMsg(`batch-dismiss-${Date.now()}`, content),
    ]);
  }, [t]);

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
  };
};
