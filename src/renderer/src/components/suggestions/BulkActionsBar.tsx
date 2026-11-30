// SPDX-License-Identifier: EUPL-1.2
/**
 * BulkActionsBar — select all / approve / dismiss the selected suggestions.
 * Split out of `SuggestionsInbox.tsx` to keep that file under its line limit.
 */
import { useTranslation } from 'react-i18next';
import { Button } from '../../ui/shadcn/button';

export interface BulkActionsBarProps {
  selectedCount: number;
  totalCount: number;
  isProcessing: boolean;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onBulkApprove: () => void;
  onBulkDismiss: () => void;
}

export const BulkActionsBar = ({
  selectedCount,
  totalCount,
  isProcessing,
  onSelectAll,
  onClearSelection,
  onBulkApprove,
  onBulkDismiss,
}: BulkActionsBarProps) => {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-2 py-3 border-b">
      <Button
        variant="outline"
        size="sm"
        className="h-8"
        onClick={selectedCount === totalCount ? onClearSelection : onSelectAll}
      >
        {selectedCount === totalCount
          ? t('suggestions.deselectAll')
          : t('suggestions.selectAll')}
      </Button>
      {selectedCount > 0 && (
        <>
          <span className="text-sm text-muted-foreground">
            {t('suggestions.selected', { count: selectedCount })}
          </span>
          <Button
            variant="default"
            size="sm"
            className="h-8"
            onClick={onBulkApprove}
            disabled={isProcessing}
          >
            {t('suggestions.approveSelected')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            onClick={onBulkDismiss}
            disabled={isProcessing}
          >
            {t('suggestions.dismissSelected')}
          </Button>
        </>
      )}
    </div>
  );
};
