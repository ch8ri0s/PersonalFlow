// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Merge } from 'lucide-react';
import { DialogHeader, DialogTitle, DialogDescription } from '../../../ui';

interface MergeModalHeaderProps {
  confidence: number;
  conflictCount: number;
  tIntelligence: (key: string, params?: Record<string, unknown>) => string;
}

export const MergeModalHeader: React.FC<MergeModalHeaderProps> = ({
  confidence,
  conflictCount,
  tIntelligence,
}) => {
  return (
    <DialogHeader data-testid="modal-duplicate-merge-header">
      <DialogTitle
        className="flex items-center gap-3"
        data-testid="modal-duplicate-merge-title"
      >
        <div className="p-2 bg-[var(--color-warning-100)] dark:bg-[var(--color-warning-600)]/30 rounded-lg">
          <Merge className="h-5 w-5 text-[var(--color-warning-600)] dark:text-[var(--color-warning-400)]" />
        </div>
        <span>{tIntelligence('mergeDuplicateContacts')}</span>
      </DialogTitle>
      <DialogDescription data-testid="modal-duplicate-merge-description">
        {tIntelligence('confidenceMatchConflicts', {
          confidence,
          count: conflictCount,
          s: conflictCount !== 1 ? 's' : '',
        })}
      </DialogDescription>
    </DialogHeader>
  );
};
