// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  getSuggestedQueries,
  getWelcomeMessage,
} from '../components/utils/chatQuerySuggestions';
import {
  generateAIResponse,
  generateFollowUpSuggestions,
} from '../components/utils/chatResponseGenerator';

interface ChatMessageData {
  id: string;
  type: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  suggestions?: string[];
}

export const useChatMessages = (currentPage: string, selectedData?: any) => {
  const [messages, setMessages] = React.useState<ChatMessageData[]>([]);
  const [inputValue, setInputValue] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(false);

  // Initialize chat with welcome message
  React.useEffect(() => {
    if (messages.length === 0) {
      const suggestedQueries = getSuggestedQueries(currentPage, selectedData);
      const welcomeMessage: ChatMessageData = {
        id: '1',
        type: 'assistant',
        content: getWelcomeMessage(currentPage, selectedData),
        timestamp: new Date(),
        suggestions: suggestedQueries.slice(0, 3),
      };
      setMessages([welcomeMessage]);
    }
  }, [currentPage, selectedData, messages.length]);

  const createAIResponse = React.useCallback(
    (messageText: string): ChatMessageData => ({
      id: (Date.now() + 1).toString(),
      type: 'assistant',
      content: generateAIResponse(messageText),
      timestamp: new Date(),
      suggestions: generateFollowUpSuggestions(messageText),
    }),
    []
  );

  const sendMessage = React.useCallback(
    (messageText: string) => {
      if (!messageText.trim() || isLoading) return;

      const userMessage: ChatMessageData = {
        id: Date.now().toString(),
        type: 'user',
        content: messageText,
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, userMessage]);
      setInputValue('');
      setIsLoading(true);

      // Simulate AI response
      const handleResponse = () => {
        setMessages((prev) => [...prev, createAIResponse(messageText)]);
        setIsLoading(false);
      };

      setTimeout(handleResponse, 1500);
    },
    [isLoading, createAIResponse]
  );

  return {
    messages,
    inputValue,
    setInputValue,
    isLoading,
    sendMessage,
  };
};
