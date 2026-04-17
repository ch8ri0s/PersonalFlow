// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Bot, User, Lightbulb } from 'lucide-react';
import type { ChatMessageData } from '../hooks/useChatMessages';
import { ExtractionPreviewCard } from './ExtractionPreviewCard';
import { BatchPreviewCard } from './BatchPreviewCard';
import { EnrichmentPreviewCard } from './EnrichmentPreviewCard';

interface ChatMessageProps {
  message: ChatMessageData;
  onSuggestionClick: (suggestion: string) => void;
  onConfirm?: (suggestionId: string) => void;
  onDismiss?: (suggestionId: string) => void;
  onConfirmBatch?: (params: {
    items: Array<{ suggestionId: string; action: 'confirm' | 'dismiss' }>;
    tags: Array<{
      name: string;
      action: 'apply-existing' | 'create-new' | 'dismiss';
      existingEntityId?: string;
    }>;
    createEventNote: boolean;
    eventTitle?: string;
  }) => void;
  onDismissBatch?: () => void;
  onConfirmEnrichment?: (enrichmentId: string) => void;
  onDismissEnrichment?: (enrichmentId: string) => void;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({
  message,
  onSuggestionClick,
  onConfirm,
  onDismiss,
  onConfirmBatch,
  onDismissBatch,
  onConfirmEnrichment,
  onDismissEnrichment,
}) => {
  // Render enrichment preview card for follow-up enrichment results
  if (
    message.type === 'enrichment-preview-card' &&
    message.enrichmentPreviewData
  ) {
    return (
      <div className="flex justify-start">
        <div className="flex flex-row space-x-2">
          <div className="flex-shrink-0">
            <div className="w-8 h-8 rounded-full flex items-center justify-center bg-muted">
              <Bot className="w-4 h-4 text-muted-foreground" />
            </div>
          </div>
          <EnrichmentPreviewCard
            data={message.enrichmentPreviewData}
            onConfirm={onConfirmEnrichment}
            onDismiss={onDismissEnrichment}
          />
        </div>
      </div>
    );
  }

  // Render batch preview card for multi-contact extraction results
  if (message.type === 'batch-preview-card' && message.batchPreviewData) {
    return (
      <div className="flex justify-start">
        <div className="flex flex-row space-x-2">
          <div className="flex-shrink-0">
            <div className="w-8 h-8 rounded-full flex items-center justify-center bg-muted">
              <Bot className="w-4 h-4 text-muted-foreground" />
            </div>
          </div>
          <BatchPreviewCard
            data={message.batchPreviewData}
            onConfirmBatch={onConfirmBatch}
            onDismissAll={onDismissBatch}
          />
        </div>
      </div>
    );
  }

  // Render preview card for extraction results
  if (message.type === 'preview-card' && message.previewData) {
    return (
      <div className="flex justify-start">
        <div className="flex flex-row space-x-2">
          <div className="flex-shrink-0">
            <div className="w-8 h-8 rounded-full flex items-center justify-center bg-muted">
              <Bot className="w-4 h-4 text-muted-foreground" />
            </div>
          </div>
          <ExtractionPreviewCard
            data={message.previewData}
            onConfirm={onConfirm}
            onDismiss={onDismiss}
          />
        </div>
      </div>
    );
  }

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
              {message.suggestions.map((suggestion) => (
                <button
                  key={suggestion}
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
