// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Bot, User, Lightbulb } from 'lucide-react';

interface ChatMessageData {
  id: string;
  type: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  suggestions?: string[];
}

interface ChatMessageProps {
  message: ChatMessageData;
  onSuggestionClick: (suggestion: string) => void;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({
  message,
  onSuggestionClick,
}) => {
  return (
    <div
      className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'}`}
    >
      <div
        className={`flex max-w-xs lg:max-w-md ${message.type === 'user' ? 'flex-row-reverse' : 'flex-row'} space-x-2`}
      >
        <div className="flex-shrink-0">
          {message.type === 'user' ? (
            <div className="w-8 h-8 rounded-full flex items-center justify-center bg-action-primary">
              <User className="w-4 h-4 text-primary-foreground" />
            </div>
          ) : (
            <div className="w-8 h-8 rounded-full flex items-center justify-center bg-muted">
              <Bot className="w-4 h-4 text-muted-foreground" />
            </div>
          )}
        </div>

        <div
          className={`flex flex-col ${message.type === 'user' ? 'items-end' : 'items-start'}`}
        >
          <div
            className={`rounded-md px-3 py-2 text-sm ${
              message.type === 'user'
                ? 'bg-action-accent text-action-primary'
                : 'bg-background text-foreground'
            }`}
          >
            <div className="whitespace-pre-wrap">{message.content}</div>
          </div>

          <span className="text-xs text-muted-foreground mt-1">
            {message.timestamp.toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>

          {message.suggestions && message.suggestions.length > 0 && (
            <div className="mt-2 space-y-1">
              {message.suggestions.map((suggestion, index) => (
                <button
                  key={index}
                  onClick={() => onSuggestionClick(suggestion)}
                  className="block text-xs text-action-primary hover:text-action-primary/80 bg-action-accent px-2 py-1 rounded-md hover:bg-action-accent/80 transition-colors text-left"
                >
                  <Lightbulb className="w-3 h-3 inline mr-1" />
                  {suggestion}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
