// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check, X, UserPlus, Link } from 'lucide-react';
import type { PreviewCardData } from '../hooks/useChatMessages';

interface ExtractionPreviewCardProps {
  data: PreviewCardData;
  onConfirm?: (suggestionId: string) => void;
  onDismiss?: (suggestionId: string) => void;
}

export const ExtractionPreviewCard: React.FC<ExtractionPreviewCardProps> = ({
  data,
  onConfirm,
  onDismiss,
}) => {
  const { t } = useTranslation();
  const { action, fields, suggestionId } = data;

  const displayName = [fields.firstName, fields.lastName]
    .filter(Boolean)
    .join(' ');

  const isCreate = action === 'create';

  const handleConfirm = React.useCallback(() => {
    if (suggestionId && onConfirm) {
      onConfirm(suggestionId);
    }
  }, [suggestionId, onConfirm]);

  const handleDismiss = React.useCallback(() => {
    if (suggestionId && onDismiss) {
      onDismiss(suggestionId);
    }
  }, [suggestionId, onDismiss]);

  return (
    <div className="rounded-lg border border-border bg-card p-3 max-w-xs lg:max-w-md shadow-sm">
      {/* Header */}
      <div className="flex items-center gap-2 mb-2">
        {isCreate ? (
          <UserPlus className="w-4 h-4 text-action-primary" />
        ) : (
          <Link className="w-4 h-4 text-action-primary" />
        )}
        <span className="text-sm font-medium text-foreground">
          {isCreate
            ? t('chat.preview.createTitle')
            : t('chat.preview.linkTitle')}
        </span>
      </div>

      {/* Fields — P-48: every LLM-sourced value carries dir="auto" so
          mixed-script or RTL names render without flipping surrounding
          layout. Field labels stay LTR (they are translated). */}
      <div className="space-y-1 text-sm">
        {displayName && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              {t('chat.preview.name')}
            </span>
            <span className="text-foreground font-medium" dir="auto">
              {displayName}
            </span>
          </div>
        )}
        {fields.title && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              {t('chat.preview.title')}
            </span>
            <span className="text-foreground" dir="auto">
              {fields.title}
            </span>
          </div>
        )}
        {fields.company && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              {t('chat.preview.company')}
            </span>
            <span className="text-foreground" dir="auto">
              {fields.company}
            </span>
          </div>
        )}
        {fields.email && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              {t('chat.preview.email')}
            </span>
            <span className="text-foreground" dir="auto">
              {fields.email}
            </span>
          </div>
        )}
        {fields.phone && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              {t('chat.preview.phone')}
            </span>
            <span className="text-foreground" dir="auto">
              {fields.phone}
            </span>
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex gap-2 mt-3">
        <button
          onClick={handleConfirm}
          className="flex-1 flex items-center justify-center gap-1 rounded-md bg-action-primary text-primary-foreground px-3 py-1.5 text-sm font-medium hover:bg-action-primary/90 transition-colors"
          aria-label={t('chat.confirm')}
        >
          <Check className="w-4 h-4" />
          {t('chat.confirm')}
        </button>
        <button
          onClick={handleDismiss}
          className="flex-1 flex items-center justify-center gap-1 rounded-md border border-border bg-background text-foreground px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors"
          aria-label={t('chat.dismiss')}
        >
          <X className="w-4 h-4" />
          {t('chat.dismiss')}
        </button>
      </div>
    </div>
  );
};
