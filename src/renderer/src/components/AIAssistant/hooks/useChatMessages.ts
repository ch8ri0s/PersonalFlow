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

export interface ChatMessageData {
  id: string;
  type: 'user' | 'assistant' | 'preview-card';
  content: string;
  timestamp: Date;
  suggestions?: string[];
  previewData?: PreviewCardData;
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
          const data = result.data;
          const msg =
            data.action === 'clarify'
              ? buildClarifyMessage(data, t)
              : buildPreviewMessage(data);
          setMessages((prev) => [...prev, msg]);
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
          {
            id: `confirm-${Date.now()}`,
            type: 'assistant',
            content,
            timestamp: new Date(),
          },
        ]);
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `error-${Date.now()}`,
            type: 'assistant',
            content: t('chat.confirmError', {
              defaultValue: 'Failed to create contact. Please try again.',
            }),
            timestamp: new Date(),
          },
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
          {
            id: `dismiss-${Date.now()}`,
            type: 'assistant',
            content: t('chat.dismissSuccess', {
              defaultValue: 'Suggestion dismissed.',
            }),
            timestamp: new Date(),
          },
        ]);
      } catch {
        // Silently handle dismiss errors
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
  };
};
