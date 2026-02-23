// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Merge } from 'lucide-react';
import { Button, DialogFooter } from '../../../ui';

interface MergeModalFooterProps {
  loading: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  tIntelligence: (key: string) => string;
  tCommon: (key: string) => string;
}

export const MergeModalFooter: React.FC<MergeModalFooterProps> = ({
  loading,
  onCancel,
  onConfirm,
  tIntelligence,
  tCommon,
}) => {
  return (
    <DialogFooter
      className="items-center justify-between border-t border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] mt-4 pt-4"
      data-testid="modal-duplicate-merge-footer"
    >
      <div
        className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]"
        data-testid="modal-duplicate-merge-warning"
      >
        {tIntelligence('mergeWarning')}
      </div>
      <div className="flex gap-3" data-testid="modal-duplicate-merge-actions">
        <Button
          variant="outline"
          onClick={onCancel}
          disabled={loading}
          data-testid="modal-duplicate-merge-cancel-button"
        >
          {tCommon('cancel')}
        </Button>
        <Button
          onClick={onConfirm}
          disabled={loading}
          data-testid="modal-duplicate-merge-confirm-button"
        >
          {loading ? (
            <>
              <div
                className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"
                data-testid="modal-duplicate-merge-loading-spinner"
              />
              {tIntelligence('merging')}
            </>
          ) : (
            <>
              <Merge className="h-4 w-4 mr-2" />
              {tIntelligence('confirmMerge')}
            </>
          )}
        </Button>
      </div>
    </DialogFooter>
  );
};
