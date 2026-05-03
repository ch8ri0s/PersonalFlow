// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check, X, RefreshCw } from 'lucide-react';
import type { EnrichmentPreviewData } from '../hooks/useChatMessages';

interface EnrichmentPreviewCardProps {
  data: EnrichmentPreviewData;
  // Pass both enrichmentId and the staged targetEntityId so the IPC layer
  // can verify ownership on both confirm and dismiss (P-3 / P-20).
  onConfirm?: (enrichmentId: string, targetEntityId: string) => void;
  onDismiss?: (enrichmentId: string, targetEntityId: string) => void;
}

export const EnrichmentPreviewCard: React.FC<EnrichmentPreviewCardProps> = ({
  data,
  onConfirm,
  onDismiss,
}) => {
  const { t } = useTranslation();
  const { enrichmentId, targetEntityId, targetEntityName, updates, relations } =
    data;

  const handleConfirm = React.useCallback(() => {
    if (enrichmentId && targetEntityId && onConfirm) {
      onConfirm(enrichmentId, targetEntityId);
    }
  }, [enrichmentId, targetEntityId, onConfirm]);

  const handleDismiss = React.useCallback(() => {
    if (enrichmentId && targetEntityId && onDismiss) {
      onDismiss(enrichmentId, targetEntityId);
    }
  }, [enrichmentId, targetEntityId, onDismiss]);

  // P-50: drop out of the preview card entirely when the enrichment
  // produced nothing actionable. Previously this rendered an empty
  // shell with confirm/dismiss buttons that had no effect; now we
  // return a minimal message instead so the user isn't prompted to
  // confirm a no-op.
  const hasContent = updates.length > 0 || relations.length > 0;
  if (!hasContent) {
    return (
      <div className="rounded-lg border border-border bg-card p-3 max-w-xs lg:max-w-md shadow-sm">
        <div className="flex items-center gap-2 text-muted-foreground">
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          <span className="text-sm">
            {t('chat.enrichment.noChanges', {
              defaultValue:
                'I could not extract any updates from your message.',
            })}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card p-3 max-w-xs lg:max-w-md shadow-sm">
      {/* Header */}
      <div className="flex items-center gap-2 mb-2">
        <RefreshCw className="w-4 h-4 text-action-primary" aria-hidden="true" />
        <span className="text-sm font-medium text-foreground" dir="auto">
          {targetEntityName
            ? t('chat.enrichment.updateFor', { name: targetEntityName })
            : t('chat.enrichment.title')}
        </span>
      </div>

      {/* Field Updates */}
      {updates.length > 0 && (
        <div className="space-y-1 text-sm mb-2">
          <div className="text-xs text-muted-foreground font-medium">
            {t('chat.enrichment.fieldUpdates')}
          </div>
          {updates.map((update) => (
            <div
              key={update.field}
              className="flex justify-between items-center"
            >
              <span className="text-muted-foreground capitalize">
                {update.field}
              </span>
              <div className="text-right">
                {update.currentValue && (
                  <span
                    className="text-muted-foreground line-through text-xs mr-2"
                    dir="auto"
                  >
                    {update.currentValue}
                  </span>
                )}
                <span className="text-foreground font-medium" dir="auto">
                  {update.proposedValue}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Relation Proposals */}
      {relations.length > 0 && (
        <div className="space-y-1 text-sm mb-2">
          <div className="text-xs text-muted-foreground font-medium">
            {t('chat.enrichment.relations')}
          </div>
          {relations.map((rel) => (
            <div
              key={`${rel.relationType}-${rel.targetEntityName}`}
              className="flex justify-between items-center"
            >
              <span className="text-muted-foreground">
                {rel.relationType.replaceAll('_', ' ')}
              </span>
              <span className="text-foreground font-medium" dir="auto">
                {rel.targetEntityName}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex gap-2 mt-3">
        <button
          onClick={handleConfirm}
          className="flex-1 flex items-center justify-center gap-1 rounded-md bg-action-primary text-primary-foreground px-3 py-1.5 text-sm font-medium hover:bg-action-primary/90 transition-colors"
          aria-label={t('chat.confirm')}
        >
          <Check className="w-4 h-4" aria-hidden="true" />
          {t('chat.confirm')}
        </button>
        <button
          onClick={handleDismiss}
          className="flex-1 flex items-center justify-center gap-1 rounded-md border border-border bg-background text-foreground px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors"
          aria-label={t('chat.dismiss')}
        >
          <X className="w-4 h-4" aria-hidden="true" />
          {t('chat.dismiss')}
        </button>
      </div>
    </div>
  );
};
