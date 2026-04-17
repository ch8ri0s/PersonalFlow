// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useChatMessages } from '../hooks/useChatMessages';
import { ChatMessage } from './ChatMessage';
import { QuickActions } from './QuickActions';
import { LoadingIndicator } from './LoadingIndicator';
import { ChatInput } from './ChatInput';

interface AIContextualChatProps {
  currentPage: string;
  selectedData?: any;
}

const AIContextualChat: React.FC<AIContextualChatProps> = ({
  currentPage,
  selectedData,
}) => {
  const {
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
  } = useChatMessages(currentPage, selectedData);

  const messagesEndRef = React.useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom
  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = React.useCallback(() => {
    sendMessage(inputValue);
  }, [inputValue, sendMessage]);

  const handleSuggestionClick = React.useCallback(
    (suggestion: string) => {
      setInputValue(suggestion);
    },
    [setInputValue]
  );

  const handleKeyPress = React.useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSendMessage();
      }
    },
    [handleSendMessage]
  );

  return (
    <div className="flex-1 flex flex-col">
      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((message) => (
          <ChatMessage
            key={message.id}
            message={message}
            onSuggestionClick={handleSuggestionClick}
            onConfirm={handleConfirmSuggestion}
            onDismiss={handleDismissSuggestion}
            onConfirmBatch={handleConfirmBatch}
            onDismissBatch={handleDismissBatch}
            onConfirmEnrichment={handleConfirmEnrichment}
            onDismissEnrichment={handleDismissEnrichment}
          />
        ))}

        {isLoading && <LoadingIndicator />}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Actions */}
      <QuickActions
        currentPage={currentPage}
        onActionClick={handleSuggestionClick}
      />

      {/* Input Area */}
      <ChatInput
        value={inputValue}
        onChange={setInputValue}
        onKeyPress={handleKeyPress}
        onSend={handleSendMessage}
        isLoading={isLoading}
      />
    </div>
  );
};

export default AIContextualChat;
