// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useChatMessages } from '../hooks/useChatMessages';
import { ChatMessage } from './ChatMessage';
import { QuickActions } from './QuickActions';
import { LoadingIndicator } from './LoadingIndicator';
import { ChatInput } from './ChatInput';
import { LocalAIStatusNotice } from '../../ai/LocalAIStatusNotice';
import { useLocalAIStatus } from '../../../hooks/ai/useLocalAIStatus';
import { useUIStore } from '../../../stores/uiStore';
import { localAIGuideRouterState } from '../../../pages/settings/settingsNavigation';

const SETTINGS_PATH = '/settings';

interface AIContextualChatProps {
  currentPage: string;
  selectedData?: any;
}

const AIContextualChat: React.FC<AIContextualChatProps> = ({
  currentPage,
  selectedData,
}) => {
  const { t } = useTranslation();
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

  // Story 91.4: the one local AI status, shown above the input. The chat
  // stays usable in every state; the link opens Settings → AI Providers
  // with the local AI guide open (Story 91.9).
  // `navigateClassic` (AD-116) so the link also works from Graph mode, where
  // the panel stays mounted.
  const { status: localAIStatus } = useLocalAIStatus();
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const openLocalAISetup = React.useCallback(
    () => navigateClassic(SETTINGS_PATH, localAIGuideRouterState()),
    [navigateClassic]
  );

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
    // `min-h-0` is critical: without it the flex child refuses to
    // shrink below its content height and the conversation pushes the
    // surrounding page upward. Same trick on the messages region so
    // overflow-y-auto actually gets a bounded height to scroll within.
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Chat Messages — P-39: role="log" + aria-live so screen readers
          announce new assistant replies as they arrive. aria-relevant
          restricts announcements to additions (avoid re-reading history
          on scroll). aria-atomic=false so only new nodes are spoken. */}
      <div
        className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-atomic="false"
        aria-label={t('chat.messagesLogLabel', {
          defaultValue: 'Chat conversation',
        })}
      >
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

      {/* Local AI status (Story 91.4) */}
      <LocalAIStatusNotice
        status={localAIStatus}
        onOpenSetup={openLocalAISetup}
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
