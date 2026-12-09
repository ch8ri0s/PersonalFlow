// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Send } from 'lucide-react';

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onKeyPress: (e: React.KeyboardEvent) => void;
  onSend: () => void;
  isLoading: boolean;
}

export const ChatInput: React.FC<ChatInputProps> = ({
  value,
  onChange,
  onKeyPress,
  onSend,
  isLoading,
}) => {
  const { t } = useTranslation();
  return (
    <div className="flex-shrink-0 p-4">
      <div className="flex space-x-2">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyPress={onKeyPress}
          placeholder={t('chat.inputPlaceholder')}
          aria-label={t('chat.inputPlaceholder')}
          className="flex-1 px-3 py-2 border border-transparent rounded-md focus:outline-none focus:bg-[var(--surface-subtle)] bg-transparent text-foreground"
          disabled={isLoading}
        />
        <button
          onClick={onSend}
          disabled={!value.trim() || isLoading}
          aria-label={t('chat.sendLabel')}
          className="px-3 py-2 bg-action-primary hover:bg-action-primary/90 disabled:bg-muted text-primary-foreground rounded-md transition-colors disabled:cursor-not-allowed"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
